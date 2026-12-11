import "server-only";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { SupabaseClient } from "@supabase/supabase-js";
import QRCode from "qrcode";

export const templateBucket="mba-training-templates";
export const templatePath="canva/certificado-40h.pdf";

export async function validateCanvaPdf(bytes:Uint8Array) {
  const doc=await PDFDocument.load(bytes,{updateMetadata:false});
  if(doc.getPageCount()!==2)throw new Error("A matriz deve ter exatamente duas páginas.");
  for(const page of doc.getPages()){
    const {width,height}=page.getSize();
    if(width<600||height<400||Math.abs(width/height-1123/794)>.035||page.getRotation().angle!==0)throw new Error("A matriz deve ser A4 horizontal, sem rotação.");
  }
  return doc;
}

export async function getCanvaTemplate(db:SupabaseClient){
  const bucket=await db.storage.getBucket(templateBucket);
  if(bucket.error||!bucket.data||bucket.data.public)return null;
  const {data,error}=await db.storage.from(templateBucket).download(templatePath);
  if(error||!data)return null;
  return new Uint8Array(await data.arrayBuffer());
}

type CertificateData={
 student_name:string;student_cpf:string|null;student_birth_date:string|null;student_ra:number|null;enrollment_rm:number|null;
 attendance_snapshot:number|null;theory_snapshot:number|null;practice_snapshot:number|null;safety_snapshot:boolean|null;
 verification_code:string;started_on:string;completed_on:string;city:string;aircraft_model:string|null;issued_at:string;
};
const fmt=(v:string)=>v.slice(0,10).split("-").reverse().join("/");
const pct=(v:number|null)=>v==null?"Não registrado":String(v).replace(".",",")+"%";
const num=(v:number|null)=>v==null?"Não registrado":String(v).padStart(6,"0");
const cpf=(v:string|null)=>v?v.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,"$1.$2.$3-$4"):"Não registrado";

export async function renderCanvaCertificate(template:Uint8Array,c:CertificateData,verificationUrl:string){
 const source=await validateCanvaPdf(template),output=await PDFDocument.create();
 const regular=await output.embedFont(StandardFonts.Helvetica),bold=await output.embedFont(StandardFonts.HelveticaBold);
 const green=rgb(45/255,71/255,57/255),cream=rgb(247/255,238/255,216/255),white=rgb(1,1,1);
 // Use the actual exported Canva pages as art; do not approximate the drone photograph or logo.
 const embedded=await output.embedPages(source.getPages());
 const pages=embedded.map(img=>{const p=output.addPage([841.89,595.28]);p.drawPage(img,{x:0,y:0,width:841.89,height:595.28});return p;});
 const sx=841.89/1123,sy=595.28/794;
 function put(i:number,v:string,x:number,top:number,max:number,size:number,strong=false,align:"left"|"center"="left"){
   const p=pages[i],f=strong?bold:regular;const rawSize=size*sy;const width=f.widthOfTextAtSize(v,rawSize);const used=Math.min(rawSize,max*sx/Math.max(1,width)*rawSize);
   if(used<5.5)throw new Error("Campo demasiado longo para o certificado.");
   const textWidth=f.widthOfTextAtSize(v,used);
   p.drawText(v,{x:x*sx+(align==="center"?(max*sx-textWidth)/2:0),y:595.28-top*sy-used,size:used,font:f,color:green});
 }
 // These fields occupy the blank positions documented for the approved Canva layout.
 put(0,c.student_name,74,301,501,30,true,"center");
 put(0,fmt(c.started_on)+" a "+fmt(c.completed_on),287,536,280,14);
 put(0,c.city,287,562,280,14);
 put(0,c.aircraft_model||"Não informada",287,590,280,14);
 put(0,c.verification_code,165,618,399,12);
 put(0,"CPF: "+cpf(c.student_cpf),74,646,480,14,true);
 const qr=await output.embedPng(await QRCode.toDataURL(verificationUrl,{width:450,margin:4,errorCorrectionLevel:"M"}));
 const qx=579*sx,qy=595.28-(584+135)*sy;
 pages[0].drawRectangle({x:qx,y:qy,width:135*sx,height:135*sy,color:white});
 pages[0].drawImage(qr,{x:qx,y:qy,width:135*sx,height:135*sy});
 // The academic footer is reserved in the blank Canva matrix.
 const average=c.theory_snapshot==null||c.practice_snapshot==null?null:Math.round((Number(c.theory_snapshot)+Number(c.practice_snapshot))/2*10)/10;
 put(1,"Aluno: "+c.student_name+" | RA: "+num(c.student_ra)+" | RM: "+num(c.enrollment_rm),70,705,983,14,true,"center");
 put(1,"CPF: "+cpf(c.student_cpf)+" | Nascimento: "+(c.student_birth_date?fmt(c.student_birth_date):"Não registrado")+" | Frequência: "+pct(c.attendance_snapshot)+" | Teoria: "+pct(c.theory_snapshot)+" | Prática: "+pct(c.practice_snapshot)+" | Média: "+pct(average),70,723,983,13,false,"center");
 put(1,"Registro: "+c.verification_code+" | Emissão: "+fmt(c.issued_at)+" | Segurança: "+(c.safety_snapshot?"Aprovada":"Não registrada"),70,740,983,12,false,"center");
 return output.save();
}
