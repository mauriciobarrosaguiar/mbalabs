"use client";
import {useEffect,useRef,useState} from "react";
import {Button} from "./design/components/ui/button";
type Job={id:string;name:string;state:string;photos:number;updatedAt:string;progress?:number|null;stage?:string|null;expiresAt?:string|null;resultBytes?:number|null};
const states:Record<string,string>={uploading:"Envio pendente",queued:"Na fila do notebook",receiving:"Recebendo no notebook",staged:"Fotos verificadas — aguardando motor",processing:"Processamento no notebook",local_ready:"Resultados locais prontos — download remoto pendente",local_partial:"Resultados locais parciais",review_required:"Revisão necessária",available:"Resultados disponíveis",available_partial:"Resultados parciais disponíveis",expired:"Prazo de download encerrado"};
async function api(body:Record<string,unknown>){
 const r=await fetch("/api/geomap/remote-mobile",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 const data=await r.json().catch(()=>({}));
 if(!r.ok){
  const fallback=r.status===401?"Sua sessão expirou. Entre novamente antes de retomar o envio.":r.status===403?"Acesso ou origem não autorizado. Abra o endereço de homologação e confira sua sessão.":"Serviço indisponível. Tente novamente com as mesmas fotos.";
  throw Error((typeof data.error==="string"?data.error:fallback)+" (HTTP "+r.status+")");
 }
 if(!data||typeof data!=="object"||Array.isArray(data))throw Error("Resposta inválida do servidor. Confira sua conexão e sessão.");
 return data;
}
export function RemoteUpload(){
 const [name,setName]=useState("");const [files,setFiles]=useState<File[]>([]);const [jobs,setJobs]=useState<Job[]>([]);
 const [busy,setBusy]=useState(false);const [message,setMessage]=useState("");const [progress,setProgress]=useState(0);
 const [resume,setResume]=useState<string|null>(null);const active=useRef(false);
 async function refresh(preserveMessage=false){try{const data=await api({action:"list"});if(!Array.isArray(data.jobs))throw Error("Resposta inválida ao consultar a fila. Confira sua sessão.");setJobs(data.jobs);}catch(e){if(!preserveMessage)setMessage("Não foi possível consultar a fila. "+(e instanceof Error?e.message:"Confira sua conexão."));}}
 useEffect(()=>{void refresh();const t=setInterval(()=>{if(!active.current)void refresh(true);},20000);return()=>clearInterval(t);},[]);
 async function download(job:string){
  try{const data=await api({action:"download",job});const a=document.createElement("a");a.href=data.url;a.rel="noreferrer";a.referrerPolicy="no-referrer";document.body.appendChild(a);a.click();a.remove();}
  catch(e){setMessage(e instanceof Error?e.message:"Download indisponível.");}
 }
 async function submit(){
  if(active.current)return;
  if(!name.trim()||files.length<5||files.length>90||files.some(f=>f.size<4||f.size>64*1024**2)||files.reduce((a,f)=>a+f.size,0)>500*1024**2){setMessage("Informe o nome e selecione de 5 a 90 fotos JPEG, até 500 MiB.");return;}
  active.current=true;setBusy(true);setProgress(0);
  try{
   setMessage("Verificando as fotografias…");
   const photos=[];
   for(const file of files){
    const head=new Uint8Array(await file.slice(0,3).arrayBuffer());if(head[0]!==255||head[1]!==216||head[2]!==255)throw Error("Selecione somente arquivos JPEG originais.");
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer())),x=>x.toString(16).padStart(2,"0")).join("");
    photos.push({size:file.size,sha256:hash});
   }
   if(new Set(photos.map(p=>p.sha256)).size!==photos.length)throw Error("Há fotos duplicadas.");
   const job=resume??crypto.randomUUID().replace(/-/g,"");setResume(job);
   await api({action:"reserve",job,name:name.trim(),photos});
   for(let i=0;i<files.length;i++){
    setMessage("Enviando foto "+(i+1)+" de "+files.length+"…");
    const {url}=await api({action:"link",job,index:i+1});
    const result=await fetch(url,{method:"PUT",headers:{"Content-Type":"image/jpeg"},body:files[i],credentials:"omit",redirect:"error",referrerPolicy:"no-referrer"});
    if(!result.ok)throw Error("Falha no envio da foto "+(i+1)+". Tente novamente com as mesmas fotos.");
    setProgress(Math.round((i+1)/files.length*100));
   }
   setMessage("Confirmando os arquivos…");
   await api({action:"finalize",job});setMessage("Levantamento enviado à fila. Acompanhe abaixo.");setResume(null);setFiles([]);setName("");
   await refresh();
  }catch(e){setMessage(e instanceof Error?e.message:"Não foi possível concluir o envio.");await refresh(true);}
  finally{active.current=false;setBusy(false);}
 }
 return <div className="space-y-3">
  <p className="text-sm text-muted-foreground">Envie JPEGs originais, sem compactar. O notebook recebe as fotos quando estiver conectado. O acionamento remoto depende da ativação do conector de homologação.</p>
  <label className="block text-sm font-medium" htmlFor="geo-remote-name">Nome do levantamento</label>
  <input id="geo-remote-name" className="w-full rounded-md border bg-background p-2" maxLength={150} value={name} disabled={busy} onChange={e=>setName(e.target.value)}/>
  <label className="block text-sm font-medium" htmlFor="geo-remote-files">Fotografias (5–90)</label>
  <input id="geo-remote-files" className="block w-full min-w-0 text-sm" type="file" multiple accept="image/jpeg,.jpg,.jpeg" disabled={busy} onChange={e=>setFiles(Array.from(e.target.files??[]))}/>
  <p className="text-xs">{files.length} fotos • {(files.reduce((a,f)=>a+f.size,0)/1048576).toFixed(1)} MiB</p>
  <Button className="w-full" disabled={busy||files.length<5||!name.trim()} onClick={()=>void submit()}>{busy?"Enviando…":resume?"Reenviar e confirmar":"Enviar fotos"}</Button>
  {resume&&!busy&&<Button variant="outline" onClick={()=>{setResume(null);setMessage("A reserva anterior permanece na lista.");}}>Novo levantamento</Button>}
  {busy&&<progress className="w-full" max={100} value={progress} aria-label="Progresso do envio"/>}
  <p role="status" className="break-words text-sm">{message}</p>
  <div className="border-t pt-3"><div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Meus levantamentos remotos</h3><Button size="sm" variant="outline" disabled={busy} onClick={()=>void refresh()}>Atualizar</Button></div>
   {jobs.length===0&&<p className="mt-2 text-sm text-muted-foreground">Nenhum levantamento na fila.</p>}
   {jobs.map(j=><div key={j.id} className="mt-2 rounded-md border p-3"><p className="break-words font-medium">{j.name}</p><p className="text-sm">{states[j.state]??"Estado desconhecido"} • {j.photos} fotos</p>{j.state==="processing"&&<div className="mt-2 text-xs">{j.stage==="uploading_results"?"Transferindo resultados":j.progress!=null?<><progress className="w-full" max={100} value={j.progress}/> {j.progress}% no motor</>:"Preparando ou processando…"}</div>}{["available","available_partial"].includes(j.state)&&j.expiresAt&&<div className="mt-2 space-y-1"><p className="text-xs">Disponível até {new Date(j.expiresAt).toLocaleString("pt-BR")}</p><Button size="sm" disabled={Date.parse(j.expiresAt)<=Date.now()} onClick={()=>void download(j.id)}>Baixar resultados (ZIP)</Button></div>}{j.state==="uploading"&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>{setResume(j.id);setName(j.name);setFiles([]);setMessage("Selecione novamente as mesmas fotos, na mesma ordem.");}}>Retomar envio</Button>}</div>)}
  </div>
 </div>;
}
