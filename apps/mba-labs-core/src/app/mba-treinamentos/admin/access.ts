import "server-only";
import { getSupabaseServer } from "@/lib/supabase";
import { isSuperAdminType } from "@/lib/core-data";
import { createClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";

export async function requireTrainingAdmin() {
  const auth=await getSupabaseServer();
  const {data:{user},error:authError}=await auth.auth.getUser();
  if(authError||!user)redirect("/login?next=%2Fmba-treinamentos%2Fadmin");
  const owner=process.env.MBA_TRAINING_OWNER_USER_ID?.trim();
  if(!owner)redirect("/mba-treinamentos/admin/acesso?motivo=config");
  if(user.id!==owner)redirect("/mba-treinamentos/admin/acesso?motivo=conta");
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!key)redirect("/mba-treinamentos/admin/acesso?motivo=config");
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>fetch(input,{...init,cache:"no-store"})}});
  const {data:profile,error}=await db.from("core_usuarios").select("tipo,status").eq("auth_user_id",user.id).maybeSingle();
  if(error||!profile||profile.status!=="ativo"||!isSuperAdminType(profile.tipo))redirect("/mba-treinamentos/admin/acesso?motivo=perfil");
  return {userId:user.id,db};
}
