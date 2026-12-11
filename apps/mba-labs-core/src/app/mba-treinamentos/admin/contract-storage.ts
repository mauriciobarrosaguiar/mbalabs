import "server-only";
import type {SupabaseClient} from "@supabase/supabase-js";
export const signedBucket="mba-training-signed-contracts";
export const signedPath=(id:string)=>id+".pdf";
export async function getProvider(db:SupabaseClient){
 const {data,error}=await db.from("mba_training_contract_settings").select("provider_cpf,provider_address,provider_contact").eq("id",true).maybeSingle();
 if(error)throw error;return data;
}
export async function getSignedContracts(db:SupabaseClient){
 const bucket=await db.storage.getBucket(signedBucket);
 if(bucket.error||!bucket.data||bucket.data.public)return [];
 const {data,error}=await db.storage.from(signedBucket).list("",{limit:1000});
 if(error||!data)return [];
 return data.filter(x=>x.id&&/^[0-9a-f-]{36}\.pdf$/i.test(x.name)).map(x=>x.name.slice(0,-4));
}
