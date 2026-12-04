"use client";
import {useCallback,useEffect,useState} from "react";
import {AgroDocCard,AgroDocError} from "../AgroDocUi";
import {Cloud,RefreshCw} from "lucide-react";
type RevocationPhase="reserved"|"remote_started"|"remote_acknowledged"|"remote_accepted"|"local_quarantined";
type RecoveryMode="cancel_before_send"|"finish_acknowledged"|"quarantine_uncertain";
type RevocationStatus={id:string;phase:RevocationPhase;createdAt:string;sentAt:string|null;providerAckAt:string|null;localDisconnectedAt:string|null};
type Snapshot={canManage:boolean;revocation?:RevocationStatus|null;disconnectAvailable?:boolean;revocationPending?:boolean;setupRequired?:boolean;oauthConfigured?:boolean;google:{status:string;account:string;lastTestedAt:string|null;error:string|null};counts:{synced:number;pending:number;failed:number;partial:boolean};
files:Array<{id:string;original_name:string;os_id:string;status:string;created_at:string;last_error:string|null;attempts:number}>};
export function AgroDocCloudStorage(){
 const [data,setData]=useState<Snapshot|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(""),[message,setMessage]=useState(""),[runningAction,setRunningAction]=useState<"test"|"disconnect"|"revocation_reconcile"|null>(null),[actionNotice,setActionNotice]=useState<{ok:boolean;text:string}|null>(null);
 const [confirmReconnect,setConfirmReconnect]=useState(false),[confirmQuarantine,setConfirmQuarantine]=useState<string|null>(null),[statusUnknown,setStatusUnknown]=useState(false);
 const load=useCallback(async()=>{setLoading(true);try{const r=await fetch("/api/dronegestor/cloud",{cache:"no-store"}),p=await r.json();if(!r.ok)throw new Error(p.error||"Erro ao consultar armazenamento.");setData(p);setError("");setStatusUnknown(false);}catch(e){setStatusUnknown(true);setError(e instanceof Error?e.message:"Falha de consulta.");}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{const q=new URLSearchParams(location.search);if(q.has("drive_error"))setError(q.get("drive_error")||"Autorização falhou.");if(q.get("drive")==="connected")setMessage("Conta autorizada e pasta criada no Drive.");},[]);
 async function action(value:"test"|"disconnect"|"revocation_reconcile",recovery?:RecoveryMode){
   if(value==="disconnect"&&!confirm("Desconectar o Google Drive da empresa? Arquivos e histórico serão preservados."))return;
   if(value==="revocation_reconcile"&&(!data?.revocation||!recovery||statusUnknown))return;
   setBusy(true);setRunningAction(value);setActionNotice(null);setError("");
   try{const r=await fetch("/api/dronegestor/cloud",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:value,...(recovery?{mode:recovery,operationId:data?.revocation?.id,confirmLocalOnly:recovery==="quarantine_uncertain"&&confirmQuarantine===data?.revocation?.id}:{})})}),p=await r.json();if(p.revocationPending){setMessage("");setActionNotice({ok:false,text:p.message||p.error||"Revogação em verificação."});await load();return;}if(!r.ok||p.ok!==true)throw new Error(p.error||"Erro.");setMessage("");setActionNotice({ok:true,text:p.message||"Operação concluída."});await load();}catch(e){setActionNotice({ok:false,text:e instanceof Error?e.message:"Falha."});if(value!=="test"){setStatusUnknown(true);await load();}}finally{setBusy(false);setRunningAction(null);setConfirmQuarantine(null);}
 }
 return <AgroDocCard title="Armazenamento em nuvem por empresa" icon={Cloud}>
  <p>Os arquivos ficam vinculados ao ID interno da empresa e às permissões de cada operação. Operadores individuais usam um escopo separado.</p>
  <AgroDocError error={error}/>{message&&<p role="status">{message}</p>}
  {loading&&!data?<p>Consultando conexão...</p>:null}
  {data&&<>
   {data.setupRequired&&<p role="alert">A configuração do banco de armazenamento está pendente. O envio tradicional ao Supabase continua disponível.</p>}
   {!data.oauthConfigured&&<p role="alert">O projeto Google deste cadastro ainda precisa ser provisionado e verificado pelo administrador técnico. O Supabase continua disponível.</p>}
   {data.canManage&&(data.setupRequired||!data.oauthConfigured)&&<details className="rounded-xl border border-emerald-200 bg-white p-3"><summary className="cursor-pointer font-bold text-emerald-900">Como configurar o Google Drive</summary><ol className="ml-5 mt-3 list-decimal text-sm leading-6"><li>Ative a Google Drive API no Google Cloud.</li><li>Para novos cadastros, provisione um projeto Google Cloud exclusivo, com tela de consentimento e cliente OAuth do tipo Aplicativo Web. Não basta criar outro cliente no mesmo projeto.</li><li>Cadastre o endereço HTTPS de retorno do ambiente aprovado. Produção: https://www.mbalabs.com.br/api/dronegestor/cloud/google/callback</li><li>O administrador técnico confirma a atribuição do projeto ao cadastro e configura as credenciais exclusivamente no servidor, sem compartilhar segredos.</li><li>Após validar a migration e isolar o banco de teste, o botão Conectar Google Drive ficará disponível.</li></ol><a href="https://console.cloud.google.com/apis/library/drive.googleapis.com" target="_blank" rel="noreferrer" className="mt-3 inline-flex rounded-lg border border-emerald-200 p-2 font-semibold text-emerald-800">Abrir Google Cloud</a></details>}
   <div className="grid min-w-0 grid-cols-[24px_minmax(0,1fr)] items-start gap-x-3 gap-y-3 border-b border-slate-200 py-3"><Cloud size={24} className="mt-1 shrink-0 text-emerald-800"/><div className="min-w-0 break-words">
     <b>Google Drive — {data.revocationPending?"Revogação em verificação":data.google.status==="connected"?"Conectado":"Desconectado"}</b>
     <small className="block break-all text-slate-600">{data.google.account||"Conta não autorizada"}</small>
     <small className="block text-slate-600">Último teste: {data.google.lastTestedAt?new Date(data.google.lastTestedAt).toLocaleString("pt-BR"):"não realizado"}</small>
   </div>{data.canManage&&!data.setupRequired&&data.oauthConfigured&&<div className="col-span-2 flex min-w-0 flex-wrap gap-2 border-t border-slate-200 pt-3">
     {statusUnknown?<p role="alert">Situação da conexão não confirmada. Atualize antes de solicitar qualquer alteração.</p>:data.revocationPending?<section role="region" aria-label="Recuperar revogação" className="w-full rounded-lg border border-amber-300 bg-amber-50 p-3 text-slate-900">
       <b>Revogação em verificação</b>
       <p className="mt-1 text-sm">Os documentos e histórico estão preservados. A identidade continua reservada.</p>
       {data.revocation&&<>
         <p className="text-sm">Referência: {data.revocation.id}</p>
         {data.revocation.phase==="reserved"&&<><p>A solicitação ainda não foi marcada para envio ao Google. É possível cancelá-la com segurança.</p><button type="button" className="agro-button" disabled={busy||loading} onClick={()=>void action("revocation_reconcile","cancel_before_send")}>Cancelar antes do envio</button></>}
         {data.revocation.phase==="remote_started"&&<><p>O envio pode ter ocorrido, mas não existe uma confirmação persistida. Não repita a revogação.</p>
           {confirmQuarantine!==data.revocation.id?<button type="button" className="agro-button" disabled={busy||loading} onClick={()=>setConfirmQuarantine(data.revocation!.id)}>Isolar conexão localmente</button>:<div className="mt-2 rounded border border-amber-400 p-2"><p>Isso remove os tokens locais, sem comprovar nem repetir a revogação no Google. A reconexão continuará bloqueada até uma verificação segura.</p><button type="button" className="agro-button" disabled={busy||loading} onClick={()=>void action("revocation_reconcile","quarantine_uncertain")}>Confirmar desconexão apenas local</button><button type="button" className="agro-button" disabled={busy} onClick={()=>setConfirmQuarantine(null)}>Voltar</button></div>}</>}
         {data.revocation.phase==="remote_acknowledged"&&<><p>O Google aceitou a solicitação. Falta concluir a remoção das credenciais locais.</p><button type="button" className="agro-button" disabled={busy||loading} onClick={()=>void action("revocation_reconcile","finish_acknowledged")}>Concluir desconexão local</button></>}
         {data.revocation.phase==="remote_accepted"&&<p>Credenciais locais removidas e aceite do Google registrado. A propagação remota ainda não foi comprovada.</p>}
         {data.revocation.phase==="local_quarantined"&&<p>Credenciais locais removidas. A revogação remota permanece incerta.</p>}
         {data.revocation.phase!=="reserved"&&<p className="mt-2 text-sm">Solicite verificação ao suporte usando a referência acima. A página de <a className="underline" href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer">conexões da Conta Google</a> permite conferir o acesso do aplicativo; isso não libera automaticamente a reserva.</p>}
       </>}
       <button type="button" className="agro-button mt-2" disabled={busy||loading} onClick={()=>void load()}>Atualizar situação</button>
     </section>:data.google.status==="connected"?<button type="button" className="agro-button agro-button-primary" disabled={busy} onClick={()=>setConfirmReconnect(true)}>Reconectar conta original</button>:<a className="agro-button agro-button-primary" href="/api/dronegestor/cloud/google/start">Conectar Google Drive</a>}
     {data.google.status==="connected"&&<><button className="agro-button" disabled={busy||loading||statusUnknown||data.revocationPending} aria-busy={runningAction==="test"} onClick={()=>void action("test")}>{runningAction==="test"?"Testando conexão...":"Testar conexão"}</button><button className="agro-button" disabled={busy||loading||statusUnknown||data.disconnectAvailable!==true} onClick={()=>void action("disconnect")} aria-describedby="cloud-disconnect-note">{runningAction==="disconnect"?"Desconectando...":"Desconectar"}</button>{data.disconnectAvailable!==true&&<p id="cloud-disconnect-note" className="w-full text-sm text-slate-600">Desconexão e transferência temporariamente indisponíveis por segurança. A conexão atual e os documentos continuam preservados.</p>}</>}
     {confirmReconnect&&!statusUnknown&&!data.revocationPending&&data.google.status==="connected"&&<section role="region" aria-label="Confirmar reconexão" className="w-full rounded-lg border border-emerald-200 p-3"><p>Continue com a mesma conta Google exibida acima. Os documentos e o histórico vinculados serão preservados.</p><div className="mt-2 flex flex-wrap gap-2"><a className="agro-button agro-button-primary" href="/api/dronegestor/cloud/google/start">Continuar com Google</a><button type="button" className="agro-button" onClick={()=>setConfirmReconnect(false)}>Cancelar</button></div></section>}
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
