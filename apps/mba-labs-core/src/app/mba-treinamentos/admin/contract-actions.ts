"use server";
import {requireTrainingAdmin} from "./access";
import {getTrainingLogo} from "./training-logo";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import type {SupabaseClient} from "@supabase/supabase-js";
import {getProvider,getSignedContracts} from "./contract-storage";
import {contractNumber,fillContract,validTemplate,contractValue,contractPartyFields,contractTitle,initialContractBody,knownProviderName,upgradeStandardBody,mergeLinkedLead,refreshStandardIdentity,type ContractRecord,type ContractTemplate,type FinanceSnapshot} from "./contract-model";
import {normalizeCpf,normalizeCnpj} from "./student-fields";
import {parsePayment,parseOriginal} from "./payment-plan";
import {importSigned,renderContract} from "./contract-pdf";
const base="/mba-treinamentos/admin?tab=contratos";
const get=(f:FormData,k:string,max=40000)=>{const s=String(f.get(k)??"").trim();if(s.length>max)throw Error("Campo demasiado longo.");return s};
const id=(s:string)=>{if(!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(s))throw Error("Identificador inválido.");return s};
const rev=(f:FormData)=>{const n=Number(get(f,"revision"));if(!Number.isInteger(n)||n<1)throw Error("Revisão inválida.");return n};
const check=(v:unknown)=>{if(v)throw Error("Falha ao salvar. Confira os dados ou recarregue a página.")};
const safeError=(e:unknown)=>e instanceof Error?e.message:"Não foi possível concluir.";
const back=(suffix="")=>{revalidatePath("/mba-treinamentos/admin");redirect(base+suffix)};
async function approvedInstitutionTemplate(db:SupabaseClient){
 const result=await db.from("mba_training_contract_templates").select("version,title,body,provider,logo_base64,logo_type").eq("approved",true).order("version",{ascending:false}).limit(1).maybeSingle();
 check(result.error);return result.data;
}
async function defaultInstitutionProvider(db:SupabaseClient){
 const legacy=await getProvider(db);
 return {name:knownProviderName,document:legacy?.provider_cpf??"",address:legacy?.provider_address??"",contact:legacy?.provider_contact??"https://mbaagrodrones.com.br"};
}
export async function saveInstitution(form:FormData){
 const {db,userId,owner}=await requireTrainingAdmin();
 if(userId!==owner)redirect("/mba-treinamentos/admin/acesso?motivo=conta");
 let status="empresa-ok";
 try{
  const name=get(form,"provider_name",180),document=get(form,"provider_document",25),address=get(form,"provider_address",350),contact=get(form,"provider_contact",200);
  const doc=normalizeCpf(document)||normalizeCnpj(document);
  if(!name||!doc)throw Error("Nome e CPF/CNPJ válido são necessários.");
  const active=await approvedInstitutionTemplate(db);
  const {error}=await db.from("mba_training_contract_templates").insert({
   title:active?.title??contractTitle,body:upgradeStandardBody(active?.body??initialContractBody),
   provider:{name,document,address,contact},logo_base64:active?.logo_base64??getTrainingLogo().toString("base64"),logo_type:active?.logo_type??"image/png",approved:true,created_by:userId
  });check(error);
 }catch{status="empresa-erro"}
 revalidatePath("/mba-treinamentos/admin");
 redirect("/mba-treinamentos/admin?tab=empresa&status="+status);
}
export async function saveTemplate(form:FormData){
 const {db,userId}=await requireTrainingAdmin();let status="modelo-ok";
 try{
 const title=get(form,"title",180),body=get(form,"body");
 if(!title||!body||!validTemplate(body))throw Error("Confira o modelo.");
 const active=await approvedInstitutionTemplate(db);
 const provider=active?.provider??await defaultInstitutionProvider(db);
 const logo_base64=getTrainingLogo().toString("base64"),logo_type="image/png";
 const {error}=await db.from("mba_training_contract_templates").insert({title,body,provider,logo_base64,logo_type,approved:form.get("approve")==="on",created_by:userId});check(error);
 }catch{status="modelo-erro"}back("&status="+status+"&model=1");
}
// The first explicit Generate action adopts the existing standard model. This is
// administrative selection, not legal certification. Unknown legal fields stay blank.
async function currentTemplate(db:SupabaseClient,userId:string):Promise<ContractTemplate>{
 const fields="version,title,body,provider,approved,created_at,logo_type" as const;
 const active=await db.from("mba_training_contract_templates").select(fields).eq("approved",true).order("version",{ascending:false}).limit(1).maybeSingle();
 check(active.error);
 if(active.data){
  const old=active.data as ContractTemplate,body=upgradeStandardBody(old.body);
  if(body===old.body)return old;
  const upgraded=await db.from("mba_training_contract_templates").insert({title:old.title,body,provider:old.provider,logo_base64:getTrainingLogo().toString("base64"),logo_type:"image/png",approved:true,created_by:userId}).select(fields).single();
  check(upgraded.error);return upgraded.data as ContractTemplate;
 }
 const [latest,legacy]=await Promise.all([db.from("mba_training_contract_templates").select(fields).order("version",{ascending:false}).limit(1).maybeSingle(),getProvider(db)]);
 check(latest.error);
 const provider=latest.data?.provider??{name:knownProviderName,document:legacy?.provider_cpf??"",address:legacy?.provider_address??"",contact:legacy?.provider_contact??"https://mbaagrodrones.com.br"};
 const initial=await db.from("mba_training_contract_templates").insert({title:latest.data?.title??contractTitle,body:upgradeStandardBody(latest.data?.body??initialContractBody),provider,logo_base64:getTrainingLogo().toString("base64"),logo_type:"image/png",approved:true,created_by:userId}).select(fields).single();
 check(initial.error);if(!initial.data)throw Error("Não foi possível ativar o modelo padrão.");return initial.data as ContractTemplate;
}
async function generateContractPdf(db:SupabaseClient,c:ContractRecord,userId:string){
 const result=await db.from("mba_training_contract_templates").select("logo_base64,logo_type,provider").eq("version",c.template_version).single();
 check(result.error);if(!result.data)throw Error("Modelo indisponível.");
 const bytes=await renderContract(c,result.data,false);
 const {error}=await db.rpc("mba_training_contract_finalize",{p_id:c.id,p_revision:c.revision,p_pdf:bytes.toString("base64"),p_actor:userId});
 if(error)throw Error("Não foi possível gerar: sincronize o financeiro e confira se a edição não mudou.");
}
const studentColumns="id,full_name,cpf,birth_date,email,phone,payer_name,payer_document,payer_contact,street,address_number,complement,district,municipality,state,postal_code,rg,nationality,civil_status,profession" as const;
async function linkedLead(db:SupabaseClient,enrollment:string){
 const {data,error}=await db.from("mba_training_leads").select("course,email,phone,city,uf").eq("enrollment_id",enrollment).limit(2);
 check(error);return data?.length===1?data[0]:null;
}
function isMinor(birth:unknown){return typeof birth==="string"&&birth>new Date(new Date().setFullYear(new Date().getFullYear()-18)).toISOString().slice(0,10)}
export async function createContract(form:FormData){
 const {db,userId}=await requireTrainingAdmin();let redirectTo="&status=contrato-erro",createdId="";
 try{
 const enrollment=id(get(form,"enrollment")),parent=get(form,"parent")?id(get(form,"parent")):null;
 if(!parent&&(await getSignedContracts(db)).includes(enrollment))throw Error("Contrato legado assinado: preserve a via arquivada.");
 if(!parent){
  const existing=await db.from("mba_training_contracts").select("id").eq("enrollment_id",enrollment).is("parent_id",null).neq("status","cancelado").maybeSingle();
  check(existing.error);if(existing.data){createdId=existing.data.id;throw Error("Contrato já gerado. Abra a versão existente.");}
 }
 const [en,fin]=await Promise.all([
  db.from("mba_training_enrollments").select("id,student_id,session_id,seat,payment_plan_version").eq("id",enrollment).single(),
  db.rpc("mba_training_contract_finance",{p_enrollment:enrollment})
 ]);
 if(en.error||fin.error||!en.data||!fin.data||en.data.seat==="cancelada")throw Error("Matrícula não localizada ou cancelada.");
 const finance=fin.data as FinanceSnapshot;
 const [student,session,lead]=await Promise.all([
  db.from("mba_training_students").select(studentColumns).eq("id",en.data.student_id).single(),
  db.from("mba_training_sessions").select("title,total_hours,city,venue,starts_on,ends_on").eq("id",en.data.session_id).single(),
  linkedLead(db,enrollment)
 ]);
 if(student.error||session.error||!student.data||!session.data)throw Error("Cadastro não encontrado.");
 const parentDoc=parent?await db.from("mba_training_contracts").select("number,status").eq("id",parent).eq("enrollment_id",enrollment).single():null;
 if(parentDoc&&(parentDoc.error||parentDoc.data?.status!=="assinado"))throw Error("Contrato original não localizado.");
 const template=await currentTemplate(db,userId),s=mergeLinkedLead(student.data,lead),t=session.data;
 const course=lead?.course??t.title,caar=get(form,"caar",300);
 const minor=isMinor(student.data.birth_date);
 const mode=get(form,"payer_mode"),self=mode==="self";
 if(mode==="other"&&!get(form,"contractor",180))throw Error("Informe o nome do responsável.");
 if(self&&minor)throw Error("Aluno menor: informe um responsável.");
 const party=contractPartyFields(s,template.provider,{contractor:self?"":get(form,"contractor",180),contractorDocument:self?"":get(form,"contractor_document",25),contractorContact:self?"":get(form,"contractor_contact",400),minor,self});
 const fields={...party,curso:course,turma:t.title,local:[t.venue,t.city].filter(Boolean).join(" — ")||contractValue(null),datas:t.starts_on.split("-").reverse().join("/")+" a "+t.ends_on.split("-").reverse().join("/"),horas:t.total_hours+" horas",servicos:get(form,"services",1000)||"Conforme oferta e programação informadas ao aluno.",caar:caar||(/\bcaar\b/i.test(course)?contractValue(null):"Conforme a oferta, quando contratado."),observacoes:get(form,"notes",1000)||"Sem condições adicionais."};
 const body=parentDoc?.data?"ADITIVO AO CONTRATO "+contractNumber(parentDoc.data.number)+"\nCONTRATADA: "+fields.contratada+".\n"+fields.identificacao_aluno_contratante+"\n\nCondições alteradas:\n"+fields.observacoes+"\n\nAs demais cláusulas do contrato original permanecem válidas.":fillContract(template.body,fields);
 const result=await db.from("mba_training_contracts").insert({enrollment_id:enrollment,parent_id:parent,template_version:template.version,title:parent?"ADITIVO CONTRATUAL":template.title,body,finance,created_by:userId,updated_by:userId}).select("*").single();
 if(result.error?.code==="23505"&&!parent){
  const existing=await db.from("mba_training_contracts").select("id").eq("enrollment_id",enrollment).is("parent_id",null).neq("status","cancelado").maybeSingle();
  if(existing.data){createdId=existing.data.id;redirectTo="&doc="+createdId+"&status=contrato-ok";}
  else check(result.error);
 }else{
  check(result.error);if(!result.data)throw Error("Contrato indisponível.");
  createdId=result.data.id;
  // New contracts are immediately archived as a generated, unsigned PDF. Aditivos
  // are edited first, as their clauses must describe modifications to a signed contract.
  if(!parent)await generateContractPdf(db,result.data as ContractRecord,userId);
  redirectTo="&doc="+createdId+"&status="+(parent?"contrato-criado":"contrato-gerado");
 }
 }catch(e){redirectTo=(createdId?"&doc="+createdId:"")+"&status=contrato-erro&reason="+encodeURIComponent(safeError(e).slice(0,160))}
 back(redirectTo)
}
export async function saveDraft(data:{id:string;revision:number;title:string;body:string}):Promise<{ok:boolean;revision?:number;message?:string}>{
 const {db,userId}=await requireTrainingAdmin();
 try{
 if(!data.title.trim()||data.title.length>180||!data.body.trim()||data.body.length>40000||!Number.isInteger(data.revision)||data.revision<1)throw Error("Confira o título e texto.");
 const {data:result,error}=await db.from("mba_training_contracts").update({title:data.title.trim(),body:data.body,revision:data.revision+1,updated_by:userId,updated_at:new Date().toISOString()}).eq("id",id(data.id)).eq("revision",data.revision).eq("status","rascunho").select("revision").maybeSingle();
 if(error||!result)throw Error("Rascunho alterado em outra sessão. Recarregue antes de salvar.");
 return {ok:true,revision:result.revision};
 }catch(e){return {ok:false,message:safeError(e)}}
}
export async function contractCommand(form:FormData){
 const {db,userId}=await requireTrainingAdmin();let doc="",status="contrato-ok",reason="";
 try{
 doc=id(get(form,"doc"));const revision=rev(form),op=get(form,"op");
 const {data,error}=await db.from("mba_training_contracts").select("*").eq("id",doc).eq("revision",revision).single();
 check(error);if(!data)throw Error("Contrato desatualizado.");const c=data as ContractRecord;
 if(op==="gerar"){
  if(c.status!=="rascunho"||form.get("confirm")!=="on")throw Error("Confira o texto e confirme antes de gerar.");
  await generateContractPdf(db,c,userId);
 }else if(op==="atualizar-cadastro"){
  if(c.parent_id||!["rascunho","gerado","aguardando"].includes(c.status))throw Error("Contrato formalizado: utilize aditivo.");
  const en=await db.from("mba_training_enrollments").select("student_id,seat").eq("id",c.enrollment_id).single();
  check(en.error);if(!en.data||en.data.seat==="cancelada")throw Error("Matrícula indisponível.");
  const [student,lead,template,finance]=await Promise.all([
   db.from("mba_training_students").select(studentColumns).eq("id",en.data.student_id).single(),
   linkedLead(db,c.enrollment_id),
   db.from("mba_training_contract_templates").select("provider").eq("version",c.template_version).single(),
   db.rpc("mba_training_contract_finance",{p_enrollment:c.enrollment_id})
  ]);
  check(student.error);check(template.error);check(finance.error);
  if(!student.data||!template.data||!finance.data)throw Error("Cadastro indisponível.");
  const s=mergeLinkedLead(student.data,lead),minor=isMinor(student.data.birth_date);
  let provider=template.data.provider;
  if(!provider.document?.trim()||!provider.address?.trim()||!provider.contact?.trim()){
   const latest=await db.from("mba_training_contract_templates").select("provider").eq("approved",true).order("version",{ascending:false}).limit(1).maybeSingle();
   check(latest.error);
   const candidate=latest.data?.provider;
   if(candidate&&candidate.name===provider.name&&(!provider.document?.trim()||provider.document.replace(/\D/g,"")===candidate.document?.replace(/\D/g,""))){
    provider={...provider,document:provider.document?.trim()||candidate.document,address:provider.address?.trim()||candidate.address,contact:provider.contact?.trim()||candidate.contact};
   }
  }
  const self=get(form,"payer_mode")==="self";
  if(self&&minor)throw Error("Aluno menor: informe um responsável.");
  const party=contractPartyFields(s,provider,{contractor:"",contractorDocument:"",contractorContact:"",minor,self});
  const body=refreshStandardIdentity(c.body,party,Boolean(student.data.payer_name),self);
  const patch=await db.from("mba_training_contracts").update({body,finance:finance.data,status:"rascunho",revision:revision+1,updated_by:userId,updated_at:new Date().toISOString()}).eq("id",doc).eq("revision",revision).eq("status",c.status).select("*").maybeSingle();
  check(patch.error);if(!patch.data)throw Error("Documento alterado. Recarregue a página.");
  await generateContractPdf(db,patch.data as ContractRecord,userId);
  status="contrato-cadastro-atualizado";
 }else if(op==="assinar"){
  if(form.get("confirm")!=="on")throw Error("Confira a via assinada antes de formalizar.");
  const files=[...form.getAll("signed"),...form.getAll("photo")].filter((v):v is File=>v instanceof File&&v.size>0);
  const bytes=await importSigned(files);if(bytes.length>4*1024*1024)throw Error("Arquivo final excede 4 MB.");
  const {error}=await db.rpc("mba_training_contract_sign",{p_id:doc,p_revision:revision,p_pdf:bytes.toString("base64"),p_actor:userId});check(error);
 }else if(op==="aguardando"||op==="cancelado"||op==="reabrir"||op==="sincronizar"){
  if(op==="cancelado"&&form.get("confirm")!=="on")throw Error("Confirme o cancelamento.");
  let patch:Record<string,unknown>={status:op==="reabrir"||op==="sincronizar"?"rascunho":op,updated_at:new Date().toISOString(),updated_by:userId};
  if(op==="cancelado")patch.cancelled_at=new Date().toISOString();
  if(op==="reabrir"||op==="sincronizar"){
   if(!["rascunho","gerado","aguardando"].includes(c.status))throw Error("Contrato formalizado: utilize aditivo.");
   patch={...patch,revision:revision+1};
   if(op==="sincronizar"){const {data,error}=await db.rpc("mba_training_contract_finance",{p_enrollment:c.enrollment_id});check(error);patch.finance=data}
  }
  const {data,error}=await db.from("mba_training_contracts").update(patch).eq("id",doc).eq("revision",revision).eq("status",c.status).select("id").maybeSingle();check(error);if(!data)throw Error("Documento alterado.");
 }else throw Error("Ação inválida.");
 }catch(e){status="contrato-erro";reason=safeError(e)}
 back((doc?"&doc="+doc:"")+"&status="+status+(reason?"&reason="+encodeURIComponent(reason.slice(0,160)):""))
}
export async function updateContractPayment(form:FormData){
 const {db,userId}=await requireTrainingAdmin();let doc="",status="contrato-ok",reason="";
 try{
 doc=id(get(form,"doc"));const revision=rev(form);
 if(form.get("confirm")!=="on")throw Error("Confirme a atualização do financeiro.");
 const {data:c,error}=await db.from("mba_training_contracts").select("enrollment_id,status,revision").eq("id",doc).eq("revision",revision).single();check(error);
 if(!c||c.status!=="rascunho")throw Error("Abra um rascunho editável.");
 const p=parsePayment(form);
 const result=await db.rpc("mba_training_contract_update_terms",{p_id:doc,p_revision:revision,...p,p_actor:userId,p_original:parseOriginal(form,p.p_price)});if(result.error)throw Error("Condições bloqueadas: confira recebimentos registrados e os valores.");
 // Re-read and require explicit synchronization; finalization also enforces it atomically.
 status="contrato-ok";
 }catch(e){status="contrato-erro";reason=safeError(e)}
 back((doc?"&doc="+doc:"")+"&status="+status+(reason?"&reason="+encodeURIComponent(reason.slice(0,160)):""))
}
