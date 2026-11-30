import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { financialGroups, financialTotals, formatFinanceDate, type FinanceEntry } from "./agrovoo-finance";

type Options = {start:string;end:string;basis:"caixa"|"competencia"|"previsao";group:"category"|"cost_center"|"os_id"|"counterparty";demo:boolean};
const money=(cents:number)=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(cents/100);
// Standard PDF fonts cannot encode every user-supplied Unicode character.

export async function financePdf(entries:FinanceEntry[],options:Options){
 const pdf=await PDFDocument.create();
 pdf.setTitle("AgroVoo - Relatorio financeiro");pdf.setAuthor("AgroVoo");
 const font=await pdf.embedFont(StandardFonts.Helvetica);
 const bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 let page=pdf.addPage([595.28,841.89]),y=795;
 function newPage(){page=pdf.addPage([595.28,841.89]);y=795;}
 function line(text:string,heading=false){
  const size=heading?12:10,face=heading?bold:font;
  const safe=Array.from(text.normalize("NFC"),char=>{try{face.encodeText(char);return char;}catch{return "?";}}).join("");
  // Wrap by measured width, including identifiers without spaces.
  let part="";
  for(const char of safe){
   if(face.widthOfTextAtSize(part+char,size)>505){draw(part);part="";}
   part+=char;
  }
  draw(part);
  function draw(value:string){if(y<55)newPage();page.drawText(value,{x:45,y,size,font:face,color:rgb(.07,.24,.22)});y-=16;}
 }
 line((options.demo?"SIMULACAO - ":"")+"AgroVoo | Relatorio financeiro",true);
 line("Periodo: "+formatFinanceDate(options.start)+" a "+formatFinanceDate(options.end));
 line("Regime: "+({caixa:"Caixa realizado",competencia:"Competencia",previsao:"Previsao de vencimentos"}[options.basis]));
 line("Controle gerencial. Nao representa saldo bancario nem DRE contabil.");
 const totals=financialTotals(entries);
 line("Receitas: "+money(totals.revenue)+" | Despesas: "+money(totals.expense)+" | Resultado: "+money(totals.net),true);
 line("Resumo por "+({category:"categoria",cost_center:"centro de custo",os_id:"ordem de servico",counterparty:"cliente / fornecedor"}[options.group]),true);
 for(const group of financialGroups(entries,options.group))line(group.label+" | Receitas "+money(group.revenue)+" | Despesas "+money(group.expense)+" | Resultado "+money(group.net));
 line("Lancamentos ("+entries.length+")",true);
 if(!entries.length)line("Nenhum lancamento neste periodo.");
 for(const entry of entries){
  line(entry.description,true);
  line(entry.kind+" | "+money(entry.amount_cents)+" | "+entry.status+" | Categoria: "+entry.category);
  line("Competencia: "+formatFinanceDate(entry.competence_date||entry.due_date)+" | Vencimento: "+formatFinanceDate(entry.due_date)+" | Liquidacao: "+(entry.settled_date?formatFinanceDate(entry.settled_date):"-"));
  line("OS: "+(entry.os_label||entry.os_id||"Sem OS vinculada")+" | Centro: "+(entry.cost_center||"-")+" | Cliente / fornecedor: "+(entry.counterparty||"-"));
 }
 pdf.getPages().forEach((p,i)=>p.drawText(`${i+1} / ${pdf.getPageCount()}`,{x:500,y:30,size:9,font}));
 return pdf.save();
}
