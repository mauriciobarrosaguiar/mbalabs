import Link from "next/link";
import {Users,UserRoundPlus,CalendarClock,CalendarCheck,DollarSign,GraduationCap,TrendingUp,Wallet,Clock,CheckCircle2} from "lucide-react";
import { requireTrainingAdmin } from "./access";
import { ledger, type Receipt } from "./operations";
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
  const [classes, leads, enrollments, receipts] = await Promise.all([
    db
      .from("mba_training_sessions")
      .select("id,title,starts_on,ends_on,capacity,city")
      .is("cancelled_at", null)
      .order("starts_on"),
    db
      .from("mba_training_leads")
      .select("id,stage,created_at,city,session_id,follow_up"),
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
    new Set([...classes.data, ...leads.data].map((v) => v.city)),
  ).sort();
  const upcoming = groups.filter((c) => c.starts_on >= today);
  return (
    <section className={s.card}>
      <h2>Comercial e matrículas</h2>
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
      <div className={s.metrics}>
        {[
          ["Novos", count("novo"), "crm"],
          ["Em negociação", count("negociacao"), "crm"],
          ["Aguardando pagamento", count("aguardando"), "crm"],
          ["Retornos atrasados", late, "crm"],
          [
            "Conversão",
            contacts.length
              ? ((count("convertido") * 100) / contacts.length)
                  .toFixed(1)
                  .replace(".", ",") + "%"
              : "—",
            "crm",
          ],
          [
            "Alunos matriculados",
            new Set(active.map((e) => e.student_id)).size,
            "matriculas",
          ],
          ["Vagas reservadas", reserved.length, "agenda"],
          ["Próximas turmas", upcoming.length, "agenda"],
          ["Contratado", money(sum("paid") + sum("balance")), "caixa"],
          ["Abatido", money(sum("paid")), "caixa"],
          ["Caixa líquido", money(sum("cash")), "caixa"],
          [
            "A receber",
            money(plans.reduce((n, p) => n + (p.review ? 0 : p.balance), 0)),
            "caixa",
          ],
          [
            "Saldo vencido",
            money(plans.reduce((n, p) => n + p.overdue, 0)),
            "caixa",
          ],
          ["Matrículas em atraso", plans.filter((p) => p.late).length, "caixa"],
        ].map(([label, value, tab],index) => {const Icon=[UserRoundPlus,Wallet,Clock,CalendarClock,TrendingUp,GraduationCap,CheckCircle2,CalendarCheck,DollarSign,Wallet,DollarSign,Wallet,CalendarClock,Users][index];return (
          <Link className={s.metricCard} key={label} href={"?tab=" + tab}>
            <span className={s.metricIcon} data-tone={index===3||index===12?"red":index===0?"blue":index===1||index===2?"gold":"green"}><Icon size={19}/></span><span>{label}</span>
            <b>{value}</b>
          </Link>
        )})}
      </div>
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
      {upcoming.length>0&&<><h3>Próximas turmas</h3><div className={s.groupCards}>{upcoming.slice(0, 6).map((c) => (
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
      ))}</div></>}
    </section>
  );
}