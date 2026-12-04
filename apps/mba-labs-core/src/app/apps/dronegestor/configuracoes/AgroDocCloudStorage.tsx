"use client";
import {useCallback,useEffect,useState} from "react";
import {AgroDocCard,AgroDocError} from "../AgroDocUi";
import {Cloud,RefreshCw} from "lucide-react";
type Snapshot={canManage:boolean;disconnectAvailable?:boolean;revocationPending?:boolean;setupRequired?:boolean;oauthConfigured?:boolean;google:{status:string;account:string;lastTestedAt:string|null;error:string|null};counts:{synced:number;pending:number;failed:number;partial:boolean};
files:Array<{id:string;original_name:string;os_id:string;status:string;created_at:string;last_error:string|null;attempts:number}>};
export function AgroDocCloudStorage(){
 const [data,setData]=useState<Snapshot|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(""),[message,setMessage]=useState(""),[runningAction,setRunningAction]=useState<"test"|"disconnect"|null>(null),[actionNotice,setActionNotice]=useState<{ok:boolean;text:string}|null>(null);
 const [confirmReconnect,setConfirmReconnect]=useState(false);
 const load=useCallback(async()=>{setLoading(true);try{const r=await fetch("/api/dronegestor/cloud",{cache:"no-store"}),p=await r.json();if(!r.ok)throw new Error(p.error||"Erro ao consultar armazenamento.");setData(p);setError("");}catch(e){setError(e instanceof Error?e.message:"Falha de consulta.");}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{const q=new URLSearchParams(location.search);if(q.has("drive_error"))setError(q.get("drive_error")||"Autorização falhou.");if(q.get("drive")==="connected")setMessage("Conta autorizada e pasta criada no Drive.");},[]);
 async function action(value:"test"|"disconnect"){
   if(value==="disconnect"&&!confirm("Desconectar o Google Drive da empresa? Arquivos e histórico serão preservados."))return;
   setBusy(true);setRunningAction(value);setActionNotice(null);setError("");
   try{const r=await fetch("/api/dronegestor/cloud",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:value})}),p=await r.json();if(p.revocationPending){setMessage("");setActionNotice({ok:false,text:p.error||"Revogação em verificação."});await load();return;}if(!r.ok||p.ok!==true)throw new Error(p.error||"Erro.");setMessage("");setActionNotice({ok:true,text:p.message||"Operação concluída."});await load();}catch(e){setActionNotice({ok:false,text:e instanceof Error?e.message:"Falha."});}finally{setBusy(false);setRunningAction(null);}
 }
 return <AgroDocCard title="Armazenamento em nuvem por empresa" icon={Cloud}>
  <p>Os arquivos ficam vinculados ao ID interno da empresa e às permissões de cada operação. Operadores individuais usam um escopo separado.</p>
  <AgroDocError error={error}/>{message&&<p role="status">{message}</p>}
  {loading&&!data?<p>Consultando conexão...</p>:null}
  {data&&<>
   {data.setupRequired&&<p role="alert">A configuração do banco de armazenamento está pendente. O envio tradicional ao Supabase continua disponível.</p>}
   {!data.oauthConfigured&&<p role="alert">O OAuth Google Drive ainda precisa ser configurado pelo administrador técnico. O Supabase continua disponível.</p>}
   {data.canManage&&(data.setupRequired||!data.oauthConfigured)&&<details className="rounded-xl border border-emerald-200 bg-white p-3"><summary className="cursor-pointer font-bold text-emerald-900">Como configurar o Google Drive</summary><ol className="ml-5 mt-3 list-decimal text-sm leading-6"><li>Ative a Google Drive API no Google Cloud.</li><li>Configure a tela de consentimento e um cliente OAuth do tipo Aplicativo Web.</li><li>Cadastre o endereço HTTPS de retorno do ambiente aprovado. Produção: https://www.mbalabs.com.br/api/dronegestor/cloud/google/callback</li><li>O administrador técnico configura AGRODOC_GOOGLE_CLIENT_ID, AGRODOC_GOOGLE_CLIENT_SECRET, AGRODOC_GOOGLE_REDIRECT_URI e AGRODOC_CLOUD_ENCRYPTION_KEY na Vercel, sem compartilhar segredos.</li><li>Após validar a migration e isolar o banco de teste, o botão Conectar Google Drive ficará disponível.</li></ol><a href="https://console.cloud.google.com/apis/library/drive.googleapis.com" target="_blank" rel="noreferrer" className="mt-3 inline-flex rounded-lg border border-emerald-200 p-2 font-semibold text-emerald-800">Abrir Google Cloud</a></details>}
   <div className="grid min-w-0 grid-cols-[24px_minmax(0,1fr)] items-start gap-x-3 gap-y-3 border-b border-slate-200 py-3"><Cloud size={24} className="mt-1 shrink-0 text-emerald-800"/><div className="min-w-0 break-words">
     <b>Google Drive — {data.google.status==="connected"?"Conectado":"Desconectado"}</b>
     <small className="block break-all text-slate-600">{data.google.account||"Conta não autorizada"}</small>
     <small className="block text-slate-600">Último teste: {data.google.lastTestedAt?new Date(data.google.lastTestedAt).toLocaleString("pt-BR"):"não realizado"}</small>
   </div>{data.canManage&&!data.setupRequired&&data.oauthConfigured&&<div className="col-span-2 flex min-w-0 flex-wrap gap-2 border-t border-slate-200 pt-3">
     {data.revocationPending?<p role="alert">Revogação em verificação. Não repita a solicitação. Os documentos e histórico estão preservados.</p>:data.google.status==="connected"?<button type="button" className="agro-button agro-button-primary" disabled={busy} onClick={()=>setConfirmReconnect(true)}>Reconectar conta original</button>:<a className="agro-button agro-button-primary" href="/api/dronegestor/cloud/google/start">Conectar Google Drive</a>}
     {data.google.status==="connected"&&<><button className="agro-button" disabled={busy||data.revocationPending} aria-busy={runningAction==="test"} onClick={()=>void action("test")}>{runningAction==="test"?"Testando conexão...":"Testar conexão"}</button><button className="agro-button" disabled={busy||data.disconnectAvailable!==true} onClick={()=>void action("disconnect")} aria-describedby="cloud-disconnect-note">{runningAction==="disconnect"?"Desconectando...":"Desconectar"}</button>{data.disconnectAvailable!==true&&<p id="cloud-disconnect-note" className="w-full text-sm text-slate-600">Desconexão e transferência temporariamente indisponíveis por segurança. A conexão atual e os documentos continuam preservados.</p>}</>}
     {confirmReconnect&&!data.revocationPending&&data.google.status==="connected"&&<section role="region" aria-label="Confirmar reconexão" className="w-full rounded-lg border border-emerald-200 p-3"><p>Continue com a mesma conta Google exibida acima. Os documentos e o histórico vinculados serão preservados.</p><div className="mt-2 flex flex-wrap gap-2"><a className="agro-button agro-button-primary" href="/api/dronegestor/cloud/google/start">Continuar com Google</a><button type="button" className="agro-button" onClick={()=>setConfirmReconnect(false)}>Cancelar</button></div></section>}
   </div>}
   {actionNotice&&<p role={actionNotice.ok?"status":"alert"} className={`col-span-2 min-w-0 rounded-lg border p-3 font-semibold ${actionNotice.ok?"border-emerald-200 bg-emerald-50 text-emerald-900":"border-red-200 bg-red-50 text-red-800"}`}>{actionNotice.text}</p>}</div>
   <div className="grid min-w-0 grid-cols-[24px_minmax(0,1fr)] items-start gap-3 border-b border-slate-200 py-3"><Cloud size={24} className="mt-1 shrink-0 text-emerald-800"/><div className="min-w-0 break-words"><b>Dropbox — Integração indisponível</b><small className="block text-slate-600">Conexão com Dropbox ainda não disponível.</small></div></div>
   <div className="flex min-w-0 flex-col items-start gap-3 border-b border-slate-200 py-3 sm:flex-row sm:flex-wrap sm:items-center"><div className="min-w-0 flex-1 break-words"><b>Arquivos recentes: {data.counts.synced} sincronizados · {data.counts.pending} pendentes · {data.counts.failed} falhas</b>
     <small className="block text-slate-600">{data.counts.partial?"Amostra dos 100 mais recentes":"Contagens do histórico consultado; sem estimar espaço disponível"}</small></div>
     <button className="agro-button" onClick={()=>void load()} disabled={loading}><RefreshCw size={17}/> Atualizar</button>
   </div>
   <details><summary>Histórico de envios</summary>{data.files.map(f=><div className="min-w-0 border-b border-slate-200 py-3" key={f.id}><div className="min-w-0 break-words"><b>{f.original_name}</b>
   <small className="block text-slate-600">OS {f.os_id} · {new Date(f.created_at).toLocaleString("pt-BR")} · {f.status}</small>{f.last_error&&<small className="block text-red-700">{f.last_error}</small>}</div></div>)}</details>
  </>}
 </AgroDocCard>;
}
