import Link from "next/link";
import {Users,UserRoundPlus,CalendarClock,CalendarCheck,DollarSign,GraduationCap,TrendingUp,Wallet,Clock,CheckCircle2} from "lucide-react";
import { requireTrainingAdmin } from "./access";
import { ledger, leadPriority, activeLead, type Receipt } from "./operations";
import { money } from "./payment-plan";
import s from "./admin.module.css";
type Filter = { city?: string; group?: string; from?: string; to?: string };
export default async function TrainingOverview({
  filter,
  today,
}: {
  filter: Filter;
  today: string;
}) {
  const { db } = await requireTrainingAdmin();
  const [classes, leads, enrollments, receipts, services] = await Promise.all([
    db
      .from("mba_training_sessions")
      .select("id,title,starts_on,ends_on,capacity,city")
      .is("cancelled_at", null)
      .order("starts_on"),
    db
      .from("mba_training_leads")
      .select("id,name,stage,created_at,city,session_id,follow_up"),
    db
      .from("mba_training_enrollments")
      .select(
        "id,session_id,student_id,seat,entry_cents,entry_due_on,payment_due_on,payment_installments,payment_method,agreed_price_cents,payment_plan_version",
      ),
    db
      .from("mba_training_receipts")
      .select(
        "id,enrollment_id,amount,paid_on,kind,method,gross,fee,actual_fee,cleared_on,reversed_by",
      ),
    db.from("mba_agro_service_leads").select("id,name,stage,created_at,city,follow_up,offer"),
  ]);
  if (
    classes.error ||
    leads.error ||
    enrollments.error ||
    receipts.error ||
    [classes, leads, enrollments, receipts].some(
      (v) => (v.data?.length ?? 0) >= 1000,
    )
  )
    return (
      <p role="alert">
        Indicadores indisponíveis. A consulta precisa ser completa para calcular
        os totais.
      </p>
    );
  const within = (v: string) =>
    (!filter.from || v >= filter.from) && (!filter.to || v <= filter.to);
  const groups = classes.data.filter(
    (c) =>
      (!filter.city || c.city === filter.city) &&
      (!filter.group || c.id === filter.group) &&
      within(c.starts_on),
  );
  const ids = new Set(groups.map((c) => c.id));
  const contacts = leads.data.filter((l) =>
    l.session_id
      ? ids.has(l.session_id)
      : !filter.group &&
        (!filter.city || filter.city === l.city) &&
        within(
          new Date(l.created_at).toLocaleDateString("en-CA", {
            timeZone: "America/Araguaina",
          }),
        ),
  );
  const active = enrollments.data.filter(
    (e) => ids.has(e.session_id) && e.seat !== "cancelada",
  );
  const reserved = active.filter((e) => e.seat !== "pendente");
  const plans = active
    .filter((e) => e.payment_plan_version === 1)
    .map((e) =>
      ledger(
        receipts.data.filter((r) => r.enrollment_id === e.id) as Receipt[],
        e.agreed_price_cents,
        e.entry_cents,
        e.payment_due_on,
        e.entry_due_on,
        e.seat,
        today,
        e.payment_installments,
        e.payment_method,
      ),
    );
  const sum = (key: "paid" | "cash" | "balance") =>
    plans.reduce((n, p) => n + p[key], 0);
  const count = (k: string) => contacts.filter((l) => l.stage === k).length;
  const now = new Date().getTime();
  const late = contacts.filter(
    (l) =>
      !["convertido", "perdido"].includes(l.stage) &&
      l.follow_up &&
      Date.parse(l.follow_up) < now,
  ).length;
  const cities = Array.from(
    new Set([...classes.data, ...leads.data, ...(services.data??[])].map((v) => v.city)),
  ).sort();
  const upcoming = groups.filter((c) => c.starts_on >= today);
  const dueToday=contacts.filter(l=>leadPriority(l,now,today)===1);
  const lateRows=contacts.filter(l=>activeLead(l)&&l.follow_up&&Date.parse(l.follow_up)<now);
  const serviceRows=(services.data??[]).filter(l=>!filter.group&&(!filter.city||filter.city===l.city)&&within(new Date(l.created_at).toLocaleDateString("en-CA",{timeZone:"America/Araguaina"})));
  const servicesReady=!services.error&&(services.data?.length??0)<1000;
  const serviceLate=serviceRows.filter(l=>leadPriority(l,now,today)===0).length;
  const serviceToday=serviceRows.filter(l=>leadPriority(l,now,today)===1).length;
  const overdue=plans.reduce((n,p)=>n+p.overdue,0);
  const receivable=plans.reduce((n,p)=>n+(p.review?0:p.balance),0);
  const groupsMetrics=[
   {title:"Comercial",items:[
    ["Novos leads",count("novo"),"crm&stage=novo",UserRoundPlus,"blue"],
    ["Em negociação",count("negociacao"),"crm&stage=negociacao",Users,"green"],
    ["Aguardando pagamento",count("aguardando"),"crm&stage=aguardando",Clock,"gold"],
    ["Conversão",contacts.length?((count("convertido")*100)/contacts.length).toFixed(1).replace(".",",")+"%":"—","crm",TrendingUp,"green"],
    ["Leads de serviços",servicesReady?serviceRows.length:"—","servicos-crm",Users,"green"],
   ]},
   {title:"Gestão de treinamentos",items:[
    ["Alunos matriculados",new Set(active.map(e=>e.student_id)).size,"matriculas",GraduationCap,"green"],
    ["Vagas reservadas",reserved.length,"agenda",CheckCircle2,"green"],
    ["Próximas turmas",upcoming.length,"agenda",CalendarCheck,"blue"],
   ]},
   {title:"Financeiro",items:[
    ["Contratado",money(sum("paid")+sum("balance")),"caixa",DollarSign,"green"],
    ["Abatido",money(sum("paid")),"caixa",Wallet,"green"],
    ["Caixa líquido",money(sum("cash")),"caixa",DollarSign,"green"],
    ["A receber",money(receivable),"caixa",Wallet,"gold"],
    ["Saldo vencido",money(overdue),"caixa",CalendarClock,"red"],
    ["Matrículas em atraso",plans.filter(p=>p.late).length,"caixa",Users,"red"],
   ]},
  ] as const;
  return (
    <section className={s.overviewStack}>
      <div className={s.urgentGrid}>
        <Link href="?tab=crm&priority=0" className={s.urgentCard} data-tone="red"><CalendarClock size={20}/><div><small>Retornos atrasados · cursos</small><strong>{late}</strong></div></Link>
        <Link href="?tab=crm&priority=1" className={s.urgentCard} data-tone="gold"><CalendarCheck size={20}/><div><small>Retornos hoje · cursos</small><strong>{dueToday.length}</strong></div></Link>
        <Link href="?tab=servicos-crm" className={s.urgentCard} data-tone="gold"><Clock size={20}/><div><small>Serviços · retornos atrasados / hoje</small><strong>{servicesReady?serviceLate+" / "+serviceToday:"—"}</strong></div></Link>
        <Link href="?tab=caixa" className={s.urgentCard} data-tone="red"><Wallet size={20}/><div><small>Pagamentos pendentes</small><strong>{money(receivable)}</strong></div></Link>
      </div>
      <details className={s.card+" "+s.overviewFilters} open={Boolean(filter.city||filter.group||filter.from||filter.to)||undefined}><summary>Filtros de indicadores</summary>
      <form className={s.form+" "+s.compactFilters}>
        <input type="hidden" name="tab" value="inicio" />
        <label>
          Cidade
          <select name="city" defaultValue={filter.city}>
            <option value="">Todas</option>
            {cities.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Turma
          <select name="group" defaultValue={filter.group}>
            <option value="">Todas</option>
            {classes.data.map((c) => (
              <option key={c.id} value={c.id}>
                {c.city} · {c.starts_on.split("-").reverse().join("/")}
              </option>
            ))}
          </select>
        </label>
        <label>
          Início de
          <input name="from" type="date" defaultValue={filter.from} />
        </label>
        <label>
          Até
          <input name="to" type="date" defaultValue={filter.to} />
        </label>
        <div className={s.crmFilterActions}><button>Filtrar</button><Link className={s.clearFilters} href="?tab=inicio">Limpar</Link></div>
      </form>
      <small className={s.overviewNotice}>
        Período por início da turma ou cadastro do lead sem turma. Valores
        acumulados das matrículas ativas.
      </small>
      </details>
      {groupsMetrics.map(({title,items})=><section key={title} className={s.overviewGroup}><h2>{title}</h2><div className={s.metrics}>{items.map(([label,value,tab,Icon,tone])=><Link className={s.metricCard} key={label} href={"?tab="+tab}><span className={s.metricIcon} data-tone={tone}><Icon size={18}/></span><span>{label}</span><b>{value}</b></Link>)}</div></section>)}
      <section className={s.card}><h2>Tarefas do dia</h2>{[...lateRows,...dueToday].slice(0,8).map(l=><div key={l.id} className={s.taskRow}><span><strong>{l.name}</strong><small>{l.city} · {l.follow_up?new Date(l.follow_up).toLocaleString("pt-BR",{timeZone:"America/Araguaina",dateStyle:"short",timeStyle:"short"}):""}</small></span><Link href={"?tab=crm&q="+encodeURIComponent(l.name)}>Abrir lead</Link></div>)}{!lateRows.length&&!dueToday.length&&<p>Nenhum retorno de curso pendente hoje.</p>}{servicesReady&&serviceLate+serviceToday>0&&<Link href="?tab=servicos-crm">Ver {serviceLate+serviceToday} retorno(s) de serviços</Link>}</section>
      {plans.some((p) => p.review) && (
        <p>
          Há matrículas antigas sem histórico de pagamentos.{" "}
          <Link href="?tab=caixa">Conferir no caixa</Link> antes de cobrar.
          Esses saldos ficam fora dos valores a receber e vencidos.
        </p>
      )}
      {active.length > plans.length && (
        <p>
          {active.length - plans.length} matrícula(s) sem condições confirmadas
          fora dos totais financeiros.
        </p>
      )}
      {<section className={s.card}><div className={s.sectionHeading}><h2>Próximas turmas</h2><Link href="?tab=agenda">Ver agenda</Link></div>{!upcoming.length&&<p>Nenhuma turma futura para o filtro.</p>}<div className={s.groupCards}>{upcoming.slice(0, 6).map((c) => (
        <article className={s.record} key={c.id}>
          {c.starts_on.split("-").reverse().join("/")} · {c.city} ·{" "}
          {c.capacity - reserved.filter((e) => e.session_id === c.id).length}{" "}
          vagas livres ·{" "}
          {
            contacts.filter(
              (l) =>
                l.session_id === c.id &&
                !["convertido", "perdido"].includes(l.stage),
            ).length
          }{" "}
          interessados
        </article>
      ))}</div></section>}
    </section>
  );
}