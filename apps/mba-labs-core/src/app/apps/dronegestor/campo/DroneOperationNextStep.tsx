"use client";

import { CheckCircle2, ChevronDown, ChevronUp, Circle, Loader2, LockKeyhole, PlaneTakeoff, RefreshCw, TriangleAlert } from "lucide-react";
import { createPreflightRequestGuard } from "@/lib/dronegestor-preflight-guard";
import { useEffect, useMemo, useRef, useState } from "react";

type Item={id:string;label:string;ok:boolean;detail:string;nextView?:string;needsAttachment?:boolean;needsRecord?:boolean;warningOnly?:boolean};
type Release={ready:boolean;nextId:string;nextView:string;items:Item[];error?:string;osStatus?:string;pilotName?:string};
type LocalState={osId:string;started:boolean;missionStatus:string};

const EMPTY:Release={ready:false,nextId:"",nextView:"",items:[]};
const EMPTY_LOCAL:LocalState={osId:"",started:false,missionStatus:"rascunho"};
function readJson<T>(key:string,fallback:T):T{try{const raw=localStorage.getItem(key);return raw?JSON.parse(raw) as T:fallback}catch{return fallback}}
function snapshot(){return{
  mission:readJson<Record<string,unknown>>("dronegestor:mission:v2",{}),
  calibration:readJson("dronegestor:calibration:v2",{}),
  checklist:readJson("dronegestor:checklist:v2",{}),
  weather:readJson("dronegestor:weather",{}),
  riskAccepted:Boolean(readJson("dronegestor:riskAccepted:v2",false)),
  insightAccepted:Boolean(readJson("dronegestor:insightAccepted:v2",false))
}}
function localState():LocalState{const m=readJson<Record<string,any>>("dronegestor:mission:v2",{});return{osId:String(m.ordemServicoId||""),started:Boolean(readJson("dronegestor:started:v3",false)),missionStatus:String(readJson("dronegestor:missionStatus:v4","rascunho"))}}
function openField(view:string){localStorage.setItem("dronegestor:view:v3",view);window.location.reload()}

export function DroneOperationNextStep(){
  const[release,setRelease]=useState<Release>(EMPTY),[local,setLocal]=useState<LocalState>(EMPTY_LOCAL),[hydrated,setHydrated]=useState(false),[loading,setLoading]=useState(false),[expanded,setExpanded]=useState(false),[notice,setNotice]=useState("");
  const lastSignature=useRef("");
  const requestGuard=useRef(createPreflightRequestGuard(()=>JSON.stringify(snapshot())));

  async function refresh(force=false){
    const nextLocal=localState();setLocal(nextLocal);
    if(!nextLocal.osId){requestGuard.current.invalidate();lastSignature.current="";setRelease(EMPTY);setLoading(false);return}
    const snap=snapshot(),signature=JSON.stringify(snap);
    if(!force&&signature===lastSignature.current)return;
    lastSignature.current=signature;const ticket=requestGuard.current.begin(signature);setRelease(EMPTY);setLoading(true);
    try{
      const response=await fetch("/api/dronegestor/preflight",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({osId:nextLocal.osId,snapshot:snap}),cache:"no-store"});
      const payload=await response.json().catch(()=>null);
      if(!response.ok)throw new Error(payload?.error||"Não foi possível conferir a liberação.");
      if(!requestGuard.current.isCurrent(ticket))return;
      setRelease({ready:Boolean(payload?.ready),nextId:String(payload?.nextId||""),nextView:String(payload?.nextView||""),items:Array.isArray(payload?.items)?payload.items:[],error:payload?.error,osStatus:String(payload?.osStatus||""),pilotName:String(payload?.pilotName||"")});
    }catch(error){if(requestGuard.current.isCurrent(ticket))setRelease({...EMPTY,error:error instanceof Error?error.message:"Falha ao conferir a liberação."})}
    finally{if(requestGuard.current.isCurrent(ticket))setLoading(false)}
  }

  useEffect(()=>{
    const guard=requestGuard.current;
    setHydrated(true);void refresh(true);
    const timer=window.setInterval(()=>void refresh(false),650);
    const force=()=>void refresh(true);
    window.addEventListener("focus",force);window.addEventListener("pageshow",force);window.addEventListener("dronegestor:sarpas-updated",force);
    return()=>{guard.invalidate();window.clearInterval(timer);window.removeEventListener("focus",force);window.removeEventListener("pageshow",force);window.removeEventListener("dronegestor:sarpas-updated",force)};
  },[]);

  useEffect(()=>{
    const guard=(event:Event)=>{
      const el=event.target instanceof Element?event.target.closest("button"):null;if(!el)return;
      const label=(el.textContent||"").trim();if(!label.includes("Registrar operação")&&!label.includes("Registrar com SARPAS pendente"))return;
      if(release.ready&&!loading)return;
      event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();
      const next=release.items.find(item=>!item.ok&&!item.warningOnly);
      setNotice(loading?"Aguarde a conferência do Agrovoo.":next?`Antes de iniciar: ${next.detail}`:release.error||"Ainda existe uma pendência antes do voo.");
      window.setTimeout(()=>setNotice(""),5000);
    };
    document.addEventListener("click",guard,true);return()=>document.removeEventListener("click",guard,true)
  },[release,loading]);

  const done=useMemo(()=>release.items.filter(item=>item.ok).length,[release.items]);
  const next=release.items.find(item=>!item.ok&&!item.warningOnly)||null;
  const sarpas=release.items.find(item=>item.id==="sarpas"&&!item.ok);
  const sarpasDocs=`/apps/agrovoo/documentos?osId=${encodeURIComponent(local.osId)}&documento=sarpas_autorizacao`;
  if(!hydrated||!local.osId)return null;

  if(["finalizada","pendente_sync"].includes(local.missionStatus))return <section className="bg-[#f4f8f1] px-3 pt-2 sm:px-5"><div className="mx-auto flex w-full max-w-3xl items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-amber-950"><CheckCircle2 size={20} className="shrink-0"/><div className="min-w-0 flex-1"><strong className="block text-sm">Aplicação em campo concluída</strong><p className="mt-0.5 text-xs leading-5">{local.missionStatus==="pendente_sync"?"A conclusão está protegida e aguardando sincronização.":"Agora confira pendências e faça o encerramento administrativo da OS."}</p></div>{local.missionStatus==="finalizada"&&<button type="button" onClick={()=>window.location.href=`/apps/agrovoo/pacote-operacao?osId=${encodeURIComponent(local.osId)}`} className="min-h-10 shrink-0 rounded-xl bg-amber-700 px-3 text-xs font-black text-white">Encerrar OS</button>}</div></section>;

  if(local.started)return <section className="bg-[#f4f8f1] px-3 pt-2 sm:px-5"><div className="mx-auto flex w-full max-w-3xl items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-950"><PlaneTakeoff size={20} className="shrink-0"/><div><strong className="block text-sm">Operação em andamento</strong><p className="mt-0.5 text-xs leading-5">Registre área e volume realmente executados. O registro no app não substitui autorização oficial.</p></div></div></section>;

  function solve(){
    if(release.ready)return openField("sarpas");
    if(!next)return void refresh(true);
    if(next.id==="pilot"){window.location.href="/apps/dronegestor/gestao";return}
    if(next.id==="sarpas"){window.location.href=next.id==="sarpas"?sarpasDocs+(next.needsRecord?"#sarpas-card":"#upload-card"):`/apps/agrovoo/documentos?osId=${encodeURIComponent(local.osId)}`;return}
    openField(next.nextView||release.nextView||"nova");
  }

  return <section className="bg-[#f4f8f1] px-3 pt-2 sm:px-5"><div className={`mx-auto w-full max-w-3xl rounded-xl border p-3 ${release.ready&&!sarpas?"border-emerald-300 bg-emerald-50":"border-amber-200 bg-white"}`}>
    <div className="flex items-start gap-3"><span className={`grid size-11 shrink-0 place-items-center rounded-2xl ${release.ready&&!sarpas?"bg-emerald-600 text-white":"bg-amber-100 text-amber-800"}`}>{loading?<Loader2 size={20} className="animate-spin"/>:release.ready?<PlaneTakeoff size={21}/>:<LockKeyhole size={20}/>}</span><div className="min-w-0 flex-1"><span className={`text-[11px] font-black uppercase tracking-[.12em] ${release.ready&&!sarpas?"text-emerald-700":"text-amber-700"}`}>{release.ready?(sarpas?"Atenção: SARPAS pendente":"Registro disponível"):"Ainda não liberado"}</span><h2 className="mt-1 text-base font-black text-[#143d31]">{release.ready?(sarpas?"Registro disponível com pendência":"Registros conferidos"):next?`Próximo passo: ${next.label}`:"Conferindo a operação..."}</h2><p className="mt-1 text-xs leading-4 text-[#60736a]">{release.ready?(sarpas?sarpas.detail:"O voo depende da autorização oficial e das condições reais."):next?.detail||release.error||"Aguarde alguns segundos."}</p></div></div>

    <div className="mt-2 grid grid-cols-6 gap-1.5" aria-label="Status pré-voo">{release.items.map(item=><div key={item.id} className="grid justify-items-center gap-1"><span className={`grid size-7 place-items-center rounded-full ${item.ok?"bg-emerald-600 text-white":item.warningOnly?"bg-amber-100 text-amber-800":"bg-slate-100 text-slate-400"}`}>{item.ok?<CheckCircle2 size={15}/>:item.warningOnly?<TriangleAlert size={15}/>:<Circle size={13}/>}</span><span className="sr-only">{item.label}</span></div>)}</div>
    {release.items.length>0&&<div className="mt-3 flex items-center justify-between text-xs font-bold text-[#60736a]"><span>{done} de {release.items.length} conferidos</span><button type="button" onClick={()=>setExpanded(value=>!value)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-black text-[#176a4c]">{expanded?"Ocultar detalhes":"Ver detalhes"}{expanded?<ChevronUp size={14}/>:<ChevronDown size={14}/>}</button></div>}

    {expanded&&<div className="mt-3 grid gap-2">{release.items.map(item=><div key={item.id} className={`flex items-start gap-2 rounded-xl px-3 py-2.5 text-xs ${item.ok?"bg-emerald-50 text-emerald-950":"bg-amber-50 text-amber-950"}`}>{item.ok?<CheckCircle2 size={16} className="mt-0.5 shrink-0"/>:<TriangleAlert size={16} className="mt-0.5 shrink-0"/>}<div><strong className="block">{item.label}</strong><span className="mt-0.5 block whitespace-pre-line leading-5">{item.detail}</span></div></div>)}</div>}

    <button type="button" onClick={solve} disabled={loading} className={`mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-black text-white disabled:opacity-50 ${release.ready?"bg-emerald-700":"bg-amber-700"}`}>{loading?<><Loader2 size={18} className="animate-spin"/>Conferindo...</>:release.ready?<><PlaneTakeoff size={18}/>Ir para registro</>:<><RefreshCw size={18}/>{next?.id==="pilot"?"Definir piloto responsável":next?.id==="documents"?"Conferir produtos e doses":next?.id==="sarpas"?"Resolver SARPAS":next?.id==="gps"?"Registrar GPS":"Resolver agora"}</>}</button>
    {sarpas&&<div className="mt-2 grid gap-2 sm:grid-cols-2"><a href="https://sarpas.decea.mil.br/" target="_blank" rel="noopener noreferrer" className="min-h-11 rounded-xl border border-emerald-300 bg-white p-3 text-center text-sm font-bold text-emerald-800">Abrir SARPAS oficial</a>{sarpas.needsRecord&&<a href={sarpasDocs+"#sarpas-card"} className="min-h-11 rounded-xl border border-emerald-300 bg-white p-3 text-center text-sm font-bold text-emerald-800">Registrar autorização</a>}{sarpas.needsAttachment&&<a href={sarpasDocs+"#upload-card"} className="min-h-11 rounded-xl border border-emerald-300 bg-white p-3 text-center text-sm font-bold text-emerald-800">Anexar comprovante SARPAS</a>}</div>}
    {notice&&<div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold leading-5 text-amber-950"><TriangleAlert size={16} className="mt-0.5 shrink-0"/>{notice}</div>}
  </div></section>;
}
