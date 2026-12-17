import {trainingBrandDocumentLogoPath} from "../brand";
import {PDFDocument,StandardFonts,rgb,type PDFFont,type PDFPage} from "pdf-lib";
import {money} from "./payment-plan";
import {corporateSavings} from "./corporate-savings";
type Quote={reference:string;issuedAt:string;referencePrice:number;company:string;document:string;contact:string;email:string;phone:string;address:string;city:string;validity:number;plan:string;count:number;base:number;caarTotal:number;travel:number;hotel:number;food:number;net:number;participants:number;entry:number;cardOffers:{n:number;amount:number}[];observations:string};
const safe=(s:string)=>s.normalize("NFC").replace(/[\u0000-\u001f\u007f]/g," ").replace(/[^\u0020-\u007e\u00a0-\u00ff–—‘’“”•€]/gu,"?").trim();
export async function generateCorporatePdf(q:Quote){
 if(!q.company.trim())throw Error("Informe o nome da empresa.");
 const pdf=await PDFDocument.create();pdf.setTitle("Proposta comercial - MBA AGRO DRONES");pdf.setAuthor("MBA AGRO DRONES");pdf.setSubject("Treinamento corporativo de pilotagem agrícola");
 const normal=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 const green=rgb(.09,.24,.19),gold=rgb(.69,.54,.24),ink=rgb(.15,.18,.16),muted=rgb(.35,.41,.37),light=rgb(.93,.96,.93),white=rgb(1,1,1);
 const W=595.28,H=841.89,M=42,C=W-M*2;
 const response=await fetch(trainingBrandDocumentLogoPath);if(!response.ok)throw Error("Logo oficial indisponível.");
 const logo=await pdf.embedPng(await response.arrayBuffer());
 const stamp=new Date(q.issuedAt);const issued=stamp.toLocaleDateString("pt-BR",{timeZone:"America/Araguaina"});const until=new Date(stamp.getTime()+q.validity*86400000).toLocaleDateString("pt-BR",{timeZone:"America/Araguaina"});
 const ref=q.reference;
 let p!:PDFPage,y=0;
 const draw=(t:string,x:number,at:number,size=10,font:PDFFont=normal,color=ink)=>p.drawText(safe(t),{x,y:at,size,font,color});
 const right=(t:string,at:number,size=10,font:PDFFont=normal,color=ink)=>draw(t,W-M-font.widthOfTextAtSize(safe(t),size),at,size,font,color);
 const newPage=()=>{p=pdf.addPage([W,H]);p.drawRectangle({x:0,y:H-7,width:W,height:7,color:green});p.drawImage(logo,{x:M,y:H-91,width:90,height:90*logo.height/logo.width});draw("MBA AGRO DRONES",M+106,H-57,17,bold,green);draw("Formação de pilotos | IN COMPANY",M+106,H-74,10,normal,muted);draw("PROPOSTA COMERCIAL",M,H-117,21,bold,green);right(ref,H-115,9,normal,muted);p.drawLine({start:{x:M,y:H-130},end:{x:W-M,y:H-130},thickness:1.4,color:gold});y=H-150;};
 const ensure=(h:number)=>{if(y-h<64)newPage();};
 function wrap(s:string,font:PDFFont,size:number,width:number){const result:string[]=[];let line="";for(const word of safe(s).split(/\s+/)){const candidate=line?line+" "+word:word;if(font.widthOfTextAtSize(candidate,size)<=width){line=candidate;continue;}if(line)result.push(line);line="";for(const char of word){if(font.widthOfTextAtSize(line+char,size)>width){result.push(line);line="";}line+=char;}}if(line)result.push(line);return result;}
 const paragraph=(t:string,size=10,font:PDFFont=normal,color=ink)=>{for(const line of wrap(t,font,size,C)){ensure(14);draw(line,M,y,size,font,color);y-=13;}};
 const heading=(t:string)=>{ensure(35);y-=5;draw(t,M,y,12,bold,green);y-=17;};
 const field=(label:string,value:string)=>{if(value.trim())paragraph(label+": "+value);};
 newPage();
 paragraph("Emissão: "+issued+"   |   Validade: "+until+" ("+q.validity+" dias)",9,normal,muted);y-=6;
 heading("01  |  Dados da contratante");
 field("Empresa / fazenda",q.company);field("CNPJ / CPF",q.document);field("Responsável",q.contact);field("E-mail",q.email);field("Telefone / WhatsApp",q.phone);field("Endereço",q.address);field("Local do treinamento",q.city);
 heading("02  |  Escopo do treinamento");
 paragraph("Curso de Pilotagem e Operação de Drones Agrícolas — turma fechada para até "+q.plan+" participantes, com teoria, prática supervisionada e certificação individual.");paragraph("Participantes do treinamento: "+q.participants+" | CAAR: "+q.count+" participante(s).");
 heading("03  |  Investimento");
 const rows:[string,number][]=[["Treinamento corporativo (até "+q.plan+" pessoas)",q.base],["CAAR ("+q.count+" pessoas)",q.caarTotal],["Deslocamento",q.travel],["Hospedagem",q.hotel],["Alimentação",q.food]];

 for(let i=0;i<rows.length;i++){ensure(19);if(i%2===0)p.drawRectangle({x:M,y:y-6,width:C,height:18,color:light});draw(rows[i][0],M+7,y,10,normal);right(money(rows[i][1]),y,10,bold,green);y-=19;}
 ensure(49);p.drawRectangle({x:M,y:y-32,width:C,height:43,color:green});draw("INVESTIMENTO À VISTA / PIX",M+10,y-5,10,bold,white);draw(money(q.net),W-M-10-bold.widthOfTextAtSize(money(q.net),19),y-19,19,bold,white);y-=48;
 const savings=corporateSavings(q.net,q.participants,q.referencePrice);
 ensure(savings.hasSavings?89:61);
 const metrics=savings.hasSavings?[["INVESTIMENTO POR PESSOA",savings.perPerson],["ECONOMIA POR PESSOA",savings.savingsPerPerson],["ECONOMIA TOTAL",savings.savingsTotal]] as const:[["INVESTIMENTO POR PESSOA",savings.perPerson]] as const;
 const metricGap=8,metricWidth=(C-(metrics.length-1)*metricGap)/metrics.length;
 metrics.forEach(([label,value],i)=>{const x=M+i*(metricWidth+metricGap);p.drawRectangle({x,y:y-31,width:metricWidth,height:42,color:light});draw(label,x+7,y+1,8,bold,green);const valueText=money(value);const size=Math.min(14,(metricWidth-14)/Math.max(1,bold.widthOfTextAtSize(safe(valueText),14))*14);draw(valueText,x+7,y-18,size,bold,green);});y-=44;
 paragraph("Valores médios à vista para "+q.participants+" participante(s). Comparação com o curso avulso de "+money(q.referencePrice)+" por pessoa; orçamento inclui CAAR contratado e logística.",8,normal,muted);
 heading("04  |  Condições de pagamento");
 if(q.entry>0){paragraph("Entrada via Pix: "+money(q.entry),10,bold);paragraph("Saldo à vista / Pix: "+money(q.net-q.entry));}
 if(q.net>q.entry){
  ensure(60);
  paragraph("Cartão de crédito"+(q.entry>0?" — sobre o saldo após a entrada":"")+":",10,bold,green);
  const offers=q.cardOffers.filter(o=>[12,6,1].includes(o.n));
  const gap=8,cell=(C-2*gap)/3;
  offers.forEach((o,i)=>{const x=M+i*(cell+gap);p.drawRectangle({x,y:y-25,width:cell,height:34,color:light});const label=o.n+"x de "+money(o.amount);const size=Math.min(12,(cell-12)/Math.max(1,bold.widthOfTextAtSize(safe(label),12))*12);draw(label,x+(cell-bold.widthOfTextAtSize(safe(label),size))/2,y-12,size,bold,green);});y-=38;
 }else paragraph("Quitado pela entrada via Pix.",10,bold);
 paragraph("Pacote fixo, independentemente das vagas preenchidas. CAAR sujeito à confirmação. Valores de cartão sujeitos à taxa vigente. Datas e logística mediante confirmação.",9,normal,muted);
 if(q.observations.trim()){
  heading("05  |  Observações");
  for(const line of q.observations.trim().split(/\r?\n/)){if(line.trim())paragraph(line);else{ensure(8);y-=8;}}
 }
 heading((q.observations.trim()?"06":"05")+"  |  Atendimento e aceite");
 paragraph("MBA AGRO DRONES | mbaagrodrones.com.br | WhatsApp: (63) 98432-6004",9,bold,green);
 paragraph("Proposta comercial para análise; a contratação depende de aceite e confirmação das condições.",9,normal,muted);
 for(const [i,page] of pdf.getPages().entries()){page.drawLine({start:{x:M,y:49},end:{x:W-M,y:49},thickness:.6,color:gold});page.drawText("MBA AGRO DRONES  |  "+ref,{x:M,y:34,size:8,font:normal,color:muted});page.drawText((i+1)+"/"+pdf.getPageCount(),{x:W-M-20,y:34,size:8,font:normal,color:muted});}
 return await pdf.saveAsBase64();
}
export function downloadCorporatePdf(base64:string,reference:string){
 const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
 const blob=new Blob([bytes],{type:"application/pdf"});
 const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="Proposta-"+reference+".pdf";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
