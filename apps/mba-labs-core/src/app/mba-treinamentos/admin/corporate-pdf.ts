import {PDFDocument,StandardFonts,rgb,type PDFFont,type PDFPage} from "pdf-lib";
import {money} from "./payment-plan";
import {corporateSavings} from "./corporate-savings";
import {logisticsLabels,type LogisticsDetails} from "./corporate-logistics";
const brandLogo="data:image/png;base64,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";
type Quote={reference:string;issuedAt:string;referencePrice:number;company:string;document:string;contact:string;email:string;phone:string;address:string;city:string;validity:number;plan:string;count:number;base:number;caarTotal:number;travel:number;hotel:number;food:number;logisticsDetails?:LogisticsDetails;net:number;participants:number;entry:number;cardOffers:{n:number;amount:number}[];observations:string};
const safe=(s:string)=>s.normalize("NFC").replace(/[\u0000-\u001f\u007f]/g," ").replace(/[^\u0020-\u007e\u00a0-\u00ff–—‘’“”•€]/gu,"?").trim();
export async function generateCorporatePdf(q:Quote){
 if(!q.company.trim())throw Error("Informe o nome da empresa.");
 const pdf=await PDFDocument.create();pdf.setTitle("Proposta comercial - MBA AGRO DRONES");pdf.setAuthor("MBA AGRO DRONES");pdf.setSubject("Treinamento corporativo de pilotagem agrícola");
 const normal=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 const green=rgb(.09,.24,.19),gold=rgb(.69,.54,.24),ink=rgb(.15,.18,.16),muted=rgb(.35,.41,.37),light=rgb(.93,.96,.93),white=rgb(1,1,1);
 const W=595.28,H=841.89,M=42,C=W-M*2;
 const img=new Image();img.src=brandLogo;await img.decode();
 const canvas=document.createElement("canvas");canvas.width=195;canvas.height=117;const ctx=canvas.getContext("2d");if(!ctx)throw Error("Logo indisponível");ctx.drawImage(img,0,0,195,117,0,0,195,117);
 const logo=await pdf.embedPng(canvas.toDataURL("image/png"));
 const stamp=new Date(q.issuedAt);const issued=stamp.toLocaleDateString("pt-BR",{timeZone:"America/Araguaina"});const until=new Date(stamp.getTime()+q.validity*86400000).toLocaleDateString("pt-BR",{timeZone:"America/Araguaina"});
 const ref=q.reference;
 let p!:PDFPage,y=0;
 const draw=(t:string,x:number,at:number,size=10,font:PDFFont=normal,color=ink)=>p.drawText(safe(t),{x,y:at,size,font,color});
 const right=(t:string,at:number,size=10,font:PDFFont=normal,color=ink)=>draw(t,W-M-font.widthOfTextAtSize(safe(t),size),at,size,font,color);
 const newPage=()=>{p=pdf.addPage([W,H]);p.drawRectangle({x:0,y:H-7,width:W,height:7,color:green});p.drawImage(logo,{x:M,y:H-91,width:90,height:54});draw("MBA AGRO DRONES",M+106,H-57,17,bold,green);draw("Formação de pilotos | IN COMPANY",M+106,H-74,10,normal,muted);draw("PROPOSTA COMERCIAL",M,H-117,21,bold,green);right(ref,H-115,9,normal,muted);p.drawLine({start:{x:M,y:H-130},end:{x:W-M,y:H-130},thickness:1.4,color:gold});y=H-150;};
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
 const labels=logisticsLabels(q.logisticsDetails);
 const rows:[string,number][]=[["Treinamento corporativo (até "+q.plan+" pessoas)",q.base],["CAAR ("+q.count+" pessoas)",q.caarTotal],[labels.travel,q.travel],[labels.hotel,q.hotel],[labels.food,q.food],["Subtotal de logística",q.travel+q.hotel+q.food]];

 for(let i=0;i<rows.length;i++){const amount=money(rows[i][1]);const lines=wrap(rows[i][0],normal,10,C-24-bold.widthOfTextAtSize(safe(amount),10));const h=Math.max(19,lines.length*13+6);ensure(h);if(i%2===0)p.drawRectangle({x:M,y:y-h+13,width:C,height:h-1,color:light});lines.forEach((line,j)=>draw(line,M+7,y-j*13,10,normal));right(amount,y,10,bold,green);y-=h;}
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
