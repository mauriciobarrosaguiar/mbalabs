"use client";
import {useRef,useState} from "react";
import type {FormEvent} from "react";
import {useRouter} from "next/navigation";
import {createClient} from "@supabase/supabase-js";
import {reserveMedia,finishMedia} from "./site-actions";
import styles from "./admin.module.css";
const isSingle=(category:string)=>category==="capa"||category==="instrutor";
const allowed=["image/jpeg","image/png","image/webp","video/mp4"];
export default function MediaUpload(){
 const router=useRouter(),lock=useRef(false),input=useRef<HTMLInputElement>(null);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[category,setCategory]=useState("turmas"),[files,setFiles]=useState<File[]>([]),[failures,setFailures]=useState<string[]>([]);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(lock.current||!files.length)return;
  const element=e.currentTarget,form=new FormData(element),selected=[...files];
  if(isSingle(category)&&selected.length!==1){setMessage("Selecione somente uma foto para capa ou instrutor.");return;}
  lock.current=true;setBusy(true);setFailures([]);setMessage("Preparando envio...");
  const failed:File[]=[],errors:string[]=[];let count=0;
  try{
   for(const [index,file] of selected.entries()){
    setMessage("Enviando "+(index+1)+" de "+selected.length+": "+file.name);
    try{
     if(!allowed.includes(file.type)||file.size<10||file.size>(file.type==="video/mp4"?25:5)*1024*1024||(isSingle(category)&&file.type==="video/mp4"))throw Error("Formato ou tamanho inválido.");
     const data=new FormData();for(const [key,value] of form.entries())if(key!=="file")data.append(key,value);
     data.set("mime",file.type);data.set("size",String(file.size));
     const r=await reserveMedia(data);if(!r.ok)throw Error(r.message);
     const client=createClient(r.url,r.key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
     const {error}=await client.storage.from("mba-training-site-media").uploadToSignedUrl(r.path,r.token,file,{contentType:file.type,upsert:false});
     if(error)throw Error("Falha no envio. Confira os rascunhos incompletos.");
     const done=await finishMedia(r.id);if(!done.ok)throw Error(done.message);
     count++;
    }catch(err){failed.push(file);errors.push(file.name+": "+(err instanceof Error?err.message:"Envio indisponível"));}
   }
   setFiles(failed);setFailures(errors);if(input.current)input.current.value="";
   setMessage(count+" de "+selected.length+" arquivo(s) enviado(s). "+(failed.length?"Os arquivos com erro permanecem selecionados para nova tentativa.":"Revise em Rascunhos."));
   if(!failed.length){element.reset();setCategory("turmas");router.push("/mba-treinamentos/admin?tab=site&view=rascunhos");router.refresh();}
   else router.refresh();
  }finally{lock.current=false;setBusy(false);}
 }
 return <form onSubmit={submit} className={styles.form}><label>Local de exibição<select name="category" value={category} disabled={busy} onChange={e=>{setCategory(e.target.value);setFiles([]);setFailures([]);setMessage("");if(input.current)input.current.value="";}} required><option value="turmas">Alunos e turmas</option><option value="campo">Operações em campo</option><option value="instrutor">Foto do instrutor</option><option value="capa">Foto de capa</option></select></label><label>Título (comum aos arquivos)<input name="title" required maxLength={150} disabled={busy}/></label><label className={styles.full}>Legenda (opcional)<textarea name="caption" maxLength={500} disabled={busy}/></label><label className={styles.full}>{isSingle(category)?"Selecionar uma foto":"Selecionar fotos e vídeos em lote"} (JPG, PNG, WebP até 5 MB; MP4 até 25 MB)<input ref={input} type="file" name="file" accept={isSingle(category)?"image/jpeg,image/png,image/webp":"image/jpeg,image/png,image/webp,video/mp4"} multiple={!isSingle(category)} disabled={busy} onChange={e=>{setFiles(Array.from(e.target.files??[]));setMessage("");setFailures([]);}}/></label>{files.length>0&&<div className={styles.full}><strong>{files.length} arquivo(s) selecionado(s)</strong><ul style={{maxHeight:160,overflow:"auto",paddingLeft:20}}>{files.map((file,i)=><li key={i}>{file.name} — {(file.size/1024/1024).toFixed(1)} MB</li>)}</ul></div>}<label className={styles.check}><input name="rights" type="checkbox" required disabled={busy}/> Confirmo que tenho direito de publicar o material e autorização das pessoas identificáveis.</label><button disabled={busy||!files.length}>{busy?"Enviando...":files.length>1?"Enviar "+files.length+" mídias":"Enviar mídia"}</button>{message&&<p className={styles.full} role="status">{message}</p>}{failures.length>0&&<ul className={styles.full} role="alert">{failures.map((failure,i)=><li key={i}>{failure}</li>)}</ul>}</form>
}
