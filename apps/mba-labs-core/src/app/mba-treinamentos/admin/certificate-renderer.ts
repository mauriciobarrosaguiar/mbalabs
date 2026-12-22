import "server-only";
import {PDFDocument,StandardFonts,rgb,type PDFPage,type PDFFont} from "pdf-lib";
import QRCode from "qrcode";
import {mbaPhoto} from "./certificate-art";
import {getTrainingLogo} from "./training-logo";

export type CertificateData={
 student_name:string;student_cpf:string|null;student_birth_date:string|null;student_ra:number|null;enrollment_rm:number|null;
 attendance_snapshot:number|null;theory_snapshot:number|null;practice_snapshot:number|null;safety_snapshot:boolean|null;
 certificate_number?:number|null;verification_code:string;started_on:string;completed_on:string;city:string;aircraft_model:string|null;issued_at:string|null;
 theory_hours:number;practice_hours:number;instructor:string;course_title:string;
};
export function certificateUrl(code:string){
 const canonical=process.env.MBA_TRAINING_PUBLIC_URL?.trim()||"https://www.mbalabs.com.br";
 const url=new URL("/mba-treinamentos/validar",canonical);
 if(url.protocol!=="https:"||url.username||url.password||!["www.mbalabs.com.br","mbalabs.com.br","mbaagrodrones.com.br","www.mbaagrodrones.com.br"].includes(url.hostname))throw Error("Endereço público inválido");
 url.searchParams.set("codigo",code);return url.toString();
}
const fmt=(v:string|null)=>v?v.slice(0,10).split("-").reverse().join("/"):"—";
const pct=(v:number|null)=>v==null?"—":String(v).replace(".",",")+"%";
const num=(v:number|null)=>v==null?"—":String(v).padStart(6,"0");
const cpf=(v:string|null)=>v?v.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,"$1.$2.$3-$4"):"—";
const clean=(v:string)=>v.replace(/[\u0000-\u001f\u007f]/g," ").trim();
export async function renderFixedCertificate(c:CertificateData,pending=false){
 const doc=await PDFDocument.create();
 doc.setTitle("MBA AGRO DRONES — Certificado de conclusão");
 doc.setAuthor("MBA AGRO DRONES");
 const f=await doc.embedFont(StandardFonts.Helvetica),b=await doc.embedFont(StandardFonts.HelveticaBold),serif=await doc.embedFont(StandardFonts.TimesRomanBold);
 const logo=await doc.embedPng(getTrainingLogo()),photo=await doc.embedJpg(mbaPhoto),qr=await doc.embedPng(await QRCode.toDataURL(certificateUrl(c.verification_code),{width:600,margin:4,errorCorrectionLevel:"M"}));
 const W=841.89,H=595.28,sx=W/1123,sy=H/794;
 const green=rgb(45/255,71/255,57/255),dark=rgb(22/255,52/255,40/255),cream=rgb(247/255,238/255,216/255),gold=rgb(176/255,138/255,60/255),light=rgb(1,.98,.92),white=rgb(1,1,1);
 const total=Number(c.theory_hours)+Number(c.practice_hours);
 function rect(p:PDFPage,x:number,t:number,w:number,h:number,color:ReturnType<typeof rgb>,borderColor?:ReturnType<typeof rgb>,borderWidth=0){p.drawRectangle({x:x*sx,y:H-(t+h)*sy,width:w*sx,height:h*sy,color,borderColor,borderWidth});}
 function text(p:PDFPage,value:string,x:number,t:number,w:number,size:number,font:PDFFont=f,color=green,align:"left"|"center"|"right"="left"){
  const v=clean(value);const max=w*sx,raw=size*sy,used=Math.min(raw,max*raw/Math.max(1,font.widthOfTextAtSize(v,raw)));
  if(used<5)throw Error("Texto longo demais");
  const len=font.widthOfTextAtSize(v,used);
  p.drawText(v,{x:x*sx+(align==="center"?(max-len)/2:align==="right"?max-len:0),y:H-t*sy-used,size:used,font,color});
 }
 function img(p:PDFPage,image:typeof logo,x:number,t:number,w:number,h:number){p.drawImage(image,{x:x*sx,y:H-(t+h)*sy,width:w*sx,height:h*sy});}
 function line(p:PDFPage,x:number,t:number,w:number,color=gold){p.drawLine({start:{x:x*sx,y:H-t*sy},end:{x:(x+w)*sx,y:H-t*sy},color,thickness:1});}
 const front=doc.addPage([W,H]);rect(front,0,0,1123,794,cream);
 rect(front,740,0,383,794,dark);img(front,photo,845,0,278,794);rect(front,740,0,7,794,gold);
 // Layout derived from the actual Canva element coordinates; photo is recovered reference art.
 rect(front,22,22,696,750,cream,gold,1);
 img(front,logo,250,19,204,204*logo.height/logo.width);
 text(front,"CERTIFICADO",46,139,650,70,serif,green,"center");
 text(front,"DE CONCLUSÃO DE CURSO LIVRE",55,218,634,21,b,gold,"center");
 line(front,120,253,500);
 text(front,pending?"Registro de conclusão a confirmar para":"Certifico que",65,275,610,19,b,green,"center");
 text(front,c.student_name,65,304,610,33,b,green,"center");
 text(front,"CPF: "+cpf(c.student_cpf),65,345,610,15,f,green,"center");
 text(front,pending?"Curso previsto — entrega após confirmação da conclusão":"concluiu com aproveitamento o curso de",65,371,610,17,f,green,"center");
 text(front,c.course_title,53,397,634,23,b,green,"center");
 rect(front,277,442,186,80,green,gold,1.4);
 text(front,String(total)+" HORAS",282,452,176,32,b,light,"center");
 text(front,c.theory_hours+"h teoria • "+c.practice_hours+"h prática",90,530,560,17,b,green,"center");
 text(front,"Período: "+fmt(c.started_on)+" a "+fmt(c.completed_on),56,565,488,15,b);
 text(front,"Município: "+c.city,56,590,488,15);
 text(front,"Aeronave: "+(c.aircraft_model||"Não informada"),56,614,488,15);
 text(front,"Registro: "+(c.certificate_number==null?c.verification_code:String(c.certificate_number).padStart(6,"0")),56,639,488,13,b);
 line(front,62,700,450,green);
 text(front,c.instructor,62,704,450,16,b,green,"center");
 text(front,"Instrutor de Drones Agrícolas",62,727,450,12,f,green,"center");
 rect(front,560,577,139,139,white);img(front,qr,560,577,139,139);
 text(front,"Validar registro",548,722,163,13,b,green,"center");
 text(front,"Curso livre. Não substitui CAAR ou requisitos da ANAC.",46,752,650,11,f,green,"center");
 const back=doc.addPage([W,H]);rect(back,0,0,1123,794,cream);rect(back,38,34,1047,726,cream,gold,1.5);img(back,logo,467,32,189,189*logo.height/logo.width);line(back,70,157,983);
 text(back,"CONTEÚDO PROGRAMÁTICO",70,169,983,37,serif,green,"center");
 text(back,c.course_title,70,213,983,22,f,green,"center");
 const modules=[
 ["01 | Teoria de campo"+(total===40?" e estudo dirigido":""),c.theory_hours+"h",total===40?"4h de teoria presencial e 20h de estudo dirigido: legislação, segurança, SARPAS, planejamento e aplicação.":"Legislação, segurança operacional, planejamento de voo, SARPAS e tecnologia de aplicação."],
 ["02 | Prática técnica","8h","Inspeção, equipamentos, baterias, configuração, mapeamento, calibração e manutenção preventiva."],
 ["03 | Prática operacional","8h","Pilotagem supervisionada, missões, aplicação simulada com água, segurança e avaliação prática."]];
 modules.forEach(([title,hours,detail],i)=>{const t=245+i*99;rect(back,70,t,983,39,green);text(back,title,85,t+7,835,23,b,light);text(back,hours,945,t+7,90,23,b,light,"right");text(back,detail,85,t+46,950,18);});
 rect(back,70,548,983,53,green);text(back,"CARGA HORÁRIA TOTAL • "+total+" HORAS",85,559,950,26,b,light,"center");
 line(back,70,623,983);
 text(back,"CRITÉRIOS DE APROVAÇÃO",70,635,983,20,b,gold,"center");
 text(back,"Frequência: 100% | Teoria: 70% ou mais | Prática: 80% ou mais | Segurança obrigatória",70,660,983,18,b,green,"center");
 text(back,"Aluno: "+c.student_name+" | RA: "+num(c.student_ra)+" | RM: "+num(c.enrollment_rm),70,687,983,15,b,green,"center");
 const avg=c.theory_snapshot==null||c.practice_snapshot==null?null:Math.round((Number(c.theory_snapshot)+Number(c.practice_snapshot))/2*10)/10;
 text(back,"CPF: "+cpf(c.student_cpf)+" | Nascimento: "+fmt(c.student_birth_date),70,707,983,13,f,green,"center");
 text(back,pending?"Resultado acadêmico e conclusão: consultar QR Code após confirmação pelo instrutor.":"Frequência: "+pct(c.attendance_snapshot)+" | Teoria: "+pct(c.theory_snapshot)+" | Prática: "+pct(c.practice_snapshot)+" | Média: "+pct(avg),70,725,983,13,b,green,"center");
 text(back,"Registro: "+(c.certificate_number==null?c.verification_code:String(c.certificate_number).padStart(6,"0"))+(pending?" | Preparado para impressão":" | Emissão: "+fmt(c.issued_at)),70,742,983,12,f,green,"center");
 return doc.save();
}
