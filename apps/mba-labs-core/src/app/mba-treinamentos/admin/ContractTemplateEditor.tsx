"use client";
import {useRef,useState} from "react";
import {contractFields,initialContractBody,contractTitle} from "./contract-model";
import styles from "./admin.module.css";
export default function ContractTemplateEditor({body=initialContractBody,title=contractTitle}:{body?:string;title?:string}){
 const [value,setValue]=useState(body),[field,setField]=useState<string>("aluno");
 const edit=useRef<HTMLTextAreaElement>(null);
 function insert(){const node=edit.current;if(!node)return;const start=node.selectionStart,end=node.selectionEnd,token="{{"+field+"}}";setValue(value.slice(0,start)+token+value.slice(end));requestAnimationFrame(()=>{node.focus();node.setSelectionRange(start+token.length,start+token.length)});}
 return <><label className={styles.full}>Título<input name="title" required maxLength={180} defaultValue={title}/></label><div className={styles.actionBar+" "+styles.full}><label>Inserir campo automático<select value={field} onChange={e=>setField(e.target.value)}>{Object.entries(contractFields).map(([name,key])=><option key={key} value={key}>{name}</option>)}</select></label><button type="button" onClick={insert}>Inserir campo</button></div><label className={styles.full}>Texto do modelo<textarea ref={edit} name="body" value={value} onChange={e=>setValue(e.target.value)} rows={22} required maxLength={40000}/></label><details className={styles.full}><summary>Prévia do texto (campos automáticos)</summary><div className={styles.contractText}>{value.replace(/\{\{([^{}]+)\}\}/g,(_,key:string)=>"["+ (Object.entries(contractFields).find(([,v])=>v===key)?.[0]??key)+"]")}</div></details></>;
}
