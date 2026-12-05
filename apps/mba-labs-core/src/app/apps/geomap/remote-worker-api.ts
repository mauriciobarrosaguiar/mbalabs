import {createHash,timingSafeEqual} from "node:crypto";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const jobPattern=/^[0-9a-f]{32}$/;
const shaPattern=/^[0-9a-f]{64}$/;
type Env=Record<string,string|undefined>;
type Rpc=(name:string,args:Record<string,unknown>)=>Promise<{data:unknown,error:unknown}>;
type Sign=(job:string,index:number,size:number)=>string;
type Results={sign:(method:"PUT"|"GET"|"HEAD",job:string,size:number,sha:string)=>string;head:(url:string,size:number)=>Promise<boolean>;cleanup:(job:string,count:number,size:number,sha:string)=>Promise<boolean>};
function validResult(bytes:unknown,sha:unknown){return typeof bytes==="number"&&Number.isSafeInteger(bytes)&&bytes>=1&&bytes<=1073741824&&typeof sha==="string"&&shaPattern.test(sha);}
type Photo={size:number;sha256:string};
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
function object(value:unknown):value is Record<string,unknown>{return !!value&&typeof value==="object"&&!Array.isArray(value);}
function configured(env:Env){
 const owner=env.GEOMAP_REMOTE_OWNER_ID??"",device=env.GEOMAP_REMOTE_DEVICE_ID??"",hash=env.GEOMAP_REMOTE_TOKEN_SHA256??"";
 const project=Number(env.GEOMAP_REMOTE_LOCAL_PROJECT);
 return env.VERCEL_ENV==="preview"&&env.GEOMAP_REMOTE_ENABLE==="yes"&&uuid.test(owner)&&uuid.test(device)&&shaPattern.test(hash)&&Number.isSafeInteger(project)&&project>0?{owner,device,hash,project}:null;
}
async function readBody(req:Request){
 if(req.headers.get("Content-Type")?.split(";")[0].trim()!=="application/json"||!req.body)throw Error("Invalid body");
 const reader=req.body.getReader();let total=0;const chunks:Uint8Array[]=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>2048){await reader.cancel();throw Error("Oversized body");}chunks.push(value);}}
 finally{reader.releaseLock();}
 return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
export function validateRemotePhotos(value:unknown):Photo[]{
 if(!Array.isArray(value)||value.length<5||value.length>90)throw Error("Invalid manifest");
 let total=0;const hashes=new Set<string>();
 return value.map(p=>{
  if(!object(p)||typeof p.size!=="number"||!Number.isSafeInteger(p.size)||p.size<4||p.size>64*1024**2||typeof p.sha256!=="string"||!shaPattern.test(p.sha256)||hashes.has(p.sha256))throw Error("Invalid photo");
  total+=p.size;if(total>500*1024**2)throw Error("Manifest too large");hashes.add(p.sha256);
  return {size:p.size,sha256:p.sha256};
 });
}
export async function handleRemoteWorker(req:Request,env:Env,rpc:Rpc,sign:Sign,results?:Results){
 const config=configured(env);if(!config)return reply({error:"Unavailable"},404);
 const match=/^Bearer ([0-9a-f]{64})$/.exec(req.headers.get("Authorization")??"");
 if(!match||!timingSafeEqual(createHash("sha256").update(match[1]).digest(),Buffer.from(config.hash,"hex")))return reply({error:"Unauthorized"},401);
 let body:unknown;try{body=await readBody(req);}catch{return reply({error:"Invalid request"},400);}
 if(!object(body)||!["claim","heartbeat","staged","processing_claim","processing_finish","progress","result_reserve","result_publish","cleanup"].includes(String(body.action)))return reply({error:"Invalid action"},400);
 const base={p_owner:config.owner,p_device:config.device};
 try{
  if(["progress","result_reserve","result_publish","cleanup"].includes(String(body.action))){
   if(env.GEOMAP_REMOTE_RESULTS_ENABLE!=="yes"||!results)return reply({error:"Unavailable"},404);
   if(body.action==="cleanup"){
    if(Object.keys(body).length!==1)return reply({error:"Invalid request"},400);
    const r=await rpc("geomap_remote_cleanup_next",base);if(r.error)throw Error("queue");if(r.data===null)return reply({ok:true});
    const c=r.data;if(!object(c)||typeof c.job!=="string"||!jobPattern.test(c.job)||typeof c.count!=="number"||!Number.isInteger(c.count)||c.count<5||c.count>90||!validResult(c.bytes,c.sha))throw Error("cleanup");
    if(!await results.cleanup(c.job,c.count,c.bytes as number,c.sha as string))throw Error("cleanup incomplete");
    const done=await rpc("geomap_remote_cleanup_done",{...base,p_job:c.job});if(done.error)throw Error("queue");return reply({ok:done.data===true});
   }
   if(typeof body.job!=="string"||!jobPattern.test(body.job)||typeof body.lease!=="string"||!uuid.test(body.lease))return reply({error:"Invalid identity"},400);
   const scope={...base,p_job:body.job,p_lease:body.lease};
   if(body.action==="progress"){
    if(Object.keys(body).length!==5||!["checking","submitting","queued","processing","collecting","generating","reporting","organizing","uploading_results"].includes(String(body.stage))||!(body.progress===null||(body.stage==="processing"&&typeof body.progress==="number"&&Number.isInteger(body.progress)&&body.progress>=0&&body.progress<=100)))return reply({error:"Invalid progress"},400);
    const r=await rpc("geomap_remote_progress",{...scope,p_stage:body.stage,p_progress:body.progress});if(r.error)throw Error("queue");return reply({ok:r.data===true});
   }
   if(!validResult(body.bytes,body.sha))return reply({error:"Invalid result"},400);
   const args={...scope,p_bytes:body.bytes,p_sha:body.sha};
   if(body.action==="result_reserve"){
    if(Object.keys(body).length!==5)return reply({error:"Invalid request"},400);
    const r=await rpc("geomap_remote_result_reserve",args);if(r.error)throw Error("queue");if(r.data!==true)return reply({ok:false});
    return reply({ok:true,put:results.sign("PUT",body.job,body.bytes as number,body.sha as string),get:results.sign("GET",body.job,body.bytes as number,body.sha as string)});
   }
   if(Object.keys(body).length!==6||typeof body.partial!=="boolean")return reply({error:"Invalid request"},400);
   const reserved=await rpc("geomap_remote_result_reserve",args);if(reserved.error)throw Error("queue");if(reserved.data!==true)return reply({ok:false});
   if(!await results.head(results.sign("HEAD",body.job,body.bytes as number,body.sha as string),body.bytes as number))return reply({ok:false});
   const r=await rpc("geomap_remote_result_publish",{...args,p_partial:body.partial});if(r.error)throw Error("queue");return reply({ok:r.data===true});
  }

  if(body.action==="processing_claim"||body.action==="processing_finish"){
   if(env.GEOMAP_REMOTE_PROCESS_ENABLE!=="yes")return reply({error:"Unavailable"},404);
   if(body.action==="processing_claim"){
    if(Object.keys(body).length!==1)return reply({error:"Invalid request"},400);
    const r=await rpc("geomap_remote_processing_claim",base);if(r.error)throw Error("queue");if(r.data===null)return reply({claim:null});
    const c=r.data;if(!object(c)||typeof c.job!=="string"||!jobPattern.test(c.job)||typeof c.lease!=="string"||!uuid.test(c.lease)||c.project!==config.project)throw Error("Invalid claim");
    return reply({claim:{job:c.job,lease:c.lease,project:c.project}});
   }
   if(Object.keys(body).length!==4||typeof body.job!=="string"||!jobPattern.test(body.job)||typeof body.lease!=="string"||!uuid.test(body.lease)||!["local_ready","local_partial","review_required"].includes(String(body.state)))return reply({error:"Invalid request"},400);
   const r=await rpc("geomap_remote_processing_finish",{...base,p_job:body.job,p_lease:body.lease,p_state:body.state});if(r.error||typeof r.data!=="boolean")throw Error("queue");return reply({ok:r.data});
  }
  if(body.action==="claim"){
   if(Object.keys(body).length!==1)return reply({error:"Invalid request"},400);
   const result=await rpc("geomap_remote_claim",base);
   if(result.error)throw Error("Queue unavailable");
   if(result.data===null)return reply({claim:null});
   const c=result.data;
   if(!object(c)||typeof c.job!=="string"||!jobPattern.test(c.job)||typeof c.lease!=="string"||!uuid.test(c.lease)||c.project!==config.project||typeof c.name!=="string"||c.name.length>150)throw Error("Invalid scoped claim");
   const photos=validateRemotePhotos(c.photos);
   const job=c.job;
   return reply({claim:{job,lease:c.lease,project:config.project,name:c.name,photos:photos.map((p,i)=>({...p,url:sign(job,i+1,p.size)}))}});
  }
  if(Object.keys(body).length!==3||typeof body.job!=="string"||!jobPattern.test(body.job)||typeof body.lease!=="string"||!uuid.test(body.lease))return reply({error:"Invalid request"},400);
  const result=await rpc(body.action==="heartbeat"?"geomap_remote_heartbeat":"geomap_remote_staged",{...base,p_job:body.job,p_lease:body.lease});
  if(result.error||typeof result.data!=="boolean")throw Error("Queue unavailable");
  return reply({ok:result.data});
 }catch{return reply({error:"Queue unavailable"},503);}
}
