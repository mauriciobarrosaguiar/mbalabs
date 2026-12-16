"use client";
import Link from "next/link";
import { useState } from "react";
import { CalendarDays, ChevronRight, RefreshCw } from "lucide-react";
import { AgroDocCard, AgroDocEmpty, ROOT, useAgroData } from "../AgroDocUi";
type Order = { entityId: string; data: { numero?: string; status?: string; dataPrevista?: string; fazendaNome?: string; talhaoNome?: string; cultura?: string; areaHa?: number } };
const active = new Set(["aberta","preparacao","em_preparacao","em_execucao","suspensa"]);
const labels: Record<string,string> = { aberta:"Aberta", preparacao:"Em preparação", em_preparacao:"Em preparação", em_execucao:"Em campo", suspensa:"Suspensa" };
export function DroneAgenda({canManage}:{canManage:boolean}) {
  const {data,error,refresh} = useAgroData<{items:Order[]}>("/api/dronegestor/cadastros?type=os");
  const [day,setDay] = useState("");
  const today = new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Araguaina",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const orders = [...new Map((data?.items??[]).map(item=>[item.entityId,item])).values()].filter(item=>active.has(item.data.status??"aberta") && item.data.dataPrevista && (!day || item.data.dataPrevista.slice(0,10)===day)).sort((a,b)=>String(a.data.dataPrevista).localeCompare(String(b.data.dataPrevista)));
  return <main className="mx-auto grid max-w-3xl gap-3">
    <h1 className="text-2xl font-black">Agenda</h1>
    <AgroDocCard title="Operações agendadas" icon={CalendarDays} action={<button type="button" onClick={refresh} aria-label="Atualizar agenda"><RefreshCw size={18}/></button>}>
      <div className="mb-3 flex flex-wrap items-end gap-2"><label className="grid flex-1 gap-1 text-sm font-bold">Data<input type="date" className="min-h-11 rounded-lg border px-2" value={day} onChange={event=>setDay(event.target.value)}/></label><button type="button" className="agro-button" onClick={()=>setDay(today)}>Hoje</button><button type="button" className="agro-button" onClick={()=>setDay("")}>Todas</button></div>
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : !data ? <AgroDocEmpty>Carregando...</AgroDocEmpty> : !orders.length ? <AgroDocEmpty>Nenhuma OS agendada.</AgroDocEmpty> : orders.map(({entityId,data:d})=><Link key={entityId} className="agro-row" href={canManage?ROOT+"/gestao/planejamento?osId="+encodeURIComponent(entityId):ROOT+"/gestao?osId="+encodeURIComponent(entityId)}><CalendarDays/><div><b>{d.fazendaNome||d.numero||"OS"}{d.talhaoNome?" · "+d.talhaoNome:""}</b><small>{[d.dataPrevista?.slice(0,10).split("-").reverse().join("/"),d.numero,d.cultura,d.areaHa!=null?Number(d.areaHa).toLocaleString("pt-BR")+" ha":"",labels[d.status??"aberta"]].filter(Boolean).join(" · ")}</small></div><ChevronRight size={18}/></Link>)}
    </AgroDocCard>
  </main>;
}
