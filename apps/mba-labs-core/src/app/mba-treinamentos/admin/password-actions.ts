"use server";
import {randomBytes} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {requireOperator,requireTrainingAdmin} from "./access";
import {isSuperAdminType} from "@/lib/core-data";
import {getSupabaseServer} from "@/lib/supabase";

export type PasswordResult={message:string;ok:boolean;password?:string};
const fail=(message:string):PasswordResult=>({ok:false,message});
const success=(message:string):PasswordResult=>({ok:true,message});
function anonymousAuth(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 if(!url||!key)throw Error("config");
 return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,flowType:"implicit"}});
}
const validId=(id:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
async function audit(db:Awaited<ReturnType<typeof requireOperator>>["db"], actor:string,target:string,action:string){
 const {error}=await db.from("mba_training_events").insert({id:crypto.randomUUID(),actor,target,action,detail:{},at_time:new Date().toISOString()});
 return !error;
}
export async function changeOwnPassword(_previous:PasswordResult,form:FormData):Promise<PasswordResult>{
 const {db,userId}=await requireOperator();
 const current=String(form.get("current")??""),next=String(form.get("password")??""),confirmation=String(form.get("confirmPassword")??"");
 if(!current||current.length>256||next.length<12||next.length>128||next!==confirmation||next===current)return fail("Informe a senha atual e uma senha nova de 12 a 128 caracteres, confirmada e diferente da atual.");
 try {
  const auth=await getSupabaseServer();
  const {data:{user},error}=await auth.auth.getUser();
  if(error||user?.id!==userId||!user.email)return fail("Sessão inválida. Entre novamente.");
  // Validate current credentials in an isolated client; never replace the administrator's session.
  const isolated=anonymousAuth();
  const verified=await isolated.auth.signInWithPassword({email:user.email,password:current});
  if(verified.error||verified.data.user?.id!==userId)return fail("Senha atual incorreta ou acesso temporariamente indisponível.");
  const changed=await isolated.auth.updateUser({password:next});
  await isolated.auth.signOut({scope:"local"}).catch(()=>null);
  if(changed.error)return fail("Não foi possível alterar a senha. Tente a recuperação por e-mail.");
  await audit(db,userId,userId,"password_changed");
  return success("Senha alterada. Use a nova senha no próximo acesso.");
 }catch{return fail("Não foi possível alterar a senha. Tente novamente.");}
}
export async function manageStaffPassword(_previous:PasswordResult,form:FormData):Promise<PasswordResult>{
 const {db,userId,owner}=await requireTrainingAdmin();
 const target=String(form.get("member")??""),mode=String(form.get("mode")??"");
 if(!validId(target)||target===owner||target===userId||!["reset","initial"].includes(mode))return fail("Selecione outro colaborador ativo.");
 try{
  const {data:staff,error}=await db.from("mba_training_staff").select("id,email,enabled").eq("id",target).eq("enabled",true).maybeSingle();
  if(error||!staff)return fail("Colaborador ativo não encontrado.");
  const account=await db.auth.admin.getUserById(target);
  if(account.error||!account.data.user?.email_confirmed_at||account.data.user.email?.toLowerCase()!==staff.email)return fail("Confirme primeiro o e-mail do colaborador.");
  if(mode==="reset"){
   const result=await anonymousAuth().auth.resetPasswordForEmail(staff.email,{redirectTo:"https://mbaagrodrones.com.br/alterar-senha"});
   if(result.error)return fail("Não foi possível enviar o e-mail de recuperação. Tente novamente.");
   await audit(db,userId,target,"password_recovery_requested");
   return success("Link de recuperação solicitado. O colaborador deve conferir o e-mail e o spam.");
  }
  // Only the configured owner (verified global super-administrator) can reset another person's shared Auth credential.
  if(userId!==owner||form.get("confirmReset")!=="on")return fail("Somente o responsável geral pode gerar a senha inicial, após confirmar o aviso.");
  const core=await db.from("core_usuarios").select("tipo").eq("auth_user_id",target).maybeSingle();
  if(core.error||core.data&&isSuperAdminType(core.data.tipo))return fail("Contas de outros superadministradores devem recuperar a própria senha.");
  const password="Mb!"+randomBytes(21).toString("base64url")+"7a";
  const changed=await db.auth.admin.updateUserById(target,{password});
  if(changed.error)return fail("Não foi possível gerar a senha. Use a recuperação por e-mail.");
  const logged=await audit(db,userId,target,"password_initial_generated");
  return {ok:true,password,message:logged?"Senha gerada. Entregue-a em canal privado e oriente o colaborador a alterá-la.":"Senha gerada, mas o registro de auditoria não foi confirmado. Entregue-a em canal privado."};
 }catch{return fail("Não foi possível concluir a operação.");}
}
