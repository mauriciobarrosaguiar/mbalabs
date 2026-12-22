import "server-only";
import {createHash} from "node:crypto";
import {PDFDocument, StandardFonts, rgb, PDFName, PDFDict, PDFRawStream, PDFRef, PDFArray} from "pdf-lib";
import {inflateSync,deflateSync} from "node:zlib";
import type {SupabaseClient} from "@supabase/supabase-js";
import QRCode from "qrcode";
import type {CertificateData} from "./certificate-renderer";
import {getTrainingLogo} from "./training-logo";
import {curriculumTopics} from "../curriculum";
export const templateBucket="mba-training-templates";
const legacyTemplatePath="canva/mba-original-40h-v2.pdf";
export const templatePath="canva/mba-matriz-24h-v4.pdf";
const matrix24Hash="8d8023c26a9e2c36d189cac35a0d6f40b3f5a3cbdf2e0f4f3d3f74bf7c98136f";
const expectedHash="fce6f30c1e463a15ebde56478a886d5c61525f9ede8dd73d6a66291f0f457cca";
export async function validateCanvaPdf(bytes:Uint8Array){
 if(createHash("sha256").update(bytes).digest("hex")!==matrix24Hash)throw Error("Selecione o arquivo MBA_Matriz_Certificado_24h.pdf oficial.");
 const doc=await PDFDocument.load(bytes,{updateMetadata:false});
 if(doc.getPageCount()!==2||doc.getPages().some(p=>Math.abs(p.getWidth()-841.89)>0.1||Math.abs(p.getHeight()-595.28)>0.1||p.getRotation().angle!==0))throw Error("Matriz inválida");
 return doc;
}
export async function getCanvaTemplate(db:SupabaseClient,total=24){
 const bucket=await db.storage.getBucket(templateBucket);
 if(bucket.error||!bucket.data||bucket.data.public)return null;
 const {data,error}=await db.storage.from(templateBucket).download(total===40?legacyTemplatePath:templatePath);
 if(error||!data)return null;
 const bytes=new Uint8Array(await data.arrayBuffer());
 if(createHash("sha256").update(bytes).digest("hex")!==(total===40?expectedHash:matrix24Hash))return null;
 return bytes;
}
const fmt=(v:string|null)=>v?v.slice(0,10).split("-").reverse().join("/"):"—";
const pct=(v:number|null)=>v==null?"—":String(v).replace(".",",")+"%";
const num=(v:number|null)=>v==null?"—":String(v).padStart(6,"0");
const cpf=(v:string|null)=>v?v.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,"$1.$2.$3-$4"):"—";

async function renderMatrix24(template:Uint8Array,c:CertificateData,verificationUrl:string,pending:boolean){
 const source=await validateCanvaPdf(template);
 if(Number(c.theory_hours)!==8||Number(c.practice_hours)!==16)throw Error("Carga incompatível com a matriz de 24h");
 const doc=await PDFDocument.create(),pages=await doc.copyPages(source,[0,1]);pages.forEach(p=>doc.addPage(p));
 const regular=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
 const green=rgb(23/255,62/255,50/255);
 // Design coordinates normalized to the approved artwork, 900 x 637.
 function put(i:number,value:string,x:number,y:number,w:number,size:number,strong=false,center=false){
  const p=pages[i],sx=p.getWidth()/900,sy=p.getHeight()/637,f=strong?bold:regular;
  const v=value.replace(/[\u0000-\u001f\u007f]/g," ").trim();
  const used=Math.min(size,w*sx/Math.max(1,f.widthOfTextAtSize(v,1)));
  if(used<6)throw Error("Texto demasiado longo");
  p.drawText(v,{x:x*sx+(center?(w*sx-f.widthOfTextAtSize(v,used))/2:0),y:p.getHeight()-y*sy,size:used,font:f,color:green});
 }
 // The original Canva matrix contains the old logo in a flattened image.
 // Cover only that small area using the sampled cream background, then place
 // the unmodified official PNG proportionally. The rest of the matrix is preserved.
 const logo=await doc.embedPng(getTrainingLogo());
 for(const [i,cx,top,width,height] of [[0,276,20,190,92],[1,450,18,180,85]]){
  const p=pages[i],sx=p.getWidth()/900,sy=p.getHeight()/637;
  const x=(cx-width/2)*sx,y=p.getHeight()-(top+height)*sy,w=width*sx,h=height*sy;
  p.drawRectangle({x,y,width:w,height:h,color:rgb(252/255,236/255,211/255)});
  const scale=Math.min((w-12)/logo.width,(h-8)/logo.height);
  p.drawImage(logo,{x:x+(w-logo.width*scale)/2,y:y+(h-logo.height*scale)/2,width:logo.width*scale,height:logo.height*scale});
 }
 put(0,pending?"Registro preparado para:":"Certifico que",45,229,465,14,false,true);
 put(0,c.student_name.toLocaleUpperCase("pt-BR"),60,262,435,24,true,true);
 put(0,pending?"Conclusão a confirmar após o treinamento":"concluiu com aproveitamento o curso de",45,282,465,12.5,false,true);
 put(0,fmt(c.started_on)+" a "+fmt(c.completed_on),204,460,257,12);
 const city=c.city.trim();
 put(0,city.toLocaleLowerCase("pt-BR")==="palmas"?"Palmas/TO":city,204,480,257,12);
 put(0,c.aircraft_model||"Não informada",204,500,257,12);
 put(0,(c.certificate_number==null?c.verification_code:String(c.certificate_number).padStart(6,"0")),204,519,257,10.5);
 put(0,cpf(c.student_cpf),204,539,257,12);
 const qr=await doc.embedPng(await QRCode.toDataURL(verificationUrl,{width:600,margin:4,errorCorrectionLevel:"M"}));
 const p=pages[0],sx=p.getWidth()/900,sy=p.getHeight()/637;
 const qrSize=88*sx;
 p.drawImage(qr,{x:522.5*sx-qrSize/2,y:p.getHeight()-504*sy-qrSize/2,width:qrSize,height:qrSize});
 put(1,"Aluno: "+c.student_name,52,161,786,13,true);
 put(1,"CPF: "+cpf(c.student_cpf)+"  |  Nascimento: "+fmt(c.student_birth_date),52,181,786,11.5);
 put(1,"Curso: Piloto de Drone Agrícola  |  RA: "+num(c.student_ra)+"  |  RM: "+num(c.enrollment_rm),52,201,786,11.5);
 put(1,"Período: "+fmt(c.started_on)+" a "+fmt(c.completed_on)+"  |  Carga horária: 24h",52,221,786,11.5);
 const avg=c.theory_snapshot==null||c.practice_snapshot==null?null:Math.round((Number(c.theory_snapshot)+Number(c.practice_snapshot))/2*10)/10;
 put(1,pending?"Frequência: pendente | Avaliação: pendente | Resultado: pendente":"Frequência: "+pct(c.attendance_snapshot)+" | "+(avg==null?"Avaliação por checklist":"Média: "+pct(avg))+" | Resultado: Apto",48,558,804,12,true,true);
 put(1,"Registro: "+(c.certificate_number==null?c.verification_code:String(c.certificate_number).padStart(6,"0"))+(pending?" | Preparado para impressão":" | Emissão: "+fmt(c.issued_at)),48,594,804,10.5,false,true);
 doc.setTitle("MBA AGRO DRONES - Certificado");doc.setAuthor("MBA AGRO DRONES");
 return doc.save();
}

export async function renderCanvaCertificate(template:Uint8Array,c:CertificateData,verificationUrl:string,pending=false){
 if(Number(c.theory_hours)+Number(c.practice_hours)===24)return renderMatrix24(template,c,verificationUrl,pending);
 if(createHash("sha256").update(template).digest("hex")!==expectedHash)throw Error("Matriz anterior inválida");
 const source=await PDFDocument.load(template,{updateMetadata:false}),doc=await PDFDocument.create();
 if(![24,40].includes(Number(c.theory_hours)+Number(c.practice_hours)))throw Error("Carga incompatível");
 // The hash-pinned Canva template contains an offset MediaBox and four fixed labels.
 // Move only the label form placements, preserving the original Canva glyphs and art.
 const resources=source.getPage(0).node.Resources();
 if(!resources)throw Error("Recursos da matriz ausentes");
 const xobjects=resources.lookup(PDFName.of("XObject"),PDFDict);
 const ref=xobjects.get(PDFName.of("Fm1"));
 if(!(ref instanceof PDFRef))throw Error("Forma original ausente");
 const stream=source.context.lookup(ref);
 if(!(stream instanceof PDFRawStream))throw Error("Fluxo original da matriz inválido");
 if(stream.dict.get(PDFName.of("Filter"))?.toString()!=="/FlateDecode")throw Error("Formato inesperado da matriz");
 let commands=inflateSync(stream.getContents()).toString("latin1");
 for(const [before,after] of [[1666,1706],[1746,1781],[1837,1857],[1920,1931]]){
  const token="1 0 0 1 231 "+before+" cm";
  if(commands.split(token).length!==2)throw Error("Posição original não encontrada");
  commands=commands.replace(token,"1 0 0 1 231 "+after+" cm");
 }
 const compressed=deflateSync(Buffer.from(commands,"latin1"));
 const dict=stream.dict.clone(source.context);
 source.context.assign(ref,PDFRawStream.of(dict,compressed));
 // Move the original approval block upward by 10 pt, including both gold line placements.
 // The exact template hash guarantees these coordinates belong to the approved artwork.
 const contents=source.context.lookup(source.getPage(1).node.get(PDFName.of("Contents")));
 if(!(contents instanceof PDFArray))throw Error("Conteúdo do verso inválido");
 const adjustments=[
  ["218.75 1946.875 3071.875 25 re","218.75 1905.20833 3071.875 25 re"],
  ["1 0 0 1 218 1946 cm","1 0 0 1 218 1904.33333 cm"],
  ["3.125 0 0 3.125 218.75 1978.125 cm","3.125 0 0 3.125 218.75 1936.45833 cm"],
  ["3.125 0 0 3.125 218.75 2056.5626 cm","3.125 0 0 3.125 218.75 2014.89593 cm"],
  ["3.125 0 0 3.125 218.75 2135.3126 cm","3.125 0 0 3.125 218.75 2093.64593 cm"],
  ["52.5 130.82997 737.25 6 re","52.5 140.82997 737.25 6 re"]
 ];
 let backPatched=false;
 for(let i=0;i<contents.size();i++){
  const item=contents.get(i);
  if(!(item instanceof PDFRef))continue;
  const raw=source.context.lookup(item);
  if(!(raw instanceof PDFRawStream)||raw.dict.get(PDFName.of("Filter"))?.toString()!=="/FlateDecode")continue;
  let body=inflateSync(raw.getContents()).toString("latin1");
  if(!adjustments.every(([before])=>body.split(before).length===2))continue;
  for(const [before,after] of adjustments)body=body.replace(before,after);
  source.context.assign(item,PDFRawStream.of(raw.dict.clone(source.context),deflateSync(Buffer.from(body,"latin1"))));
  backPatched=true;break;
 }
 if(!backPatched)throw Error("Posições originais do verso não encontradas");
 const pages=await doc.copyPages(source,[0,1]);pages.forEach(p=>doc.addPage(p));
 const regular=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
 const green=rgb(45/255,71/255,57/255);
 function put(i:number,v:string,x:number,y:number,w:number,size:number,strong=false,center=false){
  const p=pages[i],f=strong?bold:regular;
  const txt=v.replace(/[\u0000-\u001f\u007f]/g," ").trim();
  const used=Math.min(size,w/Math.max(1,f.widthOfTextAtSize(txt,1)));
  if(used<5.5)throw Error("Texto demasiado longo");
  p.drawText(txt,{x:x+(center?(w-f.widthOfTextAtSize(txt,used))/2:0),y:p.getCropBox().y+p.getCropBox().height-y,size:used,font:f,color:green});
 }
 put(0,pending?"Registro preparado para:":"Certifico que",44,224,408,13.8,false,true);
 put(0,c.student_name.toLocaleUpperCase("pt-BR"),44,251,408,23.6,true,true);
 put(0,pending?"Conclusão a confirmar após o treinamento":"concluiu com aproveitamento o curso de",44,273,408,12.8,false,true);
 put(0,fmt(c.started_on)+" a "+fmt(c.completed_on),195,421.9,235,12);
 // Legacy training location in Palmas, Tocantins. New sessions store the selected UF.
 const city=c.city.trim();
 put(0,city.toLocaleLowerCase("pt-BR")==="palmas"?"Palmas/TO":city,195,439.9,235,12);
 put(0,c.aircraft_model||"Não informada",195,458.1,235,12);
 put(0,(c.certificate_number==null?c.verification_code:String(c.certificate_number).padStart(6,"0")),195,475.9,235,10.5);
 put(0,"CPF:",55.5,496,130,12.5);
 put(0,cpf(c.student_cpf),195,496,235,12);
 const qr=await doc.embedPng(await QRCode.toDataURL(verificationUrl,{width:600,margin:4,errorCorrectionLevel:"M"}));
 const crop=pages[0].getCropBox();
 pages[0].drawImage(qr,{x:444,y:crop.y+crop.height-537,width:84,height:84});
 const avg=c.theory_snapshot==null||c.practice_snapshot==null?null:Math.round((Number(c.theory_snapshot)+Number(c.practice_snapshot))/2*10)/10;
 put(1,"Aluno: "+c.student_name+" | RA: "+num(c.student_ra)+" | RM: "+num(c.enrollment_rm),57,533,728,10.6,true,true);
 put(1,"CPF: "+cpf(c.student_cpf)+" | Nascimento: "+fmt(c.student_birth_date)+(pending?" | Resultado: pendente":" | Frequência: "+pct(c.attendance_snapshot)+" | Teoria: "+pct(c.theory_snapshot)+" | Prática: "+pct(c.practice_snapshot)+" | Média: "+pct(avg)),57,547,728,10,false,true);
 put(1,"Registro: "+(c.certificate_number==null?c.verification_code:String(c.certificate_number).padStart(6,"0"))+(pending?" | Preparado para impressão":" | Emissão: "+fmt(c.issued_at)),57,561,728,9.8,false,true);

 const is24=Number(c.theory_hours)===8&&Number(c.practice_hours)===16;
 if(is24||(Number(c.theory_hours)===4&&Number(c.practice_hours)===36)){
  const cream=rgb(244/255,235/255,215/255);
  const box=(i:number,x:number,top:number,w:number,h:number,color=cream)=>{const p=pages[i],crop=p.getCropBox();p.drawRectangle({x,y:crop.y+crop.height-top-h,width:w,height:h,color});};
  if(is24){const p=pages[0],crop=p.getCropBox(),badge=rgb(25/255,60/255,43/255),ink=rgb(247/255,238/255,216/255);box(0,219,315,51,32,badge);const v="24",sz=31;p.drawText(v,{x:244.5-bold.widthOfTextAtSize(v,sz)/2,y:crop.y+crop.height-345,size:sz,font:bold,color:ink});}
  box(0,328,344,156,20);put(0,is24?"8h teoria • 16h prática":"4h teoria • 36h prática",329,358,154,12,true,true);
  box(1,42,126,756,449);
  put(1,"REGISTRO ACADÊMICO",52,146,737,20,true,true);
  put(1,"Aluno: "+c.student_name,56,169,728,13,true);
  put(1,"CPF: "+cpf(c.student_cpf)+"  |  Nascimento: "+fmt(c.student_birth_date),56,188,728,11);
  put(1,"Curso: Piloto de Drone Agrícola  |  RA: "+num(c.student_ra)+"  |  RM: "+num(c.enrollment_rm),56,206,728,11);
  put(1,"Período: "+fmt(c.started_on)+" a "+fmt(c.completed_on)+"  |  Carga horária: "+(is24?"24h":"40h"),56,224,728,11);
  box(1,52,235,737,23,green);const back=pages[1],bc=back.getCropBox();const heading="CONTEÚDO PROGRAMÁTICO",hs=13;
  back.drawText(heading,{x:52+(737-bold.widthOfTextAtSize(heading,hs))/2,y:bc.y+bc.height-251,size:hs,font:bold,color:cream});
  for(let i=0;i<curriculumTopics.length;i++){const col=i<13?0:1,row=i<13?i:i-13;const x=58+col*372,y=274+row*13.4;if(i===23){put(1,"• NR-31 — Segurança e saúde no trabalho na agricultura,",x,y,355,10.2);put(1,"pecuária, silvicultura, exploração florestal e aquicultura.",x+8,y+12,347,10.2);}else put(1,"• "+curriculumTopics[i],x,y,355,10.2);}
  box(1,52,445,737,25,green);const hours=is24?"8h TEÓRICA  •  8h PRÁTICA TÉCNICA  •  8h PRÁTICA OPERACIONAL / VOO  •  TOTAL 24h":"4h TEÓRICA  •  8h PRÁTICA TÉCNICA  •  28h PRÁTICA OPERACIONAL / VOO  •  TOTAL 40h";
  const hz=Math.min(11,715/bold.widthOfTextAtSize(hours,1));back.drawText(hours,{x:52+(737-bold.widthOfTextAtSize(hours,hz))/2,y:bc.y+bc.height-462,size:hz,font:bold,color:cream});
  put(1,"CRITÉRIOS DE APROVAÇÃO",52,487,737,12,true,true);
  put(1,"Frequência: 100% | Teoria: 70% ou mais | Prática: 80% ou mais | Segurança operacional obrigatória",52,504,737,10.8,true,true);
  put(1,pending?"Frequência: pendente | Média: pendente | Resultado: pendente":"Frequência: "+pct(c.attendance_snapshot)+" | Média: "+(avg==null?"Avaliação por checklist":pct(avg))+" | Resultado: Apto",52,524,737,11,true,true);
  put(1,"Registro: "+(c.certificate_number==null?c.verification_code:String(c.certificate_number).padStart(6,"0"))+(pending?" | Preparado para impressão":" | Emissão: "+fmt(c.issued_at)),52,546,737,9.8,false,true);
 }
 doc.setTitle("MBA AGRO DRONES - Certificado");doc.setAuthor("MBA AGRO DRONES");
 return doc.save();
}
