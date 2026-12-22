import {requireAcademic} from "../../../access";
import {renderFixedCertificate,certificateUrl} from "../../../certificate-renderer";
import {getCanvaTemplate,renderCanvaCertificate} from "../../../canva-template";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
const fail=(s:string,status:number)=>new Response(s,{status,headers});
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
 const {db}=await requireAcademic();const {id}=await params;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return fail("Matrícula inválida",400);
 const {data:e,error}=await db.from("mba_training_enrollments").select("id,rm,certificate_number,student_id,session_id,certificate_preview_code").eq("id",id).maybeSingle();
 if(error||!e||!e.certificate_preview_code)return fail("Certificado não preparado.",404);
 const [sr,tr,cr]=await Promise.all([db.from("mba_training_students").select("full_name,cpf,birth_date,ra").eq("id",e.student_id).single(),db.from("mba_training_sessions").select("title,city,starts_on,ends_on,aircraft_model,total_hours,curriculum_version").eq("id",e.session_id).single(),db.from("mba_training_certificates").select("id,status").eq("enrollment_id",id).maybeSingle()]);
 if(sr.error||tr.error||cr.error||!sr.data||!tr.data)return fail("Dados indisponíveis",503);
 if(cr.data?.status==="issued")return Response.redirect(new URL("/mba-treinamentos/admin/certificado/"+cr.data.id,_request.url));
 if(cr.data)return fail("Registro revogado.",409);
 const s=sr.data,t=tr.data;
 try{
 const certificate={student_name:s.full_name,student_cpf:s.cpf,student_birth_date:s.birth_date,student_ra:s.ra,certificate_number:e.certificate_number,enrollment_rm:e.rm,attendance_snapshot:null,theory_snapshot:null,practice_snapshot:null,safety_snapshot:null,verification_code:e.certificate_preview_code,started_on:t.starts_on,completed_on:t.ends_on,city:t.city,aircraft_model:t.aircraft_model,issued_at:null,theory_hours:t.curriculum_version===3?8:t.curriculum_version===2?4:t.total_hours-16,practice_hours:t.curriculum_version===2?36:16,instructor:"Maurício Barros de Aguiar",course_title:"Pilotagem e Operação de Drones Agrícolas"};
 const template=[24,40].includes(t.total_hours)?await getCanvaTemplate(db,t.total_hours):null;
 if([24,40].includes(t.total_hours)&&!template)return fail("Ative a matriz oficial de certificado no painel.",503);
 const bytes=template?await renderCanvaCertificate(template,certificate,certificateUrl(e.certificate_preview_code),true):await renderFixedCertificate(certificate,true);
 return new Response(Buffer.from(bytes),{headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=\"certificado-preparado-mba-"+id+".pdf\""}});
 }catch{return fail("Não foi possível preparar o certificado.",422);}
}
