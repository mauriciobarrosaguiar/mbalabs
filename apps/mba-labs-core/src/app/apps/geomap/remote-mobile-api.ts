import {validateRemotePhotos} from "./remote-worker-api";
type Env=Record<string,string|undefined>;
type Row={id:string;name:string;state:string;photos:unknown;updated_at:string;progress?:number|null;stage?:string|null;expires_at?:string|null;result_bytes?:number|null;result_sha?:string|null};
type Db={rpc:(name:string,args:Record<string,unknown>)=>Promise<{data:unknown;error:unknown}>;get:(owner:string,device:string,job:string)=>Promise<Row|null>;list:(owner:string,device:string)=>Promise<Row[]>};
type Storage={resultLink?:(job:string,size:number,sha:string,ttl:number)=>string;sign:(method:"PUT"|"HEAD",job:string,index:number,size:number)=>string;head:(url:string,size:number)=>Promise<boolean>};
const hex=/^[0-9a-f]{32}$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const out=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
export function remoteMobileEnabled(env:Env,owner:string){
 return env.VERCEL_ENV==="preview"&&env.GEOMAP_REMOTE_ENABLE==="yes"&&env.GEOMAP_REMOTE_MOBILE_ENABLE==="yes"&&uuid.test(owner)&&owner===env.GEOMAP_REMOTE_OWNER_ID&&uuid.test(env.GEOMAP_REMOTE_DEVICE_ID??"")&&Number.isSafeInteger(Number(env.GEOMAP_REMOTE_LOCAL_PROJECT))&&Number(env.GEOMAP_REMOTE_LOCAL_PROJECT)>0&&/^https:\/\/[a-z0-9.-]+$/.test(env.GEOMAP_REMOTE_WEB_ORIGIN??"");
}
async function body(req:Request){
 if(!req.body||req.headers.get("content-type")?.split(";")[0]!=="application/json")throw Error("body");
 const reader=req.body.getReader();const chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>16384){await reader.cancel();throw Error("size");}chunks.push(value);}}finally{reader.releaseLock();}
 const v=JSON.parse(Buffer.concat(chunks).toString("utf8"));if(!v||typeof v!=="object"||Array.isArray(v))throw Error("body");return v as Record<string,unknown>;
}
const publicRow=(r:Row)=>({id:r.id,name:r.name,state:r.state,photos:Array.isArray(r.photos)?r.photos.length:0,updatedAt:r.updated_at,...(r.progress!==undefined?{progress:r.progress,stage:r.stage,expiresAt:r.expires_at,resultBytes:r.result_bytes}:{} )});
export async function mobileRequest(req:Request,env:Env,owner:string,db:Db,storage:Storage){
 if(!remoteMobileEnabled(env,owner))return out({error:"Envio remoto indisponível."},404);
 if(req.headers.get("origin")!==env.GEOMAP_REMOTE_WEB_ORIGIN)return out({error:"Origem não autorizada."},403);
 let b:Record<string,unknown>;try{b=await body(req);}catch{return out({error:"Solicitação inválida."},400);}
 const device=env.GEOMAP_REMOTE_DEVICE_ID!,base={p_owner:owner,p_device:device};
 try{
  if(b.action==="list"&&Object.keys(b).length===1)return out({jobs:(await db.list(owner,device)).map(publicRow)});
  if(typeof b.job!=="string"||!hex.test(b.job))return out({error:"Levantamento inválido."},400);
  const job=b.job;
  if(b.action==="reserve"){
   if(Object.keys(b).length!==4||typeof b.name!=="string"||b.name.trim().length<1||b.name.trim().length>150)return out({error:"Nome inválido."},400);
   let photos;try{photos=validateRemotePhotos(b.photos);}catch{return out({error:"Selecione 5 a 90 JPEGs distintos, até 500 MiB."},400);}
   const r=await db.rpc("geomap_remote_reserve",{...base,p_job:job,p_project:Number(env.GEOMAP_REMOTE_LOCAL_PROJECT),p_name:b.name.trim(),p_photos:photos});
   if(r.error)throw Error("queue");
   return r.data===true?out({ok:true}):out({error:"Limite de levantamentos atingido ou reserva incompatível."},409);
  }
  const row=await db.get(owner,device,job);
  if(!row)return out({error:"Levantamento indisponível."},404);
  if(b.action==="download"&&Object.keys(b).length===2){
   const remaining=Math.floor((Date.parse(row.expires_at??"")-Date.now())/1000);
   if(!storage.resultLink||!["available","available_partial"].includes(row.state)||!Number.isFinite(remaining)||remaining<1||!row.result_bytes||!row.result_sha)return out({error:"Download indisponível ou expirado."},409);
   return out({url:storage.resultLink(job,row.result_bytes,row.result_sha,Math.min(300,remaining))});
  }
  if(b.action==="finalize"&&Object.keys(b).length===2&&row.state!=="uploading")return ["queued","receiving","staged","processing","local_ready","local_partial","review_required","available","available_partial","expired"].includes(row.state)?out({ok:true,state:row.state}):out({error:"Estado inválido."},409);
  if(row.state!=="uploading")return out({error:"Envio já encerrado."},409);
  const photos=validateRemotePhotos(row.photos);
  if(b.action==="link"&&Object.keys(b).length===3&&typeof b.index==="number"&&Number.isInteger(b.index)&&b.index>=1&&b.index<=photos.length){
   return out({url:storage.sign("PUT",job,b.index,photos[b.index-1].size)});
  }
  if(b.action==="finalize"&&Object.keys(b).length===2){
   // HEAD checks size only; notebook rechecks SHA-256 before accepting files.
   const checks=await Promise.all(photos.map((p,i)=>storage.head(storage.sign("HEAD",job,i+1,p.size),p.size)));
   if(!checks.every(Boolean))return out({error:"Fotos faltantes ou tamanho divergente. Reenvie os arquivos."},409);
   const r=await db.rpc("geomap_remote_finalize",{...base,p_job:job});
   if(r.error)throw Error("queue");
   return r.data===true?out({ok:true,state:"queued"}):out({error:"Não foi possível confirmar."},409);
  }
  return out({error:"Solicitação inválida."},400);
 }catch{return out({error:"Serviço temporariamente indisponível."},503);}
}
