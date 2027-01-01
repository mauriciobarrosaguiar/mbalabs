"use client";
import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {saveService} from "./kanban-actions";
import {PhoneInput,Amount} from "./OperationFields";
import {money} from "./payment-plan";
import {UFS,parsePrice} from "./student-fields";
import s from "./admin.module.css";
import {serviceNames,type ServiceLead} from "./service-model";
export default function ServiceForm({lead,quote=false,agents=[]}:{lead?:ServiceLead;quote?:boolean;agents?:{id:string;name:string}[]}){
 const [pending,start]=useTransition(),[result,setResult]=useState<{ok:boolean;message:string}|null>(null),[estimate,setEstimate]=useState<number|null>(null);const router=useRouter();
 return <form className={s.form} onChange={e=>{if(quote){const f=new FormData(e.currentTarget),a=Number(String(f.get("area")??"").replace(",",".")),r=parsePrice(String(f.get("rate")??"")),extras=parsePrice(String(f.get("fixed")??""))??0;setEstimate(a>0&&r!==null?Math.round(a*r)+extras:null)}}} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);start(async()=>{try{const r=await saveService(f);setResult(r);if(r.ok)router.refresh()}catch{setResult({ok:false,message:"Falha na comunicação."})}})}}>
 <input type="hidden" name="op" value={quote?"quote":lead?"edit":"create"}/><input type="hidden" name="id" value={lead?.id??""}/>
 {quote?<><label>Área (ha)<input name="area" type="number" required min=".01" max="1000000" step=".01" /></label><Amount name="rate" label="Preço por hectare"/><Amount name="fixed" label="Deslocamento e outros valores"/><label className={s.full}>Observações do orçamento<textarea name="notes" maxLength={2000}/></label><p className={s.full}><strong>Total estimado: {estimate===null?"—":money(estimate)}</strong></p></>:<>
 <label>Nome<input name="name" required minLength={2} maxLength={150} defaultValue={lead?.name}/></label><label>WhatsApp com DDD<PhoneInput value={lead?.phone}/></label><label>Cidade<input name="city" required minLength={2} maxLength={100} defaultValue={lead?.city}/></label><label>UF<select name="uf" defaultValue={lead?.uf??"TO"}>{UFS.map(v=><option key={v}>{v}</option>)}</select></label><label>Serviço<select name="service" defaultValue={lead?.service??"pulverizacao"}>{Object.entries(serviceNames).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>Fazenda / propriedade<input name="farm" defaultValue={lead?.farm??""} maxLength={200}/></label><label>E-mail<input name="email" type="email" maxLength={200} defaultValue={lead?.email??""}/></label><label>Origem<input name="source" required maxLength={120} defaultValue={lead?.source??"WhatsApp"}/></label>{agents.length>0&&<label>Responsável<select name="agent" defaultValue={lead?.agent??""}><option value="">Eu / atual</option>{agents.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}<label>Próximo retorno<input name="follow" type="datetime-local" defaultValue={lead?.follow_up?new Date(Date.parse(lead.follow_up)-10800000).toISOString().slice(0,16):""}/></label><label className={s.full}>Observações<textarea name="notes" maxLength={2000} defaultValue={lead?.notes??""}/></label></>}
 {result&&<p className={result.ok?s.success:s.error} role={result.ok?"status":"alert"}>{result.message}</p>}<button disabled={pending||result?.ok&&(!lead||quote)}>{pending?"Salvando…":quote?"Salvar orçamento":"Salvar lead"}</button>
 </form>
}
