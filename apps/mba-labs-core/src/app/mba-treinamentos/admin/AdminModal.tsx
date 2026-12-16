"use client";
import {useRef,useState} from "react";
import {useFormStatus} from "react-dom";
import {X} from "lucide-react";
import s from "./admin.module.css";
export function Submit({children}:{children:React.ReactNode}){const {pending}=useFormStatus();return <button type="submit" disabled={pending}>{pending?"Salvando…":children}</button>}
export default function AdminModal({title,trigger,children,primary=false,drawer=false,label}:{title:string;trigger:React.ReactNode;children:React.ReactNode;primary?:boolean;drawer?:boolean;label?:string}){
 const ref=useRef<HTMLDialogElement>(null);const [dirty,setDirty]=useState(false);const [revision,setRevision]=useState(0);
 const close=()=>{if(!dirty||window.confirm("Descartar as alterações não salvas?")){ref.current?.close();setDirty(false);setRevision(v=>v+1)}};
 return <><button type="button" className={primary?s.crmPrimary:s.crmSecondary} aria-label={label} title={label} onClick={()=>ref.current?.showModal()}>{trigger}</button>
 <dialog ref={ref} className={drawer?s.crmDrawer:s.crmDialog} onCancel={e=>{e.preventDefault();close()}} onChange={e=>{if((e.target as HTMLElement).closest("dialog")===ref.current)setDirty(true)}} onSubmit={e=>{if((e.target as HTMLElement).closest("dialog")===ref.current)setDirty(false)}} onClick={e=>{if(e.target===ref.current)close()}}>
 <div className={s.modalInner}><header className={s.modalHeader}><h2>{title}</h2><button type="button" className={s.navToggle} aria-label="Fechar" onClick={close}><X size={22}/></button></header><div className={s.modalBody} key={revision}>{children}</div></div>
 </dialog></>;
}