"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireTrainingAdmin,requireAcademic } from "./access";

import { CIVIL, UFS, normalizeCpf, normalizeCnpj } from "./student-fields";
import { parsePayment, parseOriginal } from "./payment-plan";
import { PDFDocument } from "pdf-lib";
import { signedBucket, signedPath } from "./contract-storage";
import { getCanvaTemplate, validateCanvaPdf, templateBucket, templatePath } from "./canva-template";

const panel = "/mba-treinamentos/admin";
function field(form: FormData, key: string, max: number, optional = false) {
  const value = String(form.get(key) ?? "").trim();
  if ((!optional && !value) || value.length > max) throw new Error("invalid");
  return value;
}
function uuid(form: FormData,key: string) {
  const value=field(form,key,36);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new Error("invalid");
  return value;
}
function date(form: FormData,key: string) {
  const value=field(form,key,10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)) || new Date(value).toISOString().slice(0,10)!==value) throw new Error("invalid");
  return value;
}
function percent(form: FormData,key: string) {
  const value=Number(field(form,key,6));
  if (!Number.isFinite(value) || value<0 || value>100) throw new Error("invalid");
  return value;
}
async function perform(action:(context:Awaited<ReturnType<typeof requireTrainingAdmin>>)=>Promise<void>,tab:string) {
  const context = await (["agenda","matriculas","certificados"].includes(tab)?requireAcademic():requireTrainingAdmin());
  let status="ok";
  try { await action(context); } catch { status="erro"; }
  revalidatePath(panel);
  redirect(panel+"?tab="+tab+"&status="+status);
}
function studentData(form:FormData) {
  const email=field(form,"email",200,true);
  if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Error("invalid");
  const rawCpf=field(form,"cpf",18,true),cpf=rawCpf?normalizeCpf(rawCpf):null;
  if(rawCpf&&!cpf)throw new Error("invalid");
  const rawCep=field(form,"postal_code",12,true);
  const cep=rawCep.replace(/[\s-]/g,"");
  if(rawCep&&!/^\d{8}$/.test(cep))throw new Error("invalid");
  const birth=field(form,"birth_date",10,true)?date(form,"birth_date"):null;
  if(birth&&birth>new Date().toLocaleDateString("en-CA",{timeZone:"America/Araguaina"}))throw new Error("invalid");
  const civil=field(form,"civil_status",20,true),state=field(form,"state",2,true).toUpperCase();
  if(civil&&!CIVIL.some(([v])=>v===civil))throw new Error("invalid");
  if(state&&!UFS.some(v=>v===state))throw new Error("invalid");
  const payer_name=field(form,"payer_name",180,true),payer_raw=field(form,"payer_document",25,true),payer_contact=field(form,"payer_contact",400,true),payer_document=payer_raw?normalizeCpf(payer_raw)||normalizeCnpj(payer_raw):null;
  if((payer_name||payer_raw||payer_contact)&&(!payer_name||!payer_document||!payer_contact))throw Error("Contratante incompleto");
  return {payer_name:payer_name||null,payer_document,payer_contact:payer_contact||null,full_name:field(form,"name",150),email:email||null,phone:field(form,"phone",30,true)||null,cpf,rg:field(form,"rg",40,true)||null,birth_date:birth,nationality:field(form,"nationality",60,true)||null,civil_status:civil||null,profession:field(form,"profession",120,true)||null,postal_code:cep||null,street:field(form,"street",180,true)||null,address_number:field(form,"address_number",20,true)||null,complement:field(form,"complement",100,true)||null,district:field(form,"district",100,true)||null,municipality:field(form,"municipality",100,true)||null,state:state||null};
}
export async function createStudent(form:FormData) {
 const {db,userId}=await requireTrainingAdmin();
 let id:string|null=null,duplicate=false;
 try{
 const student=studentData(form),sameName=student.full_name.replace(/[%_\\]/g,m=>"\\"+m);
 const {data:matches,error:lookupError}=await db.from("mba_training_students").select("id,cpf,phone,email").ilike("full_name",sameName);
 if(lookupError)throw lookupError;
 const phone=(v:string|null)=>v?.replace(/\D/g,"").replace(/^55(?=\d{10,11}$)/,"")??"";
 duplicate=Boolean(matches?.some(s=>(student.cpf&&student.cpf===s.cpf)||(phone(student.phone)&&phone(student.phone)===phone(s.phone))||(student.email&&student.email.toLowerCase()===s.email?.toLowerCase())));
 if(!duplicate){const {data,error}=await db.from("mba_training_students").insert({...student,created_by:userId}).select("id").single();if(error||!data)throw new Error("invalid");id=data.id;}
 }catch{redirect(panel+"?tab=alunos&status=erro");}
 if(duplicate)redirect(panel+"?tab=alunos&status=aluno-duplicado");
 revalidatePath(panel);
 redirect(panel+"?tab=matriculas&status=aluno&student="+encodeURIComponent(id!));
}
export async function updateStudent(form:FormData) {
  await perform(async ({db,userId})=>{
    const {error}=await db.from("mba_training_students").update({...studentData(form),updated_by:userId,updated_at:new Date().toISOString()}).eq("id",uuid(form,"student_id")).select("id").single();
    if(error)throw error;
  },"alunos");
}
async function finishPayment(form:FormData,isNew:boolean){
 const {db,userId,owner}=await requireTrainingAdmin();
 let id:string|null=null;
 try{
   const payment=parsePayment(form);const p_original=parseOriginal(form,payment.p_price);
   const result=isNew
     ? await db.rpc("mba_training_command",{op:"enroll",target_id:uuid(form,"student"),request_id:uuid(form,"request"),actor_id:userId,owner_id:owner,d:{session:uuid(form,"session"),...payment,p_original}})
     : await db.rpc("mba_training_save_payment_details",{p_enrollment:uuid(form,"enrollment"),...payment,p_actor:userId,p_original});
   if(result.error||typeof result.data!=="string")throw new Error("invalid");
   id=result.data;
 }catch{const existing=String(form.get("enrollment")??"");if(!isNew&&/^[0-9a-f-]{36}$/i.test(existing))redirect(panel+"?tab=contratos&status=pagamento-erro&editar="+encodeURIComponent(existing));redirect(panel+"?tab=matriculas&status=pagamento-erro");}
 revalidatePath(panel);
 redirect(panel+"?tab=contratos&status=ok&gerar="+encodeURIComponent(id!));
}
export async function saveCommercialTerms(form:FormData){await finishPayment(form,false);}
export async function createSession(form:FormData) {
  await perform(async ({db,userId})=>{
    const starts=date(form,"starts"), ends=date(form,"ends");
    if(ends<starts) throw new Error("invalid");
    const capacity=Number(field(form,"capacity",4));
    if(!Number.isInteger(capacity)||capacity<1||capacity>999) throw new Error("invalid");
    const municipality=field(form,"city",116).trim();
    const uf=field(form,"session_uf",2).toUpperCase();
    if(!municipality||!UFS.some(v=>v===uf)||/[\\/]/.test(municipality))throw new Error("invalid");
    const {error}=await db.from("mba_training_sessions").insert({title:field(form,"title",200),city:municipality+"/"+uf,starts_on:starts,ends_on:ends,capacity,total_hours:24,curriculum_version:3,aircraft_model:field(form,"aircraft",120,true)||null,created_by:userId});
    if(error) throw error;
  },"agenda");
}
export async function enrollStudent(form:FormData){await finishPayment(form,true);}
export async function recordAssessment(form:FormData) {
  await perform(async ({db,userId})=>{
    const {error}=await db.rpc("mba_training_assess",{p_enrollment:uuid(form,"enrollment"),p_attendance:percent(form,"attendance"),p_theory:percent(form,"theory"),p_practice:percent(form,"practice"),p_safety:form.get("safety")==="on",p_actor:userId});
    if(error) throw error;
  },"matriculas");
}
export async function recordComplementary(form:FormData) {
  await perform(async ({db,userId})=>{
    const hours=Number(field(form,"complementary_hours",6)),evidence=field(form,"complementary_evidence",1000,true);
    if(!Number.isFinite(hours)||hours<0||hours>20||(hours>0&&!evidence))throw new Error("invalid");
    const {error}=await db.rpc("mba_training_record_complementary",{p_enrollment:uuid(form,"enrollment"),p_hours:hours,p_evidence:evidence,p_actor:userId});
    if(error)throw error;
  },"matriculas");
}
export async function configureCanvaTemplate(form:FormData){
 const {db}=await requireTrainingAdmin();
 let status="matriz-arquivo";
 try{
  const file=form.get("template");
  if(!(file instanceof File)||file.size>4*1024*1024||file.size<100)throw Error("Arquivo inválido");
  const bytes=new Uint8Array(await file.arrayBuffer());
  await validateCanvaPdf(bytes);
  status="matriz-armazenamento";
  let bucket=await db.storage.getBucket(templateBucket);
  if(bucket.error){const created=await db.storage.createBucket(templateBucket,{public:false,fileSizeLimit:4*1024*1024,allowedMimeTypes:["application/pdf"]});if(created.error)throw created.error;bucket=await db.storage.getBucket(templateBucket);}
  if(bucket.error||!bucket.data||bucket.data.public)throw Error("Armazenamento indisponível");
  const {error}=await db.storage.from(templateBucket).upload(templatePath,bytes,{contentType:"application/pdf",upsert:true,cacheControl:"0"});if(error)throw error;
  if(!(await getCanvaTemplate(db)))throw Error("Falha na conferência da matriz salva");
  status="matriz-ok";
 }catch{/* Use explicit safe status, never disclose storage internals. */}
 revalidatePath(panel);
 redirect(panel+"?tab=certificados&status="+status);
}
export async function prepareCertificate(form:FormData){
 const {db}=await requireAcademic();
 let id="";
 try{id=uuid(form,"enrollment");const {error}=await db.rpc("mba_training_prepare_certificate",{p_enrollment:id});if(error)throw error;}catch{redirect(panel+"?tab=certificados&status=erro");}
 revalidatePath(panel);redirect(panel+"?tab=certificados&status=ok&preparado="+encodeURIComponent(id));
}
export async function issueCertificate(form:FormData) {
 const {db,userId}=await requireAcademic();
 let id="";
 try{
 if(form.get("confirm")!=="on")throw new Error("invalid");
 const enrollment=uuid(form,"enrollment");
 const {data,error}=await db.rpc("mba_training_issue",{p_enrollment:enrollment,p_public_name:field(form,"public_name",150),p_actor:userId});
 if(error||typeof data!=="string")throw Error("invalid");
 id=data;
 }catch{redirect(panel+"?tab=certificados&status=erro");}
 revalidatePath(panel);redirect(panel+"?tab=certificados&status=ok&emitido="+encodeURIComponent(id));
}
export async function reissueCertificate(form:FormData){
 const {db,userId}=await requireAcademic();
 let id="";
 try{
  if(form.get("confirm")!=="on")throw Error("Confirmação obrigatória");
  const {data,error}=await db.rpc("mba_training_reissue",{p_certificate:uuid(form,"certificate"),p_actor:userId});
  if(error||typeof data!=="string")throw Error("Reemissão indisponível");
  id=data;
 }catch{redirect(panel+"?tab=certificados&status=reemissao-erro");}
 revalidatePath(panel);
 redirect(panel+"?tab=certificados&status=reemissao-ok&emitido="+encodeURIComponent(id));
}
export async function revokeCertificate(form:FormData) {
  await perform(async ({db,userId})=>{
    if(form.get("confirm")!=="on") throw new Error("invalid");
    const {error}=await db.from("mba_training_certificates").update({status:"revoked",revoked_at:new Date().toISOString(),revoked_by:userId,revocation_reason:field(form,"reason",300)}).eq("id",uuid(form,"certificate")).eq("status","issued").select("id").single();
    if(error) throw error;
  },"certificados");
}

export async function saveContractProvider(form:FormData){
 await perform(async ({db,userId})=>{
  const cpf=normalizeCpf(field(form,"provider_cpf",18));
  if(!cpf)throw new Error("CPF inválido");
  const {error}=await db.from("mba_training_contract_settings").upsert({id:true,provider_cpf:cpf,provider_address:field(form,"provider_address",350),provider_contact:field(form,"provider_contact",200),updated_by:userId,updated_at:new Date().toISOString()});
  if(error)throw error;
 },"contratos");
}
export async function archiveSignedContract(form:FormData){
 await perform(async ({db})=>{
  if(form.get("confirm_signed")!=="on")throw new Error("invalid");
  const id=uuid(form,"enrollment"),file=form.get("signed_pdf");
  if(!(file instanceof File)||file.size<100||file.size>4*1024*1024||!file.name.toLowerCase().endsWith(".pdf"))throw new Error("invalid");
  const {data:e,error:lookup}=await db.from("mba_training_enrollments").select("id,payment_plan_version").eq("id",id).single();
  if(lookup||!e||e.payment_plan_version!==1)throw new Error("invalid");
  const bytes=new Uint8Array(await file.arrayBuffer());
  const doc=await PDFDocument.load(bytes,{updateMetadata:false});
  if(doc.getPageCount()<1||doc.getPageCount()>100)throw new Error("invalid");
  let bucket=await db.storage.getBucket(signedBucket);
  if(bucket.error){
   const created=await db.storage.createBucket(signedBucket,{public:false,fileSizeLimit:4*1024*1024,allowedMimeTypes:["application/pdf"]});
   if(created.error)throw created.error;
   bucket=await db.storage.getBucket(signedBucket);
  }
  if(bucket.error||!bucket.data||bucket.data.public)throw new Error("invalid");
  const {error}=await db.storage.from(signedBucket).upload(signedPath(id),bytes,{contentType:"application/pdf",upsert:false,cacheControl:"0"});
  if(error)throw error;
 },"contratos");
}

export async function recordOperational(form:FormData){await perform(async ({db,userId})=>{const hours=Number(field(form,"operational_hours",6)),evidence=field(form,"operational_evidence",1000,true);if(!Number.isFinite(hours)||hours<0||hours>28||(hours>0&&!evidence))throw Error("Carga operacional inválida");const {error}=await db.rpc("mba_training_record_operational",{p_enrollment:uuid(form,"enrollment"),p_hours:hours,p_evidence:evidence,p_actor:userId});if(error)throw error;},"matriculas");}

export async function finalizeChecklist(form:FormData){
 const {db,userId}=await requireAcademic();
 let id="";
 try{
  const keys=["attendance","theory","technical","operational","safety","consent"];
  if(!keys.every(k=>form.get(k)==="on"))throw Error("Checklist incompleto");
  const {data,error}=await db.rpc("mba_training_finalize_checklist",{p_enrollment:uuid(form,"enrollment"),p_attendance:true,p_theory:true,p_technical:true,p_operational:true,p_safety:true,p_consent:true,p_actor:userId});
  if(error||typeof data!=="string")throw Error("Finalização indisponível");
  id=data;
 }catch{redirect(panel+"?tab=certificados&status=checklist-erro");}
 revalidatePath(panel);
 redirect(panel+"?tab=certificados&status=checklist-ok&emitido="+encodeURIComponent(id));
}
