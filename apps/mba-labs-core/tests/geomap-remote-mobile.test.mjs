import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(specifier,context,next){if(specifier==="./remote-worker-api")return next("./remote-worker-api.ts",context);return next(specifier,context);}});
const {mobileRequest}=await import("../src/app/apps/geomap/remote-mobile-api.ts");
const owner="12345678-1234-4234-8234-123456789abc",device="22345678-1234-4234-8234-123456789abc",job="a".repeat(32),origin="https://example.com";
const env={VERCEL_ENV:"preview",GEOMAP_REMOTE_ENABLE:"yes",GEOMAP_REMOTE_MOBILE_ENABLE:"yes",GEOMAP_REMOTE_OWNER_ID:owner,GEOMAP_REMOTE_DEVICE_ID:device,GEOMAP_REMOTE_LOCAL_PROJECT:"7",GEOMAP_REMOTE_WEB_ORIGIN:origin};
const photos=Array.from({length:5},(_,i)=>({size:100+i,sha256:String(i).repeat(64)}));
const req=(b,o=origin)=>new Request(origin+"/api/geomap/remote-mobile",{method:"POST",headers:{Origin:o,"Content-Type":"application/json"},body:JSON.stringify(b)});
const no=()=>{throw Error("unexpected");};
const row={id:job,name:"QA",state:"uploading",photos,updated_at:"now"};
const db={rpc:no,get:no,list:no};
const storage={sign:no,head:no};
test("owner, origin and feature gates",async()=>{
 assert.equal((await mobileRequest(req({action:"list"}),{...env,VERCEL_ENV:"production"},owner,db,storage)).status,404);
 assert.equal((await mobileRequest(req({action:"list"}),env,device,db,storage)).status,404);
 assert.equal((await mobileRequest(req({action:"list"},"https://evil.example"),env,owner,db,storage)).status,403);
});
test("reserve validates and binds fixed scope",async()=>{
 const r=await mobileRequest(req({action:"reserve",job,name:"QA",photos}),env,owner,{...db,rpc:async(n,a)=>{assert.equal(n,"geomap_remote_reserve");assert.equal(a.p_owner,owner);assert.equal(a.p_device,device);assert.equal(a.p_project,7);assert.deepEqual(a.p_photos,photos);return {data:true,error:null};}},storage);
 assert.equal(r.status,200);
 assert.equal((await mobileRequest(req({action:"reserve",job,name:"QA",photos:Array(5).fill(photos[0])}),env,owner,db,storage)).status,400);
});
test("signed link only after owner-scoped reservation",async()=>{
 const r=await mobileRequest(req({action:"link",job,index:2}),env,owner,{...db,get:async(o,d,j)=>{assert.deepEqual([o,d,j],[owner,device,job]);return row;}},{...storage,sign:(m,j,i,s)=>{assert.deepEqual([m,j,i,s],["PUT",job,2,101]);return "signed";}});
 assert.deepEqual(await r.json(),{url:"signed"});
 assert.equal((await mobileRequest(req({action:"link",job,index:2}),env,owner,{...db,get:async()=>null},storage)).status,404);
 assert.equal((await mobileRequest(req({action:"link",job,index:2}),env,owner,{...db,get:async()=>({...row,state:"queued"})},storage)).status,409);
});
test("finalize requires all sizes and is idempotent",async()=>{
 let calls=0;
 const d={...db,get:async()=>row,rpc:async(n,a)=>{calls++;assert.equal(n,"geomap_remote_finalize");return {data:true,error:null};}};
 const s={sign:(m,j,i,size)=>{assert.equal(m,"HEAD");return String(size);},head:async(u,size)=>u===String(size)&&size!==102};
 assert.equal((await mobileRequest(req({action:"finalize",job}),env,owner,d,s)).status,409);assert.equal(calls,0);
 assert.equal((await mobileRequest(req({action:"finalize",job}),env,owner,d,{...s,head:async()=>true})).status,200);assert.equal(calls,1);
 assert.equal((await mobileRequest(req({action:"finalize",job}),env,owner,{...db,get:async()=>({...row,state:"queued"})},storage)).status,200);
});
test("list returns only summary and never manifests",async()=>{
 const r=await mobileRequest(req({action:"list"}),env,owner,{...db,list:async(o,d)=>{assert.deepEqual([o,d],[owner,device]);return [row];}},storage);
 assert.deepEqual((await r.json()).jobs,[{id:job,name:"QA",state:"uploading",photos:5,updatedAt:"now"}]);
});

test("result download is scoped and expires at the retention boundary",async()=>{
 const row2={...row,state:"available",expires_at:new Date(Date.now()+60000).toISOString(),result_bytes:1024,result_sha:"a".repeat(64)};
 let calls=0;
 const s={...storage,resultLink:(j,size,sha,ttl)=>{calls++;assert.equal(j,job);assert.equal(size,1024);assert.equal(sha,"a".repeat(64));assert.ok(ttl>0&&ttl<=60);return "signed-result";}};
 assert.deepEqual(await (await mobileRequest(req({action:"download",job}),env,owner,{...db,get:async()=>row2},s)).json(),{url:"signed-result"});
 assert.equal((await mobileRequest(req({action:"download",job}),env,owner,{...db,get:async()=>({...row2,expires_at:new Date(Date.now()-1000).toISOString()})},s)).status,409);
 assert.equal((await mobileRequest(req({action:"download",job}),env,owner,{...db,get:async()=>({...row2,state:"processing"})},s)).status,409);
 assert.equal(calls,1);
});

test("90-photo bounded request passes; 91 fails",async()=>{
 const many=Array.from({length:90},(_,i)=>({size:1024,sha256:i.toString(16).padStart(64,"0")}));
 const scoped={...db,rpc:async(n,a)=>{assert.equal(a.p_photos.length,90);return {data:true,error:null};}};
 assert.equal((await mobileRequest(req({action:"reserve",job,name:"90 photos",photos:many}),env,owner,scoped,storage)).status,200);
 assert.equal((await mobileRequest(req({action:"reserve",job,name:"91 photos",photos:[...many,{size:1024,sha256:"f".repeat(64)}]}),env,owner,db,storage)).status,400);
});
