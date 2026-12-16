"use client";
import Link from "next/link";
import { useState } from "react";
import { Download, Printer, RefreshCw, ClipboardCheck } from "lucide-react";
import { AgroDocCard, AgroDocError, AgroDocEmpty, AgroDocStatus, useAgroData, ROOT, currentAgroMonth } from "../AgroDocUi";
import { OfficialMapTemplateManager } from "./OfficialMapTemplateManager";

type Summary = {
  dataAplicacao?: string; finalizadaEm?: string; municipio?: string; uf?: string;
  registroAnac?: string; cultura?: string; areaHa?: number; areaConcluidaHa?: number;
  totalCaldaRealL?: number; volumeLHa?: number; horasEfetivas?: string;
  produtos?: { nome: string; dose: number; unidade: string }[];
  ordemServicoNumero?: string;
};
type Review = { status: string; horasAplicacao?: string; classe?: string; tipoServico?: string; tipoAeronave?: string };
type Item = { id: string; summary: Summary; review: Review | null };
function fmt(value: number | undefined, max = 2) {
  return value == null || !Number.isFinite(value) ? "—" : value.toLocaleString("pt-BR", { maximumFractionDigits: max });
}
function rate(s: Summary) {
  const area = s.areaConcluidaHa ?? s.areaHa ?? 0;
  return area > 0 && s.totalCaldaRealL != null && s.totalCaldaRealL > 0 ? s.totalCaldaRealL / area : s.volumeLHa;
}
function applicationDay(s: Summary) {
  if (s.dataAplicacao) return s.dataAplicacao.split("-").reverse().join("/");
  if (s.finalizadaEm && Number.isFinite(Date.parse(s.finalizadaEm))) return new Date(s.finalizadaEm).toLocaleDateString("pt-BR", {timeZone:"America/Araguaina"});
  return "—";
}
const columns = ["Data / OS","Município / UF","Aeronave / prefixo","Horas efetivas","Cultura / serviço","Classe","Área (ha)","Produto / dose","Volume (L/ha)","Conferência"];

export function AgroDocReports({ initialMonth }: { initialMonth?: string }) {
  const [month,setMonth] = useState(initialMonth || currentAgroMonth());
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const reviews=useAgroData<{month:string;items:Item[]}>("/api/dronegestor/conferencia?month="+month);
  const model=useAgroData<{model:{fileName:string;uploadedAt:string}|null}>("/api/dronegestor/relatorio-mensal/modelo-oficial");
  const profile=useAgroData<{profile:{operadorNome?:string;registroMapa?:string;rtNome?:string;processoSei?:string}}>("/api/dronegestor/perfil-operacional");
  const monthData=reviews.data?.month===month ? reviews.data : null;
  const items=monthData?.items || [];
  const pending=items.filter(x=>x.review?.status!=="aprovado" || x.summary.produtos?.length!==1 || !x.review?.horasAplicacao);
  const pendingIds=new Set(pending.map(x=>x.id));
  const approved=items.length-pending.length;
  const hasProfile=Boolean(profile.data?.profile?.operadorNome && profile.data?.profile?.registroMapa);
  const ready=Boolean(monthData && model.data?.model && hasProfile && !pending.length && month.startsWith("2026-") && !reviews.error && !model.error && !profile.error);
  const area=items.reduce((sum,x)=>sum+(x.summary.areaConcluidaHa ?? x.summary.areaHa ?? 0),0);
  async function download(){
    setBusy(true);setError("");
    try{
      const response=await fetch("/api/dronegestor/relatorio-mensal/xlsx?month="+encodeURIComponent(month),{cache:"no-store"});
      if(!response.ok){const result=await response.json();throw new Error(result.error||"Exportação bloqueada.");}
      if(response.headers.get("X-DroneGestor-Modelo")!=="oficial-2026-validado")throw new Error("Arquivo não identificado como modelo oficial validado.");
      const url=URL.createObjectURL(await response.blob()),a=document.createElement("a");
      a.href=url;a.download="relatorio-MAPA-oficial-2026-"+month+".xlsx";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(e){setError(e instanceof Error?e.message:"Falha ao exportar.");}finally{setBusy(false);}
  }
  function refresh(){setError("");reviews.refresh();model.refresh();profile.refresh();}
  return <section className="agro-mapa-report min-w-0 space-y-4">
    <div className="no-print">
      <h1 className="text-2xl font-black text-slate-950">Relatórios MAPA</h1>
      <p className="mt-1 text-sm text-slate-600">Conferência e exportação da competência.</p>
    </div>
    <div className="agro-toolbar agro-toolbar-reports no-print">
      <label className="agro-date-label agro-report-month">Competência<input type="month" aria-label="Competência do relatório" value={month} onChange={e=>{if(e.target.value){setMonth(e.target.value);setError("");}}}/></label>
      <button className="agro-button" onClick={refresh}><RefreshCw size={17}/> Atualizar</button>
      <Link className="agro-button" href={ROOT+"/conferencia?month="+month}><ClipboardCheck size={17}/> Conferir</Link>
      <button className="agro-button" disabled={!monthData || Boolean(reviews.error)} onClick={()=>window.print()}><Printer size={17}/> Imprimir / PDF</button>
      <button className="agro-button agro-button-primary" disabled={!ready||busy} onClick={()=>void download()}><Download size={17}/>{busy?"Gerando...":"Baixar XLSX oficial"}</button>
    </div>
    <AgroDocError error={error||reviews.error||model.error||profile.error}/>
    <div className="no-print grid grid-cols-2 gap-2 sm:grid-cols-4">
      {[[ "Registros", monthData?items.length:"—" ],["Conferidos",monthData?approved:"—"],["Pendentes",monthData?pending.length:"—"],["Área (ha)",monthData?fmt(area):"—"]].map(([label,value])=><div key={label} className="rounded-xl border border-slate-200 bg-white p-3"><small className="text-xs text-slate-600">{label}</small><strong className="block text-xl text-emerald-900">{value}</strong></div>)}
    </div>
    <div className="no-print rounded-xl border border-slate-200 bg-white p-3 text-sm">
      <strong>{ready?"Competência pronta para exportação":"Situação da exportação"}</strong>
      {!month.startsWith("2026-")&&<p>O modelo cadastrado atende ao ano de 2026.</p>}
      {pending.length>0&&<p>{pending.length} registro(s) aguardando conferência.</p>}
      {profile.data&&!hasProfile&&<p><Link className="underline" href={ROOT+"/perfil-operacional"}>Completar perfil operacional</Link></p>}
      {model.data&&!model.data.model&&<p>Cadastre o modelo oficial abaixo.</p>}
      <p className="text-xs text-slate-600">O XLSX passa por validação no servidor. A impressão é uma conferência interna, não um protocolo de envio ao MAPA.</p>
      <a href="https://www.gov.br/agricultura/pt-br/assuntos/insumos-agropecuarios/aviacao-agricola/relatorios-mensais/relatorios-mensais" target="_blank" rel="noreferrer" className="text-xs font-bold underline">Orientações oficiais do MAPA</a>
    </div>
    <div className="agro-print-heading">
      <h1 className="text-xl font-bold">Agrovoo — Conferência mensal de operações</h1>
      <p>Competência: {month} · Documento interno, não substitui o XLSX oficial nem protocolo.</p>
    </div>
    <AgroDocCard title="Registros da competência">
      <p className="mb-3 text-sm text-slate-600">{profile.data?.profile?.operadorNome || "Operador não informado"} · Registro MAPA: {profile.data?.profile?.registroMapa || "—"} · {month}</p>
      {profile.data?.profile?.rtNome&&<p className="mb-3 text-sm">RT: {profile.data.profile.rtNome}</p>}
      {!monthData&&!reviews.error&&<AgroDocEmpty>Carregando registros...</AgroDocEmpty>}
      {monthData&&items.length===0&&<AgroDocEmpty>Nenhum registro de aplicação nesta competência.</AgroDocEmpty>}
      {items.length>0&&<div className="agro-table-scroll"><table className="agro-table agro-report-table"><thead><tr>{columns.map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>
        {items.map(item=>{
          const s=item.summary,r=item.review;
          const valid=!pendingIds.has(item.id);
          const cells=[<>{applicationDay(s)}<br/>{s.ordemServicoNumero||"—"}</>,[s.municipio,s.uf].filter(Boolean).join(" / ")||"—",[r?.tipoAeronave,s.registroAnac].filter(Boolean).join(" / ")||"—",r?.horasAplicacao||s.horasEfetivas||"—",[s.cultura,r?.tipoServico].filter(Boolean).join(" / ")||"—",r?.classe||"—",fmt(s.areaConcluidaHa??s.areaHa),s.produtos?.length?<ul>{s.produtos.map((p,i)=><li key={i}>{p.nome} — {fmt(p.dose)} {p.unidade}</li>)}</ul>:"—",fmt(rate(s)),<AgroDocStatus tone={valid?"good":"warn"}>{valid?"Conferido":"Pendente"}</AgroDocStatus>];
          return <tr key={item.id}>{cells.map((cell,i)=><td key={columns[i]} data-label={columns[i]}>{cell}</td>)}</tr>;
        })}
      </tbody></table></div>}
    </AgroDocCard>
    <details className="no-print rounded-xl border border-slate-200 bg-white p-3"><summary className="cursor-pointer font-bold">Modelo oficial XLSX {model.data?.model?"· cadastrado":""}</summary><OfficialMapTemplateManager onModelChanged={()=>model.refresh()}/></details>
  </section>;
}
