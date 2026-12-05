import {getCurrentUserProfile} from "@/lib/core-data";
import {getSupabaseAdmin} from "@/lib/supabase-admin";
import {mobileRequest,remoteMobileEnabled} from "@/app/apps/geomap/remote-mobile-api";
import {remotePhotoUrl,remoteResultUrl} from "@/app/apps/geomap/remote-r2";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(req:Request){
 let owner:string;
 try{const current=await getCurrentUserProfile("/apps/geomap");if(!current.isAdminMaster)return new Response(null,{status:403});owner=current.authUser.id;}catch{return new Response(null,{status:401});}
 if(!remoteMobileEnabled(process.env,owner))return new Response(null,{status:404});
 const db=getSupabaseAdmin() as any;
 const fields="id,name,state,photos,updated_at,stage,progress,expires_at,result_bytes,result_sha";
 return mobileRequest(req,process.env,owner,{
  rpc:async(name,args)=>{const {data,error}=await db.rpc(name,args);return {data,error};},
  get:async(o,d,j)=>{const {data,error}=await db.from("geomap_remote_jobs").select(fields).eq("owner_id",o).eq("device_id",d).eq("id",j).maybeSingle();if(error)throw Error("queue");return data;},
  list:async(o,d)=>{const {data,error}=await db.from("geomap_remote_jobs").select(fields).eq("owner_id",o).eq("device_id",d).order("cleaned_at",{ascending:true,nullsFirst:true}).order("created_at",{ascending:false}).limit(5);if(error)throw Error("queue");return data??[];}
 },{
  resultLink:(job,size,sha,ttl)=>remoteResultUrl(process.env,"GET",job,size,sha,new Date(),ttl).url,
  sign:(method,job,index,size)=>remotePhotoUrl(process.env,method,job,index,size).url,
  head:async(url,size)=>{const r=await fetch(url,{method:"HEAD",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});return r.ok&&Number(r.headers.get("content-length"))===size;}
 });
}
