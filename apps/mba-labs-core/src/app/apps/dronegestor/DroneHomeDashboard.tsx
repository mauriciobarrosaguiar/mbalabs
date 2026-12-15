"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CalendarDays, Calculator, ClipboardCheck, FileText, Folder, Map as MapIcon, ShieldCheck, TriangleAlert, ChevronRight, Plus, RefreshCw, CloudSun, Users, Wallet } from "lucide-react";
import { AgroDocDroneIcon as Drone } from "./AgroDocDroneIcon";
import { AgroDocCard, AgroDocKpiCard, AgroDocError, AgroDocEmpty, useAgroData, currentAgroMonth, ROOT } from "./AgroDocUi";

type History = { items?: { id: string; created_at: string; detalhes?: { summary?: { finalizadaEm?: string; areaConcluidaHa?: number; areaHa?: number } } }[] };
type Diagnostic = { diagnostico?: { checklist?: Record<string, { status: string; validade?: string }> } };
type Orders = { items?: { entityId: string; data?: { status?: string; numero?: string; clienteNome?: string; fazendaNome?: string; dataPrevista?: string; areaHa?: number } }[] };
type Corrections = { items?: { id: string; ordemServicoNumero: string; motivo: string }[] };
type State = { state?: { weather?: { temperature?: number; windSpeed?: number; capturedAt?: string } } };
const active = new Set(["aberta", "preparacao", "em_preparacao", "em_execucao", "suspensa"]);
const label: Record<string, string> = { aberta: "Agendada / aberta", preparacao: "Em preparação", em_preparacao: "Em preparação", em_execucao: "Em campo", suspensa: "Suspensa", campo_concluido: "Aguardando conferência" };
const formatArea = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(n);

export function DroneHomeDashboard({ userName, canManage }: { userName: string; canManage: boolean }) {
  const orders = useAgroData<Orders>("/api/dronegestor/cadastros?type=os");
  const history = useAgroData<History>("/api/dronegestor/state?history=1&limit=500");
  const diagnostic = useAgroData<Diagnostic>("/api/dronegestor/diagnostico");
  const corrections = useAgroData<Corrections>("/api/dronegestor/minhas-pendencias");
  const weather = useAgroData<State>("/api/dronegestor/state");
  const [clock, setClock] = useState(() => Date.now());
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update(); window.addEventListener("online", update); window.addEventListener("offline", update);
    const timer = window.setInterval(() => setClock(Date.now()), 60000);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); window.clearInterval(timer); };
  }, []);
  const uniqueOrders = [...new Map((orders.data?.items ?? []).map(item => [item.entityId, item])).values()];
  const activeOrders = uniqueOrders.filter(item => active.has(item.data?.status ?? ""));
  const scheduled = activeOrders.filter(item => item.data?.dataPrevista).sort((a,b) => String(a.data?.dataPrevista).localeCompare(String(b.data?.dataPrevista)));
  const month = currentAgroMonth();
  const dateFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Araguaina", year: "numeric", month: "2-digit" });
  const monthHistory = [...new Map((history.data?.items ?? []).map(item => [item.id,item])).values()].filter(item => {
    const ts = new Date(item.detalhes?.summary?.finalizadaEm || item.created_at);
    if (!Number.isFinite(ts.getTime())) return false;
    const parts = dateFormatter.formatToParts(ts);
    return parts.find(p=>p.type==="year")?.value + "-" + parts.find(p=>p.type==="month")?.value === month;
  });
  const applied = monthHistory.reduce((sum,item) => {
    const n = Number(item.detalhes?.summary?.areaConcluidaHa);
    return sum + (Number.isFinite(n) && n >= 0 ? n : 0);
  },0);
  const allAreasRecorded = monthHistory.every(item=>item.detalhes?.summary?.areaConcluidaHa!=null && Number.isFinite(Number(item.detalhes.summary.areaConcluidaHa)));
  const pending = Object.values(diagnostic.data?.diagnostico?.checklist ?? {}).filter(item=>!["concluido","nao_aplica"].includes(item.status)).length;
  const w = weather.data?.state?.weather;
  const captured = w?.capturedAt ? Date.parse(w.capturedAt) : NaN;
  const fresh = Number.isFinite(captured) && captured<=clock && clock-captured<30*60*1000;
  const links = [
    { title: "Operações", note: "Ordens de serviço e andamento", path: "gestao", icon: ClipboardCheck },
    { title: "Modo campo", note: "Preparar e registrar a aplicação", path: "campo", icon: Drone },
    { title: "Calculadoras", note: "Calda e ferramentas de campo", path: "ferramentas", icon: Calculator },
    ...(canManage ? [{ title: "Clientes e áreas", note: "Fazendas, talhões e cadastros", path: "cadastros", icon: Users }] : []),
    { title: "Histórico", note: "Aplicações e comprovantes", path: "historico", icon: Folder },
    { title: "Documentos", note: "Arquivos e evidências", path: "documentos", icon: FileText },
    ...(canManage ? [{ title: "Relatórios MAPA", note: "Conferência e exportação", path: "relatorio-mensal", icon: MapIcon }] : []),
    ...(canManage ? [{ title: "Precificação", note: "Custo por hectare, margem e equilíbrio", path: "ferramentas?ferramenta=custos", icon: Wallet }] : [])
  ];
  return <main className="mx-auto grid w-full max-w-7xl gap-5 px-3 py-5 sm:px-6">
    <header className="rounded-2xl bg-emerald-950 p-5 text-white sm:p-7">
      <p className="text-sm font-semibold text-emerald-200">Agrovoo · {canManage ? "Gestão" : "Minha operação"}</p>
      <h1 className="mt-2 text-3xl font-black">Olá, {userName.split(" ")[0]}!</h1>
      <p className="mt-2 text-sm text-emerald-100">{canManage ? "Acompanhe sua equipe, seus serviços e o que precisa de atenção." : "Veja suas missões e continue o trabalho de campo."}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Link className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-4 font-bold text-emerald-950 no-underline" href={ROOT+"/gestao"}><Plus size={19}/>{canManage ? "Nova OS" : "Minhas operações"}</Link>
        <Link className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-emerald-400/50 px-4 font-bold text-white no-underline" href={ROOT+"/campo"}><Drone size={19}/>Modo campo</Link>
      </div>
    </header>
    {!online && <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Sem conexão. Verifique a sincronização antes de sair do modo campo.</p>}
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-black">Resumo operacional</h2><button type="button" className="inline-flex min-h-10 items-center gap-2 rounded-xl border bg-white px-3 text-sm font-bold" onClick={()=>{orders.refresh();history.refresh();diagnostic.refresh();corrections.refresh();weather.refresh();}}><RefreshCw size={16}/>Atualizar</button></div>
    <div className="agro-compact-grid grid grid-cols-2 gap-3 sm:grid-cols-4">
      <AgroDocKpiCard icon={ClipboardCheck} title="OS ativas" value={orders.data ? activeOrders.length : "—"} href={ROOT+"/gestao"}/>
      <AgroDocKpiCard icon={Drone} title="Em campo" value={orders.data ? activeOrders.filter(item=>item.data?.status==="em_execucao").length : "—"} href={ROOT+"/gestao"}/>
      <AgroDocKpiCard icon={Folder} title="Concluídas no mês" value={history.data ? monthHistory.length : "—"} note="Histórico disponível: até 500" href={ROOT+"/historico"}/>
      <AgroDocKpiCard icon={MapIcon} title="Área aplicada no mês" value={history.data && allAreasRecorded ? formatArea(applied)+" ha" : "—"} note={history.data && !allAreasRecorded ? "Área real não registrada em todas as aplicações" : "Área real registrada"} href={ROOT+"/historico"}/>
    </div>
    <AgroDocError error={orders.error || history.error || diagnostic.error || corrections.error || weather.error}/>
    <AgroDocCard title="Acesso rápido" icon={ClipboardCheck}>
      <div className="agro-compact-grid grid grid-cols-2 gap-3 lg:grid-cols-4">{links.map(({title,note,path,icon:Icon})=><Link key={path} href={ROOT+"/"+path} className="flex min-h-28 flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 text-slate-900 no-underline hover:border-emerald-600"><Icon size={23} className="text-emerald-700"/><b>{title}</b><span className="text-xs leading-relaxed text-slate-600">{note}</span></Link>)}</div>
    </AgroDocCard>
    <div className="grid gap-4 lg:grid-cols-2">
      <AgroDocCard title="Agenda de operações" icon={CalendarDays} action={<Link href={ROOT+"/gestao"}>Ver todas</Link>}>
        {!orders.data ? <AgroDocEmpty>{orders.error || "Carregando operações..."}</AgroDocEmpty> : scheduled.length ? scheduled.slice(0,5).map(item=><Link key={item.entityId} href={ROOT+"/gestao"} className="agro-row"><CalendarDays/><div><b>{item.data?.fazendaNome || item.data?.clienteNome || item.data?.numero || "Ordem de serviço"}</b><small>{[item.data?.dataPrevista, item.data?.areaHa!=null ? formatArea(Number(item.data.areaHa))+" ha" : "", label[item.data?.status ?? ""]].filter(Boolean).join(" · ")}</small></div><ChevronRight/></Link>) : <AgroDocEmpty>Nenhuma OS ativa com data prevista.</AgroDocEmpty>}
      </AgroDocCard>
      <AgroDocCard title="Atenção antes de voar" icon={ShieldCheck}>
        <Link className="agro-row" href={ROOT+"/diagnostico"}><TriangleAlert/><div><b>Regularização e documentos</b><small>{diagnostic.data ? pending+" itens para conferir" : "Consultar requisitos"}</small></div><ChevronRight/></Link>
        <Link className="agro-row" href={ROOT+"/fichas"}><ClipboardCheck/><div><b>Correções pendentes</b><small>{corrections.data ? (corrections.data.items?.length ?? 0)+" registros" : "Consultar pendências"}</small></div><ChevronRight/></Link>
        <div className="agro-row"><CloudSun/><div><b>Condições meteorológicas</b><small>{fresh ? (w?.temperature ?? "—")+" °C · "+(w?.windSpeed ?? "—")+" km/h · Confirme no local" : "Sem dados recentes; confirme no local."}</small></div></div>
      </AgroDocCard>
    </div>
  </main>;
}
