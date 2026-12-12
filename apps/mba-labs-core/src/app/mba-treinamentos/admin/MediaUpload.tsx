"use client";
import {useState} from "react";
import type {FormEvent} from "react";
import {useRouter} from "next/navigation";
import {createClient} from "@supabase/supabase-js";
import {reserveMedia,finishMedia} from "./site-actions";
import styles from "./admin.module.css";
export default function MediaUpload(){
 const router=useRouter();const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const element=e.currentTarget,form=new FormData(element),file=form.get("file");if(!(file instanceof File)||!file.size)return;
  form.delete("file");form.set("mime",file.type);form.set("size",String(file.size));setBusy(true);setMessage("Preparando envio...");
  try{const r=await reserveMedia(form);if(!r.ok)throw Error(r.message);
   setMessage("Enviando arquivo...");const client=createClient(r.url,r.key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
   const {error}=await client.storage.from("mba-training-site-media").uploadToSignedUrl(r.path,r.token,file,{contentType:file.type,upsert:false});
   if(error)throw Error("Falha no envio do arquivo.");
   const done=await finishMedia(r.id);if(!done.ok)throw Error(done.message);
   element.reset();setMessage("Arquivo enviado. Revise em Rascunhos.");router.push("/mba-treinamentos/admin?tab=site&view=rascunhos");router.refresh();
  }catch(err){setMessage(err instanceof Error?err.message:"Envio indisponível");}finally{setBusy(false);}
 }
 return <form onSubmit={submit} className={styles.form}><label>Local de exibição<select name="category" required><option value="turmas">Alunos e turmas</option><option value="campo">Operações em campo</option><option value="instrutor">Foto do instrutor</option><option value="capa">Foto de capa</option></select></label><label>Título<input name="title" required maxLength={150}/></label><label className={styles.full}>Legenda (opcional)<textarea name="caption" maxLength={500}/></label><label className={styles.full}>Foto JPG, PNG, WebP até 5 MB ou vídeo MP4 até 25 MB<input type="file" name="file" accept="image/jpeg,image/png,image/webp,video/mp4" required/></label><label className={styles.check}><input name="rights" type="checkbox" required/> Confirmo que tenho direito de publicar o material e autorização das pessoas identificáveis.</label><button disabled={busy}>{busy?"Enviando...":"Enviar mídia"}</button>{message&&<p className={styles.full} role="status">{message}</p>}</form>
}
