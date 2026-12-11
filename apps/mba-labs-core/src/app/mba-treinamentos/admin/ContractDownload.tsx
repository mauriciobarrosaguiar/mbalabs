"use client";
import {useEffect,useRef,useState} from "react";
import styles from "./admin.module.css";
export default function ContractDownload({id,automatic}:{id:string;automatic:boolean}){
 const [status,setStatus]=useState(automatic?"Preparando o contrato...":"");
 const done=useRef(false);
 const href="/mba-treinamentos/admin/contrato/"+id;
 useEffect(()=>{if(!automatic||done.current)return;done.current=true;(async()=>{try{
 const r=await fetch(href,{cache:"no-store",credentials:"same-origin"});
 if(!r.ok||!r.headers.get("content-type")?.startsWith("application/pdf")){setStatus(r.status===422?await r.text():"Não foi possível gerar automaticamente. Confira a sessão e tente baixar novamente.");return;}
 const url=URL.createObjectURL(await r.blob());const a=document.createElement("a");a.href=url;a.download="minuta-contrato-mba-"+id+".pdf";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);setStatus("Contrato gerado. Se o navegador não iniciou o download, utilize o botão abaixo.");
 }catch{setStatus("Download automático indisponível. Utilize o botão abaixo.");}})();},[automatic,href,id]);
 return <div style={{display:"grid",gap:8}}>{status&&<p role="status">{status}</p>}<a className={styles.download} href={href}>Baixar contrato (PDF)</a></div>;
}
