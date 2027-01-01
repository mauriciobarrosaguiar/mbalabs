"use server";
import { requireOperator } from "./access";
import { revalidatePath } from "next/cache";
import { stages } from "./operations";
import { phoneBR } from "./operations";
import { parsePrice, UFS } from "./student-fields";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const path = "/mba-treinamentos/admin";
export async function moveLead(input:{id:string;from:string;to:string;loss?:string;service:boolean}) {
 const {db,userId,owner,crm}=await requireOperator();
 if(!crm||!uuid.test(input.id)||!Object.hasOwn(stages,input.from)||!Object.hasOwn(stages,input.to)||input.from===input.to||(!input.service&&(input.from==="convertido"||input.to==="convertido"))|| (input.to==="perdido"&&(!input.loss?.trim()||input.loss.length>300)))return {ok:false,message:"Etapa inválida ou motivo não informado."};
 const {error}=await db.rpc("mba_agro_move_lead",{actor_id:userId,owner_id:owner,request_id:crypto.randomUUID(),target_id:input.id,old_stage:input.from,new_stage:input.to,reason:input.loss?.trim()||null,is_service:input.service});
 if(error)return {ok:false,message:"Não foi possível mover o lead. Confira suas permissões ou atualize a página se a etapa mudou."};
 revalidatePath(path);
 return {ok:true,message:"Etapa atualizada."};
}
export async function saveService(form:FormData) {
 const {db,userId,owner,crm,admin}=await requireOperator();
 if(!crm)return {ok:false,message:"Sem permissão."};
 const get=(k:string)=>String(form.get(k)??"").trim();
 const op=get("op"),id=get("id")||crypto.randomUUID();
 if(!uuid.test(id)||!["create","edit","quote"].includes(op))return {ok:false,message:"Operação inválida."};
 let data:Record<string,unknown>={};
 if(op==="quote"){
  const area=Number(get("area").replace(",","."));
  const rate=parsePrice(get("rate")),fixed=get("fixed")?parsePrice(get("fixed")):0;
  if(!Number.isFinite(area)||area<=0||area>1000000||Math.abs(Math.round(area*100)-area*100)>0.000001||rate===null||rate<=0||fixed===null||get("notes").length>2000||Math.round(area*rate)+fixed>100000000)return {ok:false,message:"Confira a área e os valores do orçamento."};
  data={area,rate,fixed,notes:get("notes")};
 }else{
  const name=get("name"),phone=phoneBR(get("phone")),city=get("city"),uf=get("uf"),service=get("service"),email=get("email"),source=get("source"),notes=get("notes");
  if(name.length<2||name.length>150||!/^55[1-9]\d{9,10}$/.test(phone)||city.length<2||city.length>100||!UFS.some(v=>v===uf)||!["pulverizacao","solidos","mapeamento"].includes(service)||email.length>200||(email&&!/^\S+@\S+\.\S+$/.test(email))||!source||source.length>120||notes.length>2000||get("farm").length>200)return {ok:false,message:"Confira os dados do contato."};
  const follow=get("follow")?new Date(get("follow")+"-03:00"):null;
  if(follow&&!Number.isFinite(follow.getTime()))return {ok:false,message:"Data inválida."};
  data={name,phone,city,uf,service,email:email||null,source,notes,farm:get("farm"),follow_up:follow?.toISOString()??null,...(admin&&get("agent")?{agent:get("agent")}:{})};
 }
 const {error}=await db.rpc("mba_agro_service_command",{actor_id:userId,owner_id:owner,request_id:crypto.randomUUID(),op,target_id:id,d:data});
 if(error)return {ok:false,message:"Não foi possível salvar. Confira os dados e suas permissões."};
 revalidatePath(path);
 return {ok:true,message:"Salvo com sucesso."};
}
