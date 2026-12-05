import {getSupabaseAdmin} from "@/lib/supabase-admin";
import {handleRemoteWorker} from "@/app/apps/geomap/remote-worker-api";
import {remotePhotoUrl,remoteResultUrl,remotePhotoCleanupUrl} from "@/app/apps/geomap/remote-r2";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const request=(url:string,method:string)=>fetch(url,{method,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)});
export async function POST(req:Request){
 return handleRemoteWorker(req,process.env,async(name,args)=>{
  const client=getSupabaseAdmin() as any;
  const {data,error}=await client.rpc(name,args);
  return {data,error};
 },(job,index,size)=>remotePhotoUrl(process.env,"GET",job,index,size).url,{
  sign:(method,job,size,sha)=>remoteResultUrl(process.env,method,job,size,sha).url,
  head:async(url,size)=>{const r=await request(url,"HEAD");return r.ok&&Number(r.headers.get("content-length"))===size;},
  cleanup:async(job,count,size,sha)=>{
   const remove=async(del:string,head:string)=>{const r=await request(del,"DELETE");if(!r.ok&&r.status!==404)return false;return (await request(head,"HEAD")).status===404;};
   // Limited concurrency; no arbitrary keys or bucket listing.
   const tasks=Array.from({length:count},(_,i)=>()=>remove(remotePhotoCleanupUrl(process.env,"DELETE",job,i+1).url,remotePhotoCleanupUrl(process.env,"HEAD",job,i+1).url));
   tasks.push(()=>remove(remoteResultUrl(process.env,"DELETE",job,size,sha).url,remoteResultUrl(process.env,"HEAD",job,size,sha).url));
   for(let i=0;i<tasks.length;i+=5)if(!(await Promise.all(tasks.slice(i,i+5).map(f=>f()))).every(Boolean))return false;
   return true;
  }
 });
}
