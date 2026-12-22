import "server-only";
import { getSupabaseServer } from "@/lib/supabase";
import { isSuperAdminType } from "@/lib/core-data";
import { createClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import {headers} from "next/headers";
import {trainingAdminDestination} from "@/lib/training-only";

export async function requireOperator() {
  const auth=await getSupabaseServer();
  const {data:{user},error:authError}=await auth.auth.getUser();
  if(authError||!user){
    const target=trainingAdminDestination((await headers()).get("x-mba-current-path"));
    redirect("/login?next="+encodeURIComponent(target));
  }
  const owner=process.env.MBA_TRAINING_OWNER_USER_ID?.trim();
  if(!owner)redirect("/mba-treinamentos/admin/acesso?motivo=config");
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!key)redirect("/mba-treinamentos/admin/acesso?motivo=config");
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>fetch(input,{...init,cache:"no-store"})}});
  if(user.id!==owner){
    const {data:member,error}=await db.from("mba_training_staff").select("profile,rights,all_leads,email").eq("id",user.id).eq("enabled",true).maybeSingle()
    if(error||!member||!user.email_confirmed_at||user.email?.toLowerCase()!==member.email)redirect("/mba-treinamentos/admin/acesso?motivo=conta")
    const admin=member.profile==="admin"
    return {db,userId:user.id,owner,admin,crm:admin||member.rights.includes("crm"),finance:admin||member.rights.includes("finance"),academic:admin||member.rights.includes("academic"),all:admin||member.all_leads}
  }
  const {data:profile,error}=await db.from("core_usuarios").select("tipo,status").eq("auth_user_id",user.id).maybeSingle();
  if(error||!profile||profile.status!=="ativo"||!isSuperAdminType(profile.tipo))redirect("/mba-treinamentos/admin/acesso?motivo=perfil");
  return {userId:user.id,db,owner,admin:true,crm:true,finance:true,academic:true,all:true};
}

export async function requireTrainingAdmin(){
 const ctx=await requireOperator()
 if(!ctx.admin)redirect("/mba-treinamentos/admin/acesso?motivo=conta")
 return ctx
}
export async function requireAcademic(){
 const ctx=await requireOperator();
 if(!ctx.academic)redirect("/mba-treinamentos/admin/acesso?motivo=conta");
 return ctx;
}
