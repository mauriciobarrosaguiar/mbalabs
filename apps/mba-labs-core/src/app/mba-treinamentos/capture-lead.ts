"use server";
import {createClient} from "@supabase/supabase-js";
import {createHmac} from "node:crypto";
import {headers} from "next/headers";
import {phoneBR} from "./admin/operations";
import {UFS} from "./admin/student-fields";
const courses=["Piloto de drone agrícola","Piloto de drone agrícola + CAAR","Treinamento corporativo"];
const profiles=["Busco uma nova profissão","Produtor rural","Prestador de serviços","Profissional do agro","Outro"];
const experiences=["Nunca pilotei","Tenho alguma experiência","Já opero drones"];
export async function captureLead(form:FormData):Promise<{ok:boolean;message?:string}> {
 const get=(k:string)=>String(form.get(k)??"").trim();
 const name=get("name"),phone=phoneBR(get("phone")),city=get("city"),uf=get("uf"),course=get("course"),profile=get("profile"),experience=get("experience");
 if(get("website")||get("consent")!=="on"||name.length<2||name.length>150||!/^55[1-9]\d{9,10}$/.test(phone)||city.length<2||city.length>100||!UFS.some(v=>v===uf)||!courses.includes(course)||(!!profile&&!profiles.includes(profile))||(!!experience&&!experiences.includes(experience)))return {ok:false,message:"Confira os campos e confirme a ciência sobre o atendimento."};
 const owner=process.env.MBA_TRAINING_OWNER_USER_ID?.trim(),key=process.env.SUPABASE_SERVICE_ROLE_KEY,url=process.env.NEXT_PUBLIC_SUPABASE_URL;
 if(!owner||!key||!url)return {ok:false,message:"Cadastro temporariamente indisponível. Tente novamente em instantes."};
 try{
  const h=await headers();
  const ip=(h.get("x-vercel-forwarded-for")??h.get("x-forwarded-for")??"unknown").split(",")[0].trim().slice(0,120);
  const fingerprint=createHmac("sha256",key).update("mba-site-lead:"+ip).digest("hex");
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {error}=await db.rpc("mba_training_capture_interest",{p_owner:owner,p_name:name,p_phone:phone,p_city:city,p_uf:uf,p_course:course,p_profile:profile||null,p_experience:experience||null,p_fingerprint:fingerprint});
  if(error)return {ok:false,message:"Não foi possível registrar seu interesse. Aguarde um momento e tente novamente."};
  return {ok:true};
 }catch{return {ok:false,message:"Não foi possível registrar seu interesse. Verifique sua conexão e tente novamente."}}
}
