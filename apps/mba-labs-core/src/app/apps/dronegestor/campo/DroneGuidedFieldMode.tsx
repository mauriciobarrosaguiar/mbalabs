"use client";

import { AlertTriangle, Check, CloudOff, MapPinned, Wifi } from "lucide-react";
import { useEffect, useState } from "react";
import { applicationDate, dailyIssue, dailyTimingIssue, effectiveMinutes, type ApplicationRecord, type DailyProduct, validateDailyRecords } from "@/lib/dronegestor-daily";
import { snapshotDroneLocalState } from "./DronePersistenceSync";

type Mission={ordemServicoId?:string;ordemServicoNumero?:string;clienteNome?:string;fazendaNome?:string;talhaoNome?:string;cultura?:string;area:number;drone?:string;volume:number;produtos:DailyProduct[];sarpasSituacao?:string;sarpasConfirmado?:boolean;sarpasComprovanteAnexado?:boolean};
type Occurrence={id:string;at:string;text:string;categoria?:string;observacao?:string;latitude?:number|null;longitude?:number|null};
type PendingFinalization={operationId:string;pilotName:string;state:Record<string,unknown>;requestedAt:string;ordemServicoId?:string};
type PartialRequest={osId:string;requestId:string;reason:string;justification:string;state:Record<string,unknown>};
type Draft={date:string;start:string;end:string;hours:string;area:string;volume:string;products:DailyProduct[];note:string};
const K={mission:"dronegestor:mission:v2",progress:"dronegestor:progress:v2",tanks:"dronegestor:tankRecords:v4",occurrences:"dronegestor:occurrences:v2",started:"dronegestor:started:v3",paused:"dronegestor:paused:v3",status:"dronegestor:missionStatus:v4",startedAt:"dronegestor:startedAt:v4",endedAt:"dronegestor:endedAt:v4",view:"dronegestor:view:v3",operationId:"dronegestor:operationId:v3",lastFinalized:"dronegestor:lastFinalizedOperationId:v3",queue:"dronegestor:finalizationQueue:v4",weather:"dronegestor:weather",calibration:"dronegestor:calibration:v2",checklist:"dronegestor:checklist:v2",risk:"dronegestor:riskAccepted:v2"};
const input="min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-base";
const label="grid gap-1 text-sm font-semibold text-slate-700";
function read<T>(key:string,fallback:T):T{try{const raw=localStorage.getItem(key);return raw?JSON.parse(raw) as T:fallback}catch{return fallback}}
function write(key:string,value:unknown){localStorage.setItem(key,JSON.stringify(value))}
function fmt(v:number,d=2){return new Intl.NumberFormat("pt-BR",{maximumFractionDigits:d}).format(v)}
function round(v:number,d=3){return Number(v.toFixed(d))}
function id(){return crypto.randomUUID()}
function ownerKey(osId:string){return (localStorage.getItem("dronegestor:deviceOwner:v1")||"local")+":"+osId}
function emptyDraft(m:Mission):Draft{return{date:applicationDate(new Date().toISOString()),start:"",end:"",hours:"",area:"",volume:"",products:(m.produtos||[]).map(p=>({...p})),note:""}}
function dateTime(date:string,time:string){return time?date+"T"+time+":00-03:00":""}
function leave(view="inicio"){localStorage.setItem(K.view,view);window.location.reload()}
function openMap(){const button=document.querySelector('button[aria-label="Registrar mapa usado no voo"]') as HTMLButtonElement|null;button?.click();return Boolean(button)}
export function DroneGuidedFieldMode({pilotName}:{pilotName:string}){
 const[active,setActive]=useState(false),[mission,setMission]=useState<Mission|null>(null),[progress,setProgress]=useState(0),[tanks,setTanks]=useState<ApplicationRecord[]>([]),[online,setOnline]=useState(true),[draft,setDraft]=useState<Draft|null>(null),[key,setKey]=useState(""),[pending,setPending]=useState<PartialRequest|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[editProducts,setEditProducts]=useState(false);
 const [step,setStep]=useState(0);
 const steps=["Aplicação","Produtos e observações","Revisão"];
 function move(next:number){
   setNotice("");setStep(next);
   document.getElementById("agro-daily-work")?.scrollTo(0,0);
 }
 useEffect(()=>{
  const refresh=()=>{
   const on=localStorage.getItem(K.view)==="execucao"&&Boolean(read(K.started,false));setActive(on);if(!on)return;
   const m=read<Mission|null>(K.mission,null);if(!m)return;
   setMission(m);setProgress(Number(read(K.progress,0))||0);setTanks(read<ApplicationRecord[]>(K.tanks,[]));
   const k=ownerKey(m.ordemServicoId||"");setKey(k);
  };
  const connectivity=()=>setOnline(navigator.onLine);refresh();connectivity();
  const timer=window.setInterval(refresh,700);window.addEventListener("online",connectivity);window.addEventListener("offline",connectivity);
  return()=>{clearInterval(timer);window.removeEventListener("online",connectivity);window.removeEventListener("offline",connectivity)};
 },[]);
 useEffect(()=>{if(!key||!mission)return;const restored=read<Draft>("dronegestor:dailyDraft:v1:"+key,emptyDraft(mission));setStep(0);setEditProducts(!restored.products.length);setDraft(restored);setPending(read("dronegestor:dailyPending:v1:"+key,null));setNotice("");},[key]); // draft is scoped to the authenticated device owner and OS
 function change(patch:Partial<Draft>){if(!draft||pending||busy)return;const next={...draft,...patch};setDraft(next);write("dronegestor:dailyDraft:v1:"+key,next);}
 const remaining=Math.max(0,round(Number(mission?.area||0)-progress)),areaDone=Number(mission?.area)>0&&remaining<=0.01;
 function clearDraft(){localStorage.removeItem("dronegestor:dailyDraft:v1:"+key);localStorage.removeItem("dronegestor:dailyPending:v1:"+key);}
 async function submitPartial(payload:PartialRequest){
  if(busy)return;setBusy(true);setNotice("");
  try{
   if(!navigator.onLine){setNotice("Registro protegido neste aparelho. Envie quando recuperar a conexão.");return;}
   const response=await fetch("/api/dronegestor/execucao-parcial",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
   const data=await response.json();if(!response.ok)throw new Error(data.error||"Não foi possível salvar o dia.");
   write(K.tanks,payload.state.tankRecords);write(K.progress,payload.state.progressHa);write(K.occurrences,payload.state.occurrences);
   const saved=read<Record<string,unknown>>(K.mission,{});
   write(K.mission,{...saved,climaCampoConfirmado:false,climaCampoMedidoEm:"",ventoCampoKmh:null,direcaoVentoCampo:"",temperaturaCampo:null,umidadeCampo:null});
   write(K.risk,false);
   for(const k of [K.calibration,K.checklist])write(k,Object.fromEntries(Object.keys(read<Record<string,boolean>>(k,{})).map(v=>[v,false])));
   write(K.started,false);write(K.paused,true);write(K.status,"parcial");clearDraft();leave();
  }catch(e){setNotice(e instanceof Error?e.message:"Falha ao salvar. O registro continua protegido neste aparelho.");}finally{setBusy(false);}
 }
 async function finish(records:ApplicationRecord[],area:number,occurrences:Occurrence[]){
  if(busy)return;setBusy(true);setNotice("");
  const ends=records.map(r=>r.daily?.endedAt||r.at).filter(v=>Number.isFinite(Date.parse(v))).sort((a,b)=>Date.parse(a)-Date.parse(b));
  const starts=[read<string>(K.startedAt,""),...records.flatMap(r=>r.daily?[r.daily.startedAt]:[])].filter(v=>Number.isFinite(Date.parse(v))).sort((a,b)=>Date.parse(a)-Date.parse(b));
  const end=records.some(r=>r.daily)?ends.at(-1)||new Date().toISOString():new Date().toISOString();
  const operationId=localStorage.getItem(K.operationId)||id();localStorage.setItem(K.operationId,operationId);
  const state=snapshotDroneLocalState({progressHa:area,tankRecords:records,occurrences,operationStarted:false,paused:false,missionStatus:"pendente_sync",startedAt:starts[0]||read(K.startedAt,""),endedAt:end} as any) as Record<string,unknown>;
  Object.assign(state,{concluida:true,concluidaNoDispositivoEm:new Date().toISOString(),operationId});
  const payload:PendingFinalization={operationId,pilotName,state,requestedAt:new Date().toISOString(),ordemServicoId:mission?.ordemServicoId};
  // Save the exact request before the network call; the existing sync queue can retry it.
  const queue=read<PendingFinalization[]>(K.queue,[]);if(!queue.some(i=>i.operationId===operationId))write(K.queue,[...queue,payload]);
  write(K.tanks,records);write(K.progress,area);write(K.occurrences,occurrences);write(K.endedAt,end);
  try{
   if(!navigator.onLine)throw new Error("Sem conexão.");
   const response=await fetch("/api/dronegestor/state",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({state,operationId,pilotName}),cache:"no-store"});
   const data=await response.json();if(!response.ok||data?.osConcluida!==true)throw new Error(data?.error||"Conclusão ainda não confirmada.");
   write(K.queue,read<PendingFinalization[]>(K.queue,[]).filter(i=>i.operationId!==operationId));localStorage.setItem(K.lastFinalized,operationId);
   write(K.started,false);write(K.paused,false);write(K.status,"finalizada");clearDraft();window.location.href="/apps/agrovoo/pacote-operacao?osId="+encodeURIComponent(mission?.ordemServicoId||"");
  }catch(e){
   write(K.started,false);write(K.paused,false);write(K.status,"pendente_sync");clearDraft();
   setNotice((e instanceof Error?e.message+" ":"")+"Registro protegido para sincronização.");window.setTimeout(()=>leave("relatorios"),1800);
  }finally{setBusy(false)}
 }
 async function saveDay(reviewOnly=false){
  if(!draft||!mission?.ordemServicoId||busy||pending)return;
  const area=Number(draft.area),volume=Number(draft.volume);
  if(!Number.isFinite(area)||area<=0||area>remaining+0.000001||!Number.isFinite(volume)||volume<=0){setNotice("Confira os hectares restantes e o volume real utilizado.");return;}
  const timing={date:draft.date,startedAt:dateTime(draft.date,draft.start),endedAt:dateTime(draft.date,draft.end),effectiveMinutes:effectiveMinutes(draft.hours)};
  const timingError=dailyTimingIssue(timing);
  if(timingError){setStep(0);setNotice(timingError);return}
  if(step===0){move(1);return}
  const record:ApplicationRecord={id:id(),at:new Date().toISOString(),areaHa:round(area),volumeL:round(volume,3),daily:{...timing,products:draft.products.map(p=>({nome:p.nome.trim(),dose:Number(p.dose),unidade:p.unidade}))}};
  const issue=dailyIssue(record);if(issue){setEditProducts(true);setNotice(issue);return;}
  const actual=round(progress+record.areaHa);
  if(actual>Number(mission.area)+0.000001){setNotice("A área informada ultrapassa o planejamento.");return;}

  const records=[...tanks,record],occurrences=read<Occurrence[]>(K.occurrences,[]);
  try{validateDailyRecords(records,actual);}catch(e){setStep(0);setNotice(e instanceof Error?e.message:"Confira os registros.");return;}
  if(reviewOnly||step!==2){move(2);return}
  if(!window.confirm("Salvar "+fmt(record.areaHa)+" ha e "+fmt(record.volumeL)+" L realmente aplicados, com os produtos e horários informados?"))return;
  if(draft.note.trim())occurrences.push({id:id(),at:record.daily!.endedAt,text:draft.note.trim(),categoria:"Registro diário",observacao:draft.note.trim()});
  if(actual>=Number(mission.area)-.01){await finish(records,actual,occurrences);return;}
  const payload:PartialRequest={osId:mission.ordemServicoId,requestId:id(),reason:"Fim do dia",justification:"Registro diário da aplicação",state:snapshotDroneLocalState({progressHa:actual,tankRecords:records,occurrences,startedAt:read(K.startedAt,"")}) as Record<string,unknown>};
  // A retry uses the same immutable request (including the ID).
  write("dronegestor:dailyPending:v1:"+key,payload);setPending(payload);await submitPartial(payload);
 }
 if(!active||!mission||!draft)return null;
 const disabled=busy||!!pending;
 const sarpasPending=!mission.sarpasConfirmado||!mission.sarpasComprovanteAnexado||mission.sarpasSituacao!=="autorizado";
 return <div id="agro-daily-work" className="fixed inset-0 z-[90] overflow-y-auto bg-slate-50 text-slate-950"><div className="mx-auto max-w-lg pb-8">
  <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b bg-white px-4 py-3"><h1 className="text-lg font-black">Trabalho do dia</h1><button type="button" disabled={busy} onClick={()=>leave()} className="rounded-lg border px-3 py-2 text-sm">Sair</button></header>
  <main className="grid gap-3 p-3 sm:p-4">
   <section className="rounded-xl border border-emerald-200 bg-white p-3"><p className="text-xs font-semibold text-emerald-700">{mission.ordemServicoNumero||"OS"} · {pilotName}</p><h2 className="mt-1 text-base font-bold break-words">{mission.clienteNome||mission.fazendaNome||"Cliente da OS"}</h2><p className="text-sm text-slate-600 break-words">{[mission.fazendaNome,mission.talhaoNome,mission.cultura].filter(Boolean).join(" · ")}</p><p className="mt-1 text-xs text-slate-600">{mission.drone}</p><p className="mt-2 text-sm"><b>{fmt(remaining)} ha restantes</b> · {fmt(progress)} de {fmt(Number(mission.area))} ha registrados</p></section>
   {sarpasPending&&<div className="flex gap-2 rounded-xl border border-amber-300 bg-amber-50 p-2 text-xs text-amber-950"><AlertTriangle size={17} className="shrink-0"/><span><b>{mission.sarpasSituacao==="negado"?"SARPAS negado":"SARPAS pendente"}.</b> Não decole sem autorização quando exigida. <a href="https://sarpas.decea.mil.br/" target="_blank" rel="noreferrer" className="font-bold underline">Abrir SARPAS</a></span></div>}
   {pending?<section className="grid gap-2 rounded-xl border bg-white p-4"><b>Registro do dia aguardando envio</b><p className="text-sm">Os dados estão protegidos neste aparelho. Não registre novamente.</p><button disabled={busy||!online} onClick={()=>void submitPartial(pending)} className="min-h-12 rounded-xl bg-emerald-700 font-bold text-white disabled:opacity-50">{busy?"Enviando…":"Enviar registro salvo"}</button></section>:areaDone?<section className="grid gap-2 rounded-xl border bg-white p-4"><b>Área já registrada: {fmt(progress)} ha</b><p className="text-sm">Confira o total e conclua a OS em campo.</p><button disabled={busy} onClick={()=>{if(window.confirm("Concluir os registros existentes?"))void finish(tanks,progress,read(K.occurrences,[]))}} className="min-h-12 rounded-xl bg-emerald-700 font-bold text-white">Concluir registro</button></section>:<section className="grid gap-3 rounded-xl border bg-white p-3">
    <div className="flex gap-1" aria-hidden>{steps.map((name,i)=><span key={name} className={"h-1.5 flex-1 rounded-full "+(i<=step?"bg-emerald-700":"bg-slate-100")}/>)}</div>
    <h2 aria-live="polite" className="text-lg font-black"><span className="text-sm text-emerald-700">{step+1} de 3 · </span>{steps[step]}</h2>
    {step===0&&<>
    <label className={label}>Data da aplicação<input type="date" max={applicationDate(new Date().toISOString())} value={draft.date} onChange={e=>change({date:e.target.value})} disabled={disabled} className={input}/></label>
    <div className="grid grid-cols-2 gap-2"><label className={label}>Área aplicada (ha)<input type="number" inputMode="decimal" min="0" step="any" max={remaining} value={draft.area} onChange={e=>change({area:e.target.value})} disabled={disabled} placeholder="0,00" className={input}/></label><label className={label}>Calda usada (L)<input type="number" inputMode="decimal" min="0" step="any" value={draft.volume} onChange={e=>change({volume:e.target.value})} disabled={disabled} placeholder="0,00" className={input}/></label></div>
    <div className="grid grid-cols-2 gap-2"><label className={label}>Início<input type="time" value={draft.start} onChange={e=>change({start:e.target.value})} className={input}/></label><label className={label}>Término<input type="time" value={draft.end} onChange={e=>change({end:e.target.value})} className={input}/></label></div>
    <label className={label}>Horas efetivas (sem pausas)<input value={draft.hours} onChange={e=>change({hours:e.target.value})} placeholder="Ex.: 02:30" maxLength={5} className={input}/></label>
    </>}
    {step===1&&<>
    <div className="border-t pt-2"><div className="flex items-center justify-between gap-2"><b className="text-sm">Produtos utilizados</b><button onClick={()=>setEditProducts(v=>!v)} className="text-sm font-bold text-emerald-700">{editProducts?"Fechar edição":"Alterar"}</button></div>
    {draft.products.map((p,i)=>editProducts?<div key={i} className="mt-2 grid gap-2 rounded-lg border p-2"><input aria-label="Nome do produto" value={p.nome} onChange={e=>change({products:draft.products.map((x,j)=>i===j?{...x,nome:e.target.value}:x)})} className={input}/><div className="grid grid-cols-2 gap-2"><input aria-label="Dose utilizada" type="number" step="any" min="0" value={p.dose||""} onChange={e=>change({products:draft.products.map((x,j)=>i===j?{...x,dose:Number(e.target.value)}:x)})} className={input}/><select aria-label="Unidade" value={p.unidade} onChange={e=>change({products:draft.products.map((x,j)=>i===j?{...x,unidade:e.target.value}:x)})} className={input}>{["mL/ha","L/ha","g/ha","kg/ha","mL/100L","g/100L"].map(u=><option key={u}>{u}</option>)}</select></div><button onClick={()=>change({products:draft.products.filter((_,j)=>j!==i)})} className="text-xs text-rose-700">Remover</button></div>:<p key={i} className="mt-1 text-sm break-words">{p.nome} · <b>{fmt(p.dose,3)} {p.unidade}</b></p>)}
    {editProducts&&<button onClick={()=>change({products:[...draft.products,{nome:"",dose:0,unidade:"mL/ha"}]})} className="mt-2 text-sm font-bold text-emerald-700">+ Produto utilizado</button>}
    </div>
    <details><summary className="cursor-pointer text-sm font-semibold text-slate-600">Ocorrência / observação (opcional)</summary><textarea rows={2} maxLength={1000} value={draft.note} onChange={e=>change({note:e.target.value})} placeholder="Se houve alguma ocorrência, registre aqui." className={input+" mt-2"}/></details>
    <button type="button" onClick={()=>{if(!openMap())setNotice("Mapa: anexe na documentação da OS.")}} className="flex items-center gap-2 text-sm font-semibold text-emerald-800"><MapPinned size={17}/>Anexar mapa / evidência</button>
    </>}
    {step===2&&<>
      <section className="grid gap-2 rounded-xl bg-emerald-50 p-3 text-sm break-words">
        <strong>{draft.date.split("-").reverse().join("/")} · {draft.start} às {draft.end}</strong>
        <p>Tempo efetivo · {draft.hours}</p>
        <p>Aplicação · {fmt(Number(draft.area),3)} ha · {fmt(Number(draft.volume),3)} L</p>
        {draft.products.map((p,i)=><p key={i}>{p.nome} · {fmt(p.dose,3)} {p.unidade}</p>)}
        {draft.note.trim()&&<p>{draft.note}</p>}
        <strong>{round(progress+round(Number(draft.area)))>=Number(mission.area)-.01?"Ao salvar, o trabalho em campo será concluído.":"Saldo após salvar · "+fmt(round(remaining-Number(draft.area)),3)+" ha"}</strong>
      </section>
    <button onClick={()=>void saveDay()} disabled={disabled} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 font-bold text-white disabled:opacity-50"><Check size={20}/>{busy?"Salvando…":"Salvar trabalho do dia"}</button>
    </>}
    {step<2&&<button type="button" disabled={disabled} onClick={()=>void saveDay(true)} className="min-h-12 rounded-xl bg-emerald-700 font-bold text-white">{step===0?"Continuar":"Revisar registro"}</button>}
    {step>0&&<button type="button" disabled={disabled} onClick={()=>move(step-1)} className="min-h-12 rounded-xl border border-emerald-700 font-bold text-emerald-800">Voltar</button>}
   </section>}
   {notice&&<p role="alert" className="rounded-xl border bg-white p-3 text-sm font-semibold">{notice}</p>}
   <p className="flex items-center gap-1 text-xs text-slate-500">{online?<Wifi size={15}/>:<CloudOff size={15}/>} {online?"Conectado":"Sem internet — dados mantidos no aparelho"}</p>
  </main></div></div>;
}
