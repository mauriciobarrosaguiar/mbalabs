import {getSupabaseAdmin} from "@/lib/supabase-admin";
import {handleRemoteWorker} from "@/app/apps/geomap/remote-worker-api";
import {remotePhotoUrl} from "@/app/apps/geomap/remote-r2";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(req:Request){
 return handleRemoteWorker(req,process.env,async(name,args)=>{
  const client=getSupabaseAdmin() as any;
  const {data,error}=await client.rpc(name,args);
  return {data,error};
 },(job,index,size)=>remotePhotoUrl(process.env,"GET",job,index,size).url);
}
