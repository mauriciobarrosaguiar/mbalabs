"use server";
import {requireTrainingAdmin} from "./access";
import {PDFDocument} from "pdf-lib";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import {getSignedContracts} from "./contract-storage";
import {address,contractNumber,fillContract,validTemplate,type ContractRecord,type ContractTemplate,type FinanceSnapshot} from "./contract-model";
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
export async function saveTemplate(form:FormData){
 const {db,userId}=await requireTrainingAdmin();let status="modelo-ok";
 try{
 const title=get(form,"title",180),body=get(form,"body"),name=get(form,"provider_name",180),document=get(form,"provider_document",25),providerAddress=get(form,"provider_address",350),contact=get(form,"provider_contact",200);
 const doc=normalizeCpf(document)||normalizeCnpj(document);
 if(!title||!body||!name||!doc||!providerAddress||!contact||!validTemplate(body))throw Error("Confira o modelo e os dados institucionais.");
 let logo_base64="",logo_type="";const file=form.get("logo");
 if(file instanceof File&&file.size){
  if(file.size>1_300_000||!["image/png","image/jpeg"].includes(file.type))throw Error("Use PNG/JPG original com até 1,3 MB.");
  const bytes=Buffer.from(await file.arrayBuffer()),pdf=await PDFDocument.create();
  if(file.type==="image/png")await pdf.embedPng(bytes);else await pdf.embedJpg(bytes);
  logo_base64=bytes.toString("base64");logo_type=file.type;
 }else{
  const {data,error}=await db.from("mba_training_contract_templates").select("logo_base64,logo_type").order("version",{ascending:false}).limit(1).maybeSingle();check(error);
  if(!data)throw Error("Anexe o arquivo original da marca.");
  ({logo_base64,logo_type}=data);
 }
 const {error}=await db.from("mba_training_contract_templates").insert({title,body,provider:{name,document:doc,address:providerAddress,contact},logo_base64,logo_type,approved:form.get("approve")==="on",created_by:userId});check(error);
 }catch{status="modelo-erro"}back("&status="+status+"&model=1");
}
export async function createContract(form:FormData){
 const {db,userId}=await requireTrainingAdmin();let redirectTo="&status=contrato-erro";
 try{
 const enrollment=id(get(form,"enrollment")),parent=get(form,"parent")?id(get(form,"parent")):null;
 if(!parent&&(await getSignedContracts(db)).includes(enrollment))throw Error("Contrato legado assinado: preserve a via arquivada.");
 const [en,tm,fin]=await Promise.all([
  db.from("mba_training_enrollments").select("id,student_id,session_id,seat,payment_plan_version").eq("id",enrollment).single(),
  db.from("mba_training_contract_templates").select("version,title,body,provider,approved,created_at,logo_type").eq("approved",true).order("version",{ascending:false}).limit(1).maybeSingle(),
  db.rpc("mba_training_contract_finance",{p_enrollment:enrollment})
 ]);
 if(en.error||tm.error||fin.error||!en.data||!tm.data||!fin.data||en.data.seat==="cancelada"||en.data.payment_plan_version!==1)throw Error("Confira o modelo aprovado e as condições comerciais.");
 const template=tm.data as ContractTemplate,finance=fin.data as FinanceSnapshot;
 const [student,session,lead]=await Promise.all([
  db.from("mba_training_students").select("id,full_name,cpf,birth_date,email,phone,payer_name,payer_document,payer_contact,street,address_number,complement,district,municipality,state,postal_code").eq("id",en.data.student_id).single(),
  db.from("mba_training_sessions").select("title,total_hours,city,venue,starts_on,ends_on").eq("id",en.data.session_id).single(),
  db.from("mba_training_leads").select("course").eq("enrollment_id",enrollment).maybeSingle()
 ]);
 if(student.error||session.error||lead.error||!student.data||!session.data)throw Error("Cadastro não encontrado.");
 const s=student.data,t=session.data,p=template.provider;
 if(!s.cpf||!normalizeCpf(s.cpf)||!s.street||!s.address_number||!s.municipality||!s.state||!s.postal_code)throw Error("Complete os dados do aluno antes de gerar o contrato.");
 const course=lead.data?.course??t.title,caar=get(form,"caar",300);
 if(!parent&&/\bcaar\b/i.test(course)&&!caar)throw Error("Informe a instituição responsável pelo CAAR.");
 const hasOverride=!!get(form,"contractor",180)||!!get(form,"contractor_document",25)||!!get(form,"contractor_contact",400);
 const contractor=hasOverride?get(form,"contractor",180):s.payer_name??"",contractorRaw=hasOverride?get(form,"contractor_document",25):s.payer_document??"",contractorContact=hasOverride?get(form,"contractor_contact",400):s.payer_contact??"";
 if(s.birth_date&&s.birth_date>new Date(new Date().setFullYear(new Date().getFullYear()-18)).toISOString().slice(0,10)&&!contractor)throw Error("Alunos menores de idade exigem responsável legal.");
 if(contractor&&(!(normalizeCpf(contractorRaw)||normalizeCnpj(contractorRaw))||!contractorContact))throw Error("Complete os dados do contratante.");
 const fields={contratada:p.name,documento_contratada:p.document,endereco_contratada:p.address,contato_contratada:p.contact,
 aluno:s.full_name,cpf_aluno:s.cpf,endereco_aluno:address(s),contato_aluno:[s.email,s.phone].filter(Boolean).join(" / ")||"Não informado",
 contratante:contractor||s.full_name,documento_contratante:contractor?contractorRaw:s.cpf,contato_contratante:contractor?contractorContact:[address(s),s.email,s.phone].filter(Boolean).join(" / "),
 curso:course,turma:t.title,local:[t.venue,t.city].filter(Boolean).join(" — "),datas:t.starts_on.split("-").reverse().join("/")+" a "+t.ends_on.split("-").reverse().join("/"),horas:t.total_hours+" horas",servicos:get(form,"services",1000)||"Conforme oferta e programação informadas ao aluno.",caar:caar||"Não incluído neste contrato.",observacoes:get(form,"notes",1000)||"Sem condições adicionais."};
 const parentDoc=parent?await db.from("mba_training_contracts").select("number,status").eq("id",parent).eq("enrollment_id",enrollment).single():null;
 if(parentDoc&&(parentDoc.error||parentDoc.data?.status!=="assinado"))throw Error("Contrato original não localizado.");
 const body=parentDoc?.data?"ADITIVO AO CONTRATO "+contractNumber(parentDoc.data.number)+"\nIdentificação: "+fields.contratante+" e "+fields.contratada+".\n\nCondições alteradas (descreva antes de gerar):\n"+fields.observacoes+"\n\nAs demais cláusulas do contrato original permanecem válidas.":fillContract(template.body,fields);
 const result=await db.from("mba_training_contracts").insert({enrollment_id:enrollment,parent_id:parent,template_version:template.version,title:parent?"ADITIVO CONTRATUAL":template.title,body,finance,created_by:userId,updated_by:userId}).select("id").single();
 check(result.error);if(result.data)redirectTo="&doc="+result.data.id+"&status=contrato-criado";
 }catch(e){redirectTo="&status=contrato-erro&reason="+encodeURIComponent(safeError(e).slice(0,160))}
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
  const result=await db.from("mba_training_contract_templates").select("logo_base64,logo_type,provider").eq("version",c.template_version).single();
  check(result.error);if(!result.data)throw Error("Modelo indisponível.");
  const bytes=await renderContract(c,result.data,false);
  const {error}=await db.rpc("mba_training_contract_finalize",{p_id:doc,p_revision:revision,p_pdf:bytes.toString("base64"),p_actor:userId});
  if(error)throw Error("Não foi possível gerar: sincronize o financeiro e confira se o rascunho não mudou.");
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
