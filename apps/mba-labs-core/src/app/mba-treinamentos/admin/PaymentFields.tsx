"use client";
import {useState} from "react";
import {mask} from "./operations";
import {PAYMENTS,parsePrice} from "./student-fields";
import {money,priceInput,splitBalance, type PaymentData} from "./payment-plan";
import styles from "./admin.module.css";
export default function PaymentFields({initial,today,due}:{initial?:PaymentData;today:string;due?:string}){
 const [mode,setMode]=useState(initial?.payment_method==="cortesia"?"cortesia":(initial?.entry_cents??0)>0?"entrada":(initial?.payment_installments??1)>1?"parcelado":"avista");
 const [price,setPrice]=useState(priceInput(initial?.agreed_price_cents));
 const [original,setOriginal]=useState(priceInput(initial?.original_price_cents));
 const [entry,setEntry]=useState(priceInput(initial?.entry_cents||null));
 const [method,setMethod]=useState(initial?.payment_method&&initial.payment_method!=="cortesia"?initial.payment_method:"pix");
 const [n,setN]=useState(String(initial?.payment_installments??1));
 const total=mode==="cortesia"?0:parsePrice(price);
 const down=mode==="entrada"?parsePrice(entry):0;
 const count=mode==="avista"||mode==="cortesia"?1:Number(n);
 const balance=total!==null&&down!==null?total-down:null;
 const parts=balance===null?[]:splitBalance(balance,count);
 const valid=mode==="cortesia"||(total!==null&&total>0&&down!==null&&down>=0&&balance!==null&&balance>0&&parts.length>0&&(mode!=="entrada"||down>0)&&(mode!=="parcelado"||count>=2)&&(method!=="cartao_debito"||count===1));
 return <>
 <h3 className={styles.full}>Condições de pagamento</h3>
 <label className={styles.full}>Como o aluno vai pagar?<select name="payment_mode" value={mode} onChange={e=>{const v=e.target.value;setMode(v);if(v==="parcelado"&&Number(n)<2)setN("2");if(v==="parcelado"&&method==="cartao_debito")setMethod("cartao_credito");}}><option value="avista">À vista</option><option value="parcelado">Parcelado sem entrada</option><option value="entrada">Entrada + saldo (à vista ou parcelado)</option><option value="cortesia">Cortesia</option></select></label>
 {mode==="cortesia"?<input type="hidden" name="price" value="0"/>:<label>Valor total do curso (R$)<input name="price" inputMode="numeric" onFocus={e=>e.currentTarget.select()} onClick={e=>e.currentTarget.select()} placeholder="0,00" required value={price} onChange={e=>setPrice(mask(e.target.value))}/></label>}
 <label>Valor original (R$, opcional)<input name="original_price" inputMode="numeric" onFocus={e=>e.currentTarget.select()} value={original} onChange={e=>setOriginal(mask(e.target.value))} placeholder="0,00"/></label>
 {mode==="entrada"&&<><label>Valor da entrada (R$)<input name="entry" inputMode="numeric" onFocus={e=>e.currentTarget.select()} onClick={e=>e.currentTarget.select()} required value={entry} onChange={e=>setEntry(mask(e.target.value))}/></label><label>Forma da entrada<select name="entry_method" defaultValue={initial?.entry_method??"pix"}>{PAYMENTS.filter(([v])=>v!=="cortesia").map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>Data da entrada<input name="entry_due_on" type="date" defaultValue={initial?.entry_due_on??today} required/></label></>}
 {mode!=="cortesia"&&<><label>{mode==="entrada"?"Forma de pagamento do saldo":"Forma de pagamento"}<select name="payment_method" value={method} onChange={e=>{setMethod(e.target.value);if(e.target.value==="cartao_debito")setN("1");}}>{PAYMENTS.filter(([v])=>v!=="cortesia"&&(mode!=="parcelado"||v!=="cartao_debito")).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>{mode!=="avista"&&<label>Quantidade de parcelas<input name="installments" type="number" min={mode==="parcelado"?2:1} max={method==="cartao_debito"?1:60} required value={n} onChange={e=>setN(e.target.value)}/></label>}<label>{method==="cartao_credito"?"Data da compra no cartão":count>1?"Primeiro vencimento":"Data prevista do pagamento"}<input name="payment_due_on" type="date" required defaultValue={initial?.payment_due_on??due??today}/></label></>}
 <label className={styles.full}>Observações (opcional)<textarea name="payment_terms" maxLength={500} defaultValue={initial?.payment_terms??""}/></label>
 <div className={styles.full} style={{padding:14,background:"#eae0c7",borderRadius:10,display:"grid",gap:6}}><strong>Resumo financeiro</strong>{parsePrice(original)!==null&&total!==null&&<span>Desconto: {parsePrice(original)!>=total?money(parsePrice(original)!-total):"Confira o valor original"}</span>}<span>Total: {total===null?"—":money(total)}</span>{mode==="entrada"&&<span>Entrada: {down===null?"—":money(down)}</span>}<span>Saldo: {balance===null||balance<0?"—":money(balance)}</span>{mode!=="cortesia"&&valid&&parts.length>0&&<strong>{parts.length}x de {money(parts[0])}{parts[0]!==parts[parts.length-1]?" (última: "+money(parts[parts.length-1])+")":""}</strong>}{!valid&&<small>Confira os valores e as parcelas antes de salvar.</small>}<small>Valores acordados; não registram recebimento nem efetuam cobrança no cartão.</small></div>
 </>;
}
