import { PAYMENTS, parsePrice } from "./student-fields";
export type PaymentData={original_price_cents?:number|null;agreed_price_cents:number|null;entry_cents:number;entry_method:string|null;entry_due_on:string|null;payment_method:string|null;payment_installments:number|null;payment_due_on:string|null;payment_terms:string|null;payment_plan_version:number};
export const money=(cents:number)=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(cents/100);
export const priceInput=(cents:number|null|undefined)=>cents==null?"":(cents/100).toFixed(2).replace(".",",");
export const paymentLabel=(method:string|null)=>PAYMENTS.find(([v])=>v===method)?.[1]??"Não informado";
export function splitBalance(balance:number,n:number){
 if(!Number.isSafeInteger(balance)||!Number.isInteger(n)||n<1||n>60||balance<n)return [];
 const base=Math.floor(balance/n);return Array.from({length:n},(_,i)=>i===n-1?balance-base*(n-1):base);
}
export function monthlyDate(start:string,offset:number){
 const [year,month,day]=start.split("-").map(Number);
 const target=new Date(Date.UTC(year,month-1+offset,1));
 const last=new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate();
 target.setUTCDate(Math.min(day,last));return target.toISOString().slice(0,10);
}
export function planDescription(p:PaymentData){
 const total=p.agreed_price_cents??0,entry=p.entry_cents??0,n=p.payment_installments??1;
 if(p.payment_method==="cortesia")return "Cortesia — sem cobrança.";
 const a=splitBalance(total-entry,n);if(!a.length)return "Condições de pagamento incompletas.";
 const first=a[0],last=a[a.length-1];
 const parts=n===1?money(first):last===first?n+"x de "+money(first):(n-1)+"x de "+money(first)+" + última de "+money(last);
 return (entry? "Entrada de "+money(entry)+" via "+paymentLabel(p.entry_method)+" + ":"")+parts+" via "+paymentLabel(p.payment_method);
}
export function validDate(v:string){return /^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;}
export function parsePayment(form:FormData){
 const get=(key:string)=>String(form.get(key)??"").trim();
 const price=parsePrice(get("price")),entryRaw=get("payment_mode")==="entrada"?parsePrice(get("entry")):0;
 const mode=get("payment_mode"),method=mode==="cortesia"?"cortesia":get("payment_method");
 const installments=mode==="avista"||mode==="cortesia"?1:Number(get("installments"));
 const entry=entryRaw??-1,entryMethod=entry>0?get("entry_method"):null,entryDue=entry>0?get("entry_due_on"):null,due=mode==="cortesia"?null:get("payment_due_on");
 const terms=get("payment_terms");
 if(!["avista","parcelado","entrada","cortesia"].includes(mode)||price===null||entry<0||entry>price||!PAYMENTS.some(([v])=>v===method)||!Number.isInteger(installments)||installments<1||installments>60||terms.length>500)throw new Error("Pagamento inválido");
 if(mode==="entrada"&&(entry===0||entry>=price||!entryMethod||entryMethod==="cortesia"||!PAYMENTS.some(([v])=>v===entryMethod)||!entryDue||!validDate(entryDue)))throw new Error("Entrada inválida");
 if(mode==="parcelado"&&installments<2)throw new Error("Parcelamento inválido");
 if(mode==="cortesia"?(price!==0):(price===0||method==="cortesia"||!due||!validDate(due)||price-entry<installments))throw new Error("Pagamento inválido");
 if(method==="cartao_debito"&&installments!==1)throw new Error("Débito não parcelável");
 if(entryDue&&due&&due<entryDue)throw new Error("Data inválida");
 return {p_price:price,p_entry:entry,p_entry_method:entryMethod,p_entry_due:entryDue,p_method:method,p_installments:installments,p_due:due,p_terms:terms};
}

export function parseOriginal(form:FormData,price:number){const raw=String(form.get("original_price")??"").trim();if(!raw)return null;const original=parsePrice(raw);if(original===null||original<price)throw Error("Valor original não pode ser inferior ao negociado.");return original;}
