import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {handleRemoteWorker} from "../src/app/apps/geomap/remote-worker-api.ts";
const token="f".repeat(64),id="12345678-1234-4234-8234-123456789abc",device="22345678-1234-4234-8234-123456789abc",job="a".repeat(32);
const env={VERCEL_ENV:"preview",GEOMAP_REMOTE_ENABLE:"yes",GEOMAP_REMOTE_OWNER_ID:id,GEOMAP_REMOTE_DEVICE_ID:device,GEOMAP_REMOTE_LOCAL_PROJECT:"7",GEOMAP_REMOTE_TOKEN_SHA256:createHash("sha256").update(token).digest("hex")};
const request=(body,t=token)=>new Request("https://example.com/api/geomap/remote-worker",{method:"POST",headers:{Authorization:"Bearer "+t,"Content-Type":"application/json"},body:JSON.stringify(body)});
const no=()=>{throw Error("unexpected");};
const photos=Array.from({length:5},(_,i)=>({size:100+i,sha256:String(i).repeat(64)}));
const claim={job,lease:id,project:7,name:"QA",photos};
test("disabled and unauthorized never reach database",async()=>{
 for(const e of [{...env,VERCEL_ENV:"production"},{...env,GEOMAP_REMOTE_ENABLE:"no"}])assert.equal((await handleRemoteWorker(request({action:"claim"}),e,no,no)).status,404);
 assert.equal((await handleRemoteWorker(request({action:"claim"},"0".repeat(64)),env,no,no)).status,401);
});
test("claim only fixed owner/device, generates five read links",async()=>{
 const r=await handleRemoteWorker(request({action:"claim"}),env,async(n,a)=>{assert.equal(n,"geomap_remote_claim");assert.deepEqual(a,{p_owner:id,p_device:device});return {data:claim,error:null};},(j,i,s)=>{assert.equal(j,job);return "signed-"+i+"-"+s;});
 assert.equal(r.status,200);assert.equal(r.headers.get("Cache-Control"),"no-store");const b=await r.json();assert.equal(b.claim.photos[4].url,"signed-5-104");
});
test("wrong project, duplicate hashes, or oversized manifest fail closed",async()=>{
 for(const c of [{...claim,project:8},{...claim,photos:Array(5).fill(photos[0])},{...claim,photos:Array.from({length:9},(_,i)=>({size:64*1024**2,sha256:String(i).repeat(64)}))}]){
  assert.equal((await handleRemoteWorker(request({action:"claim"}),env,async()=>({data:c,error:null}),no)).status,503);
 }
});
test("no client-selected scope, invalid body or action",async()=>{
 for(const b of [{action:"claim",owner:"other"},{action:"heartbeat",job,lease:id,device:"other"},{action:"complete"},{action:"claim",x:"a".repeat(3000)}])assert.equal((await handleRemoteWorker(request(b),env,no,no)).status,400);
});
test("heartbeat and staged fence, no credential echo",async()=>{
 for(const action of ["heartbeat","staged"]){const r=await handleRemoteWorker(request({action,job,lease:id}),env,async(n,a)=>{assert.equal(n,"geomap_remote_"+action);assert.deepEqual(a,{p_owner:id,p_device:device,p_job:job,p_lease:id});return {data:false,error:null};},no);assert.deepEqual(await r.json(),{ok:false});}
});

test("processing actions gated, scoped and fenced",async()=>{
 const e={...env,GEOMAP_REMOTE_PROCESS_ENABLE:"yes"};
 assert.equal((await handleRemoteWorker(request({action:"processing_claim"}),env,no,no)).status,404);
 const c=await handleRemoteWorker(request({action:"processing_claim"}),e,async(n,a)=>{assert.equal(n,"geomap_remote_processing_claim");assert.deepEqual(a,{p_owner:id,p_device:device});return {data:{job,lease:id,project:7},error:null};},no);
 assert.deepEqual(await c.json(),{claim:{job,lease:id,project:7}});
 const f=await handleRemoteWorker(request({action:"processing_finish",job,lease:id,state:"local_ready"}),e,async(n,a)=>{assert.equal(n,"geomap_remote_processing_finish");assert.deepEqual(a,{p_owner:id,p_device:device,p_job:job,p_lease:id,p_state:"local_ready"});return {data:true,error:null};},no);
 assert.deepEqual(await f.json(),{ok:true});
 assert.equal((await handleRemoteWorker(request({action:"processing_finish",job,lease:id,state:"completed"}),e,no,no)).status,400);
});

test("result publication requires reservation and existing object, cleanup requires confirmation",async()=>{
 const e={...env,GEOMAP_REMOTE_RESULTS_ENABLE:"yes"},sha="a".repeat(64),base={job,lease:id,bytes:1024,sha};
 let published=0;
 const rs={sign:(m,j,b,h)=>{assert.equal(j,job);assert.equal(b,1024);assert.equal(h,sha);return m;},head:async()=>false,cleanup:async()=>false};
 const reserve=await handleRemoteWorker(request({action:"result_reserve",...base}),e,async(n,a)=>{assert.equal(n,"geomap_remote_result_reserve");return {data:true,error:null};},no,rs);
 assert.deepEqual(await reserve.json(),{ok:true,put:"PUT",get:"GET"});
 const publish=async(n,a)=>{if(n==="geomap_remote_result_reserve")return {data:true,error:null};published++;assert.equal(n,"geomap_remote_result_publish");return {data:true,error:null};};
 assert.deepEqual(await (await handleRemoteWorker(request({action:"result_publish",...base,partial:false}),e,publish,no,rs)).json(),{ok:false});
 assert.equal(published,0);
 assert.deepEqual(await (await handleRemoteWorker(request({action:"result_publish",...base,partial:false}),e,publish,no,{...rs,head:async()=>true})).json(),{ok:true});
 assert.equal(published,1);
 const rpc=async(n)=>{assert.equal(n,"geomap_remote_cleanup_next");return {data:{job,count:5,bytes:1024,sha},error:null};};
 assert.equal((await handleRemoteWorker(request({action:"cleanup"}),e,rpc,no,rs)).status,503);
});
