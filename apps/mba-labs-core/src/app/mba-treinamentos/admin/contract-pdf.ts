import {PDFDocument,StandardFonts,rgb,type PDFFont} from "pdf-lib";
import {contractNumber,contractSignatureLabels,type ContractRecord,type Provider} from "./contract-model";
import {money,monthlyDate,paymentLabel,splitBalance} from "./payment-plan";
export async function renderContract(c:ContractRecord,t:{logo_base64:string;logo_type:string;provider:Provider},_draft:boolean){
 const pdf=await PDFDocument.create(),logo=t.logo_type==="image/png"?await pdf.embedPng(t.logo_base64):await pdf.embedJpg(t.logo_base64);
 pdf.setTitle(c.title);pdf.setAuthor(t.provider.name);
 const font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 const [w,h]=[595.28,841.89],m=45,cw=w-2*m,green=rgb(.08,.25,.18),ink=rgb(.13,.17,.15),muted=rgb(.35,.40,.37),line=rgb(.75,.82,.77);
 let page=pdf.addPage([w,h]),y=0;
 // Helvetica handles the Brazilian Portuguese alphabet; replace unsupported symbols deliberately.
 function clean(s:string,f:PDFFont){return Array.from(s.replace(/\r/g,"").replace(/\t/g," ")).map(ch=>{try{f.encodeText(ch);return ch}catch{return "?"}}).join("")}
 function wrap(s:string,f:PDFFont,size:number,width:number){const lines:string[]=[];for(const paragraph of s.split("\n")){let current="";for(const word of clean(paragraph,f).split(/\s+/)){if(!word)continue;const next=current?current+" "+word:word;if(f.widthOfTextAtSize(next,size)<=width){current=next;continue}if(current){lines.push(current);current=""}for(const ch of word){if(f.widthOfTextAtSize(current+ch,size)>width){lines.push(current);current=ch}else current+=ch}}lines.push(current)}return lines}
 function header(){
  const scale=Math.min(154/logo.width,55/logo.height);page.drawImage(logo,{x:m,y:h-26-logo.height*scale,width:logo.width*scale,height:logo.height*scale});
  const texts=[contractNumber(c.number)+"  |  Revisão "+c.revision,"Modelo v"+c.template_version,c.parent_id?"ADITIVO":"CONTRATO"];
  texts.forEach((s,i)=>page.drawText(s,{x:w-m-font.widthOfTextAtSize(s,9),y:h-38-i*13,font:i===2?bold:font,size:9,color:green}));
  page.drawLine({start:{x:m,y:h-91},end:{x:w-m,y:h-91},color:line,thickness:1});y=h-112;
 }
 header();
 const ensure=(n:number)=>{if(y-n<65){page=pdf.addPage([w,h]);header()}};
 function block(s:string,heading=false,title=false){const f=heading||title?bold:font,size=title?16:heading?11.5:10.5,leading=title?20:15;const lines=wrap(s,f,size,cw);if(heading)ensure(lines.length*leading+30);for(const str of lines){ensure(leading);if(str)page.drawText(str,{x:m,y,font:f,size,color:heading||title?green:ink});y-=leading}y-=heading?5:8}
 block(c.title,false,true);
 block("QUADRO FINANCEIRO — condições da matrícula",true);
 const f=c.finance,total=f.agreed_price_cents??0,entry=f.entry_cents??0,knownTotal=f.agreed_price_cents!=null,blank="________________";
 const rows=[...(f.original_price_cents==null?[]:[["Valor original",money(f.original_price_cents)],["Desconto concedido",money(f.original_price_cents-total)]]),["Valor contratado",knownTotal?money(total):blank],["Pré-matrícula prevista (incluída no total)",money(entry)],["Saldo previsto após entrada",knownTotal?money(total-entry):blank],["Recebimentos efetivamente registrados",money(f.received)],["Entrada efetivamente recebida",money(f.deposit_received)],["Saldo a pagar na geração",knownTotal?money(Math.max(0,total-f.received)):blank],["Forma de pagamento da entrada",entry?paymentLabel(f.entry_method)+(f.entry_due_on?" — "+f.entry_due_on.split("-").reverse().join("/"):""):"Sem entrada"],["Forma do saldo",f.payment_method?paymentLabel(f.payment_method):blank]];
 for(const [name,value] of rows){const valueLines=wrap(value,font,10,230),rh=Math.max(26,valueLines.length*13+10);ensure(rh+2);page.drawRectangle({x:m,y:y-rh+8,width:cw,height:rh,color:rgb(.96,.98,.96),borderColor:line,borderWidth:.4});page.drawText(name,{x:m+7,y:y-8,font:bold,size:9.5,color:green});valueLines.forEach((s,i)=>page.drawText(s,{x:m+cw-240,y:y-8-i*13,font,size:10,color:ink}));y-=rh}
 y-=12;
 if(f.seat==="legado"&&f.received===0&&total>0)block("Matrícula anterior ao controle de recebimentos: conferir pagamentos anteriores; o quadro não constitui confirmação de inadimplência.");
 const parts=splitBalance(total-entry,f.payment_installments??1);
 if(knownTotal&&f.payment_due_on&&parts.length){const due=f.payment_due_on;if(f.payment_method==="cartao_credito")block("Compra no cartão prevista em "+due.split("-").reverse().join("/")+"; "+parts.length+" parcela(s); vencimentos definidos pelo emissor.");else block("Cronograma previsto do saldo (antes dos pagamentos já registrados):\n"+parts.map((v,i)=>"Parcela "+(i+1)+"/"+parts.length+" — "+monthlyDate(due,i).split("-").reverse().join("/")+" — "+money(v)).join("\n"))}
 if(f.payment_terms)block("Condições financeiras registradas: "+f.payment_terms);
 for(const paragraph of c.body.split("\n")){const v=paragraph.trim();if(!v){y-=6;continue}block(v,/^\d{1,2}\.\s/.test(v))}
 ensure(124);
 block("Local e data: __________________________________________");
 y-=20;const signatureLabels=contractSignatureLabels(c.body);for(const [i,label] of signatureLabels.entries()){const xx=m+(cw/signatureLabels.length)*i,sw=cw/signatureLabels.length-12;page.drawLine({start:{x:xx,y},end:{x:xx+sw,y},color:muted,thickness:.7});page.drawText(label,{x:xx,y:y-14,font,size:9,color:muted})}
 pdf.getPages().forEach((p,i)=>{p.drawLine({start:{x:m,y:44},end:{x:w-m,y:44},color:line,thickness:.7});p.drawText(contractNumber(c.number)+"  |  Modelo v"+c.template_version+"  |  Rev. "+c.revision,{x:m,y:30,font,size:9,color:muted});p.drawText((i+1)+" / "+pdf.getPageCount(),{x:w-m-35,y:30,font,size:9,color:muted})});
 return Buffer.from(await pdf.save());
}
export async function importSigned(files:File[]){
 if(!files.length||files.length>20||files.reduce((s,f)=>s+f.size,0)>4*1024*1024)throw Error("Envie até 4 MB de documentos.");
 // Preserve a single signed PDF byte-for-byte, retaining external digital signatures.
 if(files.length===1&&files[0].type==="application/pdf"){const bytes=Buffer.from(await files[0].arrayBuffer());const p=await PDFDocument.load(bytes,{updateMetadata:false});if(!p.getPageCount()||p.getPageCount()>100)throw Error("PDF inválido");return bytes;}
 if(files.some(f=>!["image/jpeg","image/png"].includes(f.type)))throw Error("Envie o PDF assinado sozinho, ou várias fotos JPG/PNG.");
 const pdf=await PDFDocument.create();
 for(const file of files){const bytes=await file.arrayBuffer(),img=file.type==="image/png"?await pdf.embedPng(bytes):await pdf.embedJpg(bytes);const p=pdf.addPage([595.28,841.89]),scale=Math.min(555/img.width,802/img.height);p.drawImage(img,{x:(595.28-img.width*scale)/2,y:(841.89-img.height*scale)/2,width:img.width*scale,height:img.height*scale})}
 return Buffer.from(await pdf.save());
}
