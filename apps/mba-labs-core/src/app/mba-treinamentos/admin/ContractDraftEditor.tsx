"use client";
import {useState,useEffect,useRef,useCallback} from "react";
import {useRouter} from "next/navigation";
import {saveDraft} from "./contract-actions";
import type {ContractRecord} from "./contract-model";
import s from "./admin.module.css";
export default function ContractDraftEditor({record}:{record:ContractRecord}){
 const router=useRouter();
 const [title,setTitle]=useState(record.title),[body,setBody]=useState(record.body),[status,setStatus]=useState("Rascunho salvo"),[revision,setRevision]=useState(record.revision);
 const [persisted,setPersisted]=useState({title:record.title,body:record.body});
 const saved=useRef({title:record.title,body:record.body,revision:record.revision});
 const failed=useRef<{title:string;body:string}|null>(null);
 const busy=useRef(false),[pending,setPending]=useState(false);
 const dirty=title!==persisted.title||body!==persisted.body;
 const save=useCallback(async()=>{
 if(busy.current||title===saved.current.title&&body===saved.current.body)return;
 failed.current=null;busy.current=true;setPending(true);setStatus("Salvando…");
 try{const result=await saveDraft({id:record.id,revision:record.title===saved.current.title&&record.body===saved.current.body?Math.max(saved.current.revision,record.revision):saved.current.revision,title,body});if(result.ok&&result.revision){saved.current={title,body,revision:result.revision};setRevision(result.revision);setPersisted({title,body});setStatus("Rascunho salvo");router.refresh()}else{failed.current={title,body};setStatus(result.message??"Erro ao salvar.");}}catch{failed.current={title,body};setStatus("Falha de conexão. Salve novamente.")}finally{busy.current=false;setPending(false)}
 },[record.id,record.revision,record.title,record.body,title,body,router]);
 useEffect(()=>{if(!dirty||pending||failed.current?.title===title&&failed.current?.body===body)return;const timer=setTimeout(()=>void save(),1500);return()=>clearTimeout(timer)},[dirty,pending,save,title,body]);
 useEffect(()=>{const listener=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue=""}};window.addEventListener("beforeunload",listener);return()=>window.removeEventListener("beforeunload",listener)},[dirty]);
 useEffect(()=>{const guard=(e:SubmitEvent)=>{if((dirty||pending)&&e.target instanceof HTMLFormElement&&e.target.querySelector("input[name=doc]")){e.preventDefault();setStatus("Salve as alterações do rascunho antes de continuar.")}};document.addEventListener("submit",guard,true);return()=>document.removeEventListener("submit",guard,true)},[dirty,pending]);
 return <section className={s.card}><div className={s.directoryHeading}><h2>Editar rascunho</h2><small role="status">{dirty&&!pending?status==="Rascunho salvo"?"Alterações ainda não salvas":status:status}</small></div><div className={s.form}>
 <label className={s.full}>Título<input maxLength={180} value={title} onChange={e=>setTitle(e.target.value)}/></label><label className={s.full}>Cláusulas e identificação das partes<textarea rows={22} maxLength={40000} value={body} onChange={e=>setBody(e.target.value)}/></label>
 <button type="button" disabled={!dirty||pending} onClick={()=>void save()}>Salvar rascunho</button><a className={s.download} aria-disabled={dirty||pending} href={dirty||pending?undefined:"/mba-treinamentos/admin/documento/"+record.id+"?rev="+Math.max(revision,record.revision)} target="_blank" rel="noreferrer">Visualizar PDF salvo</a>
 </div><small>A prévia e a geração usam sempre o último rascunho salvo.</small></section>
}
