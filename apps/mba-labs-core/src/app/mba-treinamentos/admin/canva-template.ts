import "server-only";
import {createHash} from "node:crypto";
import {PDFDocument, StandardFonts, rgb} from "pdf-lib";
import type {SupabaseClient} from "@supabase/supabase-js";
import QRCode from "qrcode";
import type {CertificateData} from "./certificate-renderer";
export const templateBucket="mba-training-templates";
export const templatePath="canva/mba-original-40h-v2.pdf";
const expectedHash="fce6f30c1e463a15ebde56478a886d5c61525f9ede8dd73d6a66291f0f457cca";
export async function validateCanvaPdf(bytes:Uint8Array){
 if(createHash("sha256").update(bytes).digest("hex")!==expectedHash)throw Error("Selecione a matriz oficial corrigida de 40h.");
 const doc=await PDFDocument.load(bytes,{updateMetadata:false});
 if(doc.getPageCount()!==2)throw Error("Matriz inválida");
 return doc;
}
export async function getCanvaTemplate(db:SupabaseClient){
 const bucket=await db.storage.getBucket(templateBucket);
 if(bucket.error||!bucket.data||bucket.data.public)return null;
 const {data,error}=await db.storage.from(templateBucket).download(templatePath);
 if(error||!data)return null;
 const bytes=new Uint8Array(await data.arrayBuffer());
 if(createHash("sha256").update(bytes).digest("hex")!==expectedHash)return null;
 return bytes;
}
const fmt=(v:string|null)=>v?v.slice(0,10).split("-").reverse().join("/"):"—";
const pct=(v:number|null)=>v==null?"—":String(v).replace(".",",")+"%";
const num=(v:number|null)=>v==null?"—":String(v).padStart(6,"0");
const cpf=(v:string|null)=>v?v.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,"$1.$2.$3-$4"):"—";
export async function renderCanvaCertificate(template:Uint8Array,c:CertificateData,verificationUrl:string,pending=false){
 const source=await validateCanvaPdf(template),doc=await PDFDocument.create();
 if(Number(c.theory_hours)+Number(c.practice_hours)!==40)throw Error("Carga incompatível");
 const pages=await doc.copyPages(source,[0,1]);pages.forEach(p=>doc.addPage(p));
 const regular=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
 const green=rgb(45/255,71/255,57/255);
 function put(i:number,v:string,x:number,y:number,w:number,size:number,strong=false,center=false){
  const p=pages[i],f=strong?bold:regular;
  const txt=v.replace(/[\u0000-\u001f\u007f]/g," ").trim();
  const used=Math.min(size,w/Math.max(1,f.widthOfTextAtSize(txt,1)));
  if(used<5.5)throw Error("Texto demasiado longo");
  p.drawText(txt,{x:x+(center?(w-f.widthOfTextAtSize(txt,used))/2:0),y:p.getHeight()-y,size:used,font:f,color:green});
 }
 put(0,pending?"Registro preparado para:":"Certifico que",55,218.84,385,13.8,false,true);
 put(0,c.student_name.toLocaleUpperCase("pt-BR"),55,248.1,385,23.6,true,true);
 put(0,pending?"Conclusão a confirmar após o treinamento":"concluiu com aproveitamento o curso de",55,269.4,385,13.8,false,true);
 put(0,fmt(c.started_on)+" a "+fmt(c.completed_on),112,412,309,11);
 put(0,c.city,151,431,270,12);
 put(0,c.aircraft_model||"Não informada",192,453,230,12);
 put(0,c.verification_code,116,473,307,11);
 put(0,"CPF: "+cpf(c.student_cpf),55,492,365,10.5);
 const qr=await doc.embedPng(await QRCode.toDataURL(verificationUrl,{width:600,margin:4,errorCorrectionLevel:"M"}));
 pages[0].drawImage(qr,{x:443,y:pages[0].getHeight()-539,width:86,height:90});
 const avg=c.theory_snapshot==null||c.practice_snapshot==null?null:Math.round((Number(c.theory_snapshot)+Number(c.practice_snapshot))/2*10)/10;
 put(1,"Aluno: "+c.student_name+" | RA: "+num(c.student_ra)+" | RM: "+num(c.enrollment_rm),57,538,728,11.2,true,true);
 put(1,"CPF: "+cpf(c.student_cpf)+" | Nascimento: "+fmt(c.student_birth_date)+(pending?" | Resultado: pendente":" | Frequência: "+pct(c.attendance_snapshot)+" | Teoria: "+pct(c.theory_snapshot)+" | Prática: "+pct(c.practice_snapshot)+" | Média: "+pct(avg)),57,550,728,10.5,false,true);
 put(1,"Registro: "+c.verification_code+(pending?" | Preparado para impressão":" | Emissão: "+fmt(c.issued_at)),57,562,728,10,false,true);
 doc.setTitle("MBA Treinamentos - Certificado");doc.setAuthor("MBA Treinamentos em Drones Agrícolas");
 return doc.save();
}
