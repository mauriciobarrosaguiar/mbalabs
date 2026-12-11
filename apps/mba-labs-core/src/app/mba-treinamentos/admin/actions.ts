"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireTrainingAdmin } from "./access";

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
  const context = await requireTrainingAdmin();
  let status="ok";
  try { await action(context); } catch { status="erro"; }
  revalidatePath(panel);
  redirect(panel+"?tab="+tab+"&status="+status);
}
export async function createStudent(form:FormData) {
  await perform(async ({db,userId})=>{
    const name=field(form,"name",150);
    const email=field(form,"email",200,true);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("invalid");
    const {error}=await db.from("mba_training_students").insert({full_name:name,email:email||null,phone:field(form,"phone",30,true)||null,created_by:userId});
    if(error) throw error;
  },"alunos");
}
export async function createSession(form:FormData) {
  await perform(async ({db,userId})=>{
    const starts=date(form,"starts"), ends=date(form,"ends");
    if(ends<starts) throw new Error("invalid");
    const capacity=Number(field(form,"capacity",4));
    if(!Number.isInteger(capacity)||capacity<1||capacity>999) throw new Error("invalid");
    const {error}=await db.from("mba_training_sessions").insert({title:field(form,"title",200),city:field(form,"city",120),starts_on:starts,ends_on:ends,capacity,aircraft_model:field(form,"aircraft",120,true)||null,created_by:userId});
    if(error) throw error;
  },"agenda");
}
export async function enrollStudent(form:FormData) {
  await perform(async ({db,userId})=>{
    const {error}=await db.rpc("mba_training_enroll",{p_student:uuid(form,"student"),p_session:uuid(form,"session"),p_actor:userId});
    if(error) throw error;
  },"matriculas");
}
export async function recordAssessment(form:FormData) {
  await perform(async ({db,userId})=>{
    const {error}=await db.rpc("mba_training_assess",{p_enrollment:uuid(form,"enrollment"),p_attendance:percent(form,"attendance"),p_theory:percent(form,"theory"),p_practice:percent(form,"practice"),p_safety:form.get("safety")==="on",p_actor:userId});
    if(error) throw error;
  },"matriculas");
}
export async function issueCertificate(form:FormData) {
  await perform(async ({db,userId})=>{
    if(form.get("confirm")!=="on") throw new Error("invalid");
    const {error}=await db.rpc("mba_training_issue",{p_enrollment:uuid(form,"enrollment"),p_public_name:field(form,"public_name",150),p_actor:userId});
    if(error) throw error;
  },"certificados");
}
export async function revokeCertificate(form:FormData) {
  await perform(async ({db,userId})=>{
    if(form.get("confirm")!=="on") throw new Error("invalid");
    const {error}=await db.from("mba_training_certificates").update({status:"revoked",revoked_at:new Date().toISOString(),revoked_by:userId,revocation_reason:field(form,"reason",300)}).eq("id",uuid(form,"certificate")).eq("status","issued").select("id").single();
    if(error) throw error;
  },"certificados");
}
