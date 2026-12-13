"use client";
import {useState} from "react";
import {useFormStatus} from "react-dom";
import {CheckCircle2} from "lucide-react";
import {finalizeChecklist} from "./actions";
import styles from "./admin.module.css";
const steps=[
 ["attendance","Frequência integral — 24 horas cumpridas"],
 ["theory","Aula teórica — 8h e aproveitamento mínimo de 70%"],
 ["technical","Prática técnica — 8h concluídas"],
 ["operational","Prática operacional / voo — 8h concluídas e prática aprovada (mínimo 80%)"],
 ["safety","Segurança operacional aprovada"],
 ["consent","Aluno autorizou a divulgação do nome na validação do certificado"]
] as const;
function Save({ready}:{ready:boolean}){const {pending}=useFormStatus();return <button type="submit" disabled={!ready||pending}>{pending?"Finalizando...":"Salvar e finalizar certificado"}</button>}
export default function CompletionChecklist({enrollment,canFinish}:{enrollment:string;canFinish:boolean}){
 const [checked,setChecked]=useState<Record<string,boolean>>({});
 const count=steps.filter(([key])=>checked[key]).length;
 return <form action={finalizeChecklist} className={styles.completionChecklist}>
 <input type="hidden" name="enrollment" value={enrollment}/>
 <div className={styles.checklistHeading}><CheckCircle2 size={19}/><strong>Finalizar certificado</strong><span>{count}/{steps.length}</span></div>
 <p>Marque somente as etapas efetivamente concluídas e aprovadas. Não é necessário digitar horas ou observações.</p>
 {!canFinish&&<p role="status">A emissão será liberada após a data final da turma.</p>}
 {steps.map(([key,label])=><label key={key}><input type="checkbox" name={key} checked={Boolean(checked[key])} onChange={ev=>setChecked(prev=>({...prev,[key]:ev.target.checked}))} required disabled={!canFinish}/><span>{label}</span></label>)}
 <Save ready={canFinish&&count===steps.length}/>
 </form>
}
