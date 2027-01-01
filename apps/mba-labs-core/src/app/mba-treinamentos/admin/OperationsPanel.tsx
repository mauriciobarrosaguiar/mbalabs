import KanbanBoard from "./KanbanBoard";
import {archiveReceiptProof} from "./receipt-document-actions";
import Link from "next/link";
import {MessageCircle,Plus,ChevronRight,Phone,Clock,Users,UserRoundPlus,CalendarClock,CalendarCheck,DollarSign,GraduationCap,Search,SlidersHorizontal} from "lucide-react";
import {StaffPassword} from "./PasswordControls";
import AdminModal,{Submit} from "./AdminModal";
import {leadPriority,leadPriorityLabel,activeLead} from "./operations";
import { requireOperator } from "./access";
import { executeOperation } from "./operation-actions";
import { phoneBR, ledger, stages, type Receipt } from "./operations";
import { money, paymentLabel } from "./payment-plan";
import { Permissions, Amount, Receive, Terms, Whats, PhoneInput } from "./OperationFields";
import { UFS } from "./student-fields";
import s from "./admin.module.css";
const messages: Record<string, string> = {
  convite: "Convite enviado. Após a confirmação, vincule a conta.",
  "conta-existente": "Este e-mail já tem conta. Use Vincular colaborador para definir o acesso.",
  "operacao-ok": "Salvo com sucesso.",
  duplicado: "Telefone ou transação já registrados.",
  existente:
    "Telefone já cadastrado. Confira o aluno antes de vincular a matrícula.",
  lotada: "Turma lotada. O pagamento não foi registrado.",
  conta: "É preciso uma conta com e-mail confirmado no Supabase.",
  "operacao-erro":
    "Operação recusada. Confira valores, permissões e dados informados.",
};
function Action({
  op,
  id,
  children,
  returnQuery,
}: {
  op: string;
  id?: string;
  returnQuery?: string;
  children: React.ReactNode;
}) {
  return (
    <form className={s.form} action={executeOperation}>
      <input type="hidden" name="request" value={crypto.randomUUID()} />
      <input type="hidden" name="target" value={id ?? crypto.randomUUID()} />
      <input type="hidden" name="op" value={op} />
      {returnQuery&&<input type="hidden" name="returnQuery" value={returnQuery}/>}
      {children}
    </form>
  );
}
const date = (v: string) =>
  new Date(v).toLocaleString("pt-BR", {
    timeZone: "America/Araguaina",
    dateStyle: "short",
    timeStyle: "short",
  });
const local = (v: string) =>
  new Date(Date.parse(v) - 10800000).toISOString().slice(0, 16);
function Options({ items }: { items: Record<string, string> }) {
  return Object.entries(items).map(([k, v]) => (
    <option key={k} value={k}>
      {v}
    </option>
  ));
}
const error = (
  <p role="alert">
    Não foi possível consultar os dados completos. Atualize o painel antes de
    prosseguir.
  </p>
);
export default async function Operations({
  tab,
  status,
  today,
  stage,
  q,
  filters={},
}: {
  tab: string;
  status?: string;
  today: string;
  stage?: string;
  q?: string;
  filters?: {student?:string;course?:string;sessionFilter?:string;agent?:string;source?:string;priority?:string;view?:string};
}) {
  const { db, userId, owner, admin, crm, finance, all } = await requireOperator();
  const feedback =
    status && messages[status] ? (
      <p
        className={["operacao-ok","convite","conta-existente"].includes(status) ? s.success : s.error}
        role="status"
      >
        {messages[status]}
      </p>
    ) : null;
  const staff = admin
    ? await db.from("mba_training_staff").select("*").order("name")
    : { data: [], error: null };
  if (staff.error) return error;
  if (tab === "equipe" && admin) {
    const history = await db
      .from("mba_training_events")
      .select("actor,action,at_time")
      .order("at_time", { ascending: false })
      .limit(50);
    return (
      <section className={s.card}>
        {feedback}
        <h2>Equipe ({staff.data.length})</h2>
        <details>
          <summary>Convidar colaborador</summary>
          <Action op="invite">
            <label>
              E-mail
              <input name="email" type="email" required />
            </label>
            <p>
              Após a confirmação do e-mail, vincule a conta e escolha as
              permissões.
            </p>
            <button>Enviar convite</button>
          </Action>
        </details>
        <Link href="?tab=senha">Alterar minha senha</Link>
        {[null, ...staff.data].map((m) => (
          <details key={m?.id ?? "new"} className={s.record}>
            <summary>
              {m
                ? m.name + " · " + ({admin:"Administrador",comercial:"Comercial",financeiro:"Financeiro",academico:"Acadêmico"}[String(m.profile)]??m.profile) + (m.enabled ? "" : " · Inativo")
                 : "Vincular colaborador"}
            </summary>
            <Action op="staff">
              <label>
                Nome
                <input name="name" defaultValue={m?.name} required />
              </label>
              <label>
                E-mail
                <input
                  type="email"
                  name="email"
                  defaultValue={m?.email}
                  readOnly={!!m}
                  required
                />
              </label>
              <Permissions member={m ?? null} />
              <button disabled={m?.id === userId}>Salvar permissões</button>
            </Action>
            {m&&m.enabled&&m.id!==userId&&m.id!==owner&&<StaffPassword id={m.id} canGenerate={userId===owner}/>}
          </details>
        ))}
        <details className={s.compactInfo}><summary>Últimas operações</summary>
        {history.data?.map((e, i) => (
          <p key={i}>
            {date(e.at_time)} ·{" "}
            {staff.data.find((m) => m.id === e.actor)?.name ?? "Administrador"}{" "}
            · {e.action}
          </p>
        ))}</details>
      </section>
    );
  }
  const sessions = await db
    .from("mba_training_sessions")
    .select("id,title,city,starts_on,ends_on,capacity")
    .is("cancelled_at", null)
    .order("starts_on", { ascending: false });
  if (sessions.error || sessions.data.length >= 1000) return error;
  const classes = sessions.data;
  if (tab === "crm" && crm) {
    let query = db.from("mba_training_leads").select("*").order("created_at",{ascending:false});
    if (!all) query=query.eq("agent",userId);
    const leads=await query;
    if (leads.error||leads.data.length>=1000) return error;
    const [students,seats]=await Promise.all([
      admin?db.from("mba_training_students").select("id,full_name,phone,ra"):{data:[],error:null},
      db.from("mba_training_enrollments").select("session_id,seat").in("seat",["paga","autorizada","legado"])
    ]);
    if(students.error||seats.error||seats.data.length>=1000)return error;
    const openClasses=classes.filter(t=>t.ends_on>=today).map(t=>({...t,available:Math.max(0,t.capacity-seats.data.filter(e=>e.session_id===t.id).length)})).sort((a,b)=>a.starts_on.localeCompare(b.starts_on));
    const now=new Date().getTime();
    const allRows=leads.data;
    const active=allRows.filter(activeLead);
    const baseFilters={q,stage,...filters};
    const params=new URLSearchParams();
    for(const [k,v] of Object.entries(baseFilters))if(v)params.set(k,v);
    const returnQuery=params.toString();
    const selectedView=filters.view==="lista"?"lista":"kanban";
    const filterHref=(key:string,value:string)=>{const p=new URLSearchParams();p.set("tab","crm");p.set("view",selectedView);if(value)p.set(key,value);return "?"+p.toString()};
    const viewHref=(view:string)=>{const p=new URLSearchParams(returnQuery);p.set("tab","crm");p.set("view",view);return "?"+p.toString()};
    const rows=allRows.filter(l=>{
      const search=q?.trim().toLowerCase()??"";
      const digits=search.replace(/\D/g,"");
      return (!search||[l.name,l.phone,l.city,l.uf].join(" ").toLowerCase().includes(search)||(digits.length>=3&&l.phone.includes(digits)))
        &&(!stage||l.stage===stage)&&(!filters.course||l.course===filters.course)&&(!filters.sessionFilter||l.session_id===filters.sessionFilter)
        &&(!filters.agent||l.agent===filters.agent)&&(!filters.source||l.source===filters.source)
        &&(!filters.priority||String(leadPriority(l,now,today))===filters.priority);
    }).sort((a,b)=>leadPriority(a,now,today)-leadPriority(b,now,today)||(Date.parse(a.follow_up??a.created_at)-Date.parse(b.follow_up??b.created_at)));
    const history=rows.length?await db.from("mba_training_events").select("actor,target,at_time,detail,action").in("target",rows.map(l=>l.id)).in("action",["lead","contact","convert","site_interest","stage_move"]).order("at_time",{ascending:false}):{data:[],error:null};
    if(history.error)return error;
    const sources=["WhatsApp","Instagram","Facebook","Site","Site MBA Agro Drones","Indicação","Parceiro","Prospecção ativa","Outros"];
    const responsible=(id:string)=>id===userId?"Eu":staff.data.find(m=>m.id===id)?.name??"Equipe";
    const metricRows=[
      ["Total de leads",String(allRows.length),"","",Users,"green"],
      ["Novos leads",String(active.filter(l=>l.stage==="novo").length),"stage","novo",UserRoundPlus,"blue"],
      ["Retornos atrasados",String(active.filter(l=>leadPriority(l,now,today)===0).length),"priority","0",CalendarClock,"red"],
      ["Retornos de hoje",String(active.filter(l=>leadPriority(l,now,today)===1).length),"priority","1",CalendarCheck,"gold"],
      ["Valor em negociação",money(active.reduce((n,l)=>n+(l.offer??0),0)),"priority","",DollarSign,"mint"],
      ["Matrículas convertidas",String(allRows.filter(l=>l.stage==="convertido").length),"stage","convertido",GraduationCap,"purple"]
    ] as const;
    const staffRows=staff.data;const studentRows=students.data;const historyRows=history.data;
    const sessionOptions=classes.map(t=><option key={t.id} value={t.id}>{t.title} · {t.city} · {t.starts_on.split("-").reverse().join("/")}</option>);
    return <section className={s.crmArea}>
      {feedback}
      <div className={s.crmHeading}><div className={s.crmTitle}><h1>Leads e negociações</h1></div><AdminModal title="Adicionar novo lead" trigger={<><Plus size={17}/> Novo lead</>} primary>
        <Action op="lead" returnQuery={returnQuery}>
          <h3>Dados do contato</h3>
          <label>Nome completo<input name="name" minLength={2} maxLength={150} autoComplete="name" required/></label>
          <label>WhatsApp com DDD<PhoneInput/></label>
          <label>E-mail (opcional)<input type="email" name="email" maxLength={200}/></label>
          <label>Cidade<input name="city" minLength={2} maxLength={100} required/></label>
          <label>UF<select name="uf" defaultValue="TO">{UFS.map(v=><option key={v}>{v}</option>)}</select></label>
          <h3>Oportunidade</h3>
          <label>Curso<input name="course" required maxLength={180} defaultValue="Piloto de drone agrícola"/></label>
          <label>Turma<select name="session"><option value="">A definir</option>{sessionOptions}</select></label>
          <label>Origem<select name="source">{sources.map(v=><option key={v}>{v}</option>)}</select></label>
          {admin&&<label>Responsável<select name="agent"><option value="">Eu</option>{staff.data.filter(m=>m.enabled&&m.rights.includes("crm")&&m.id!==userId).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
          <Amount name="offer" label="Oferta"/>
          <label>Condições<input name="terms" maxLength={500}/></label>
          <label>Próximo retorno<input type="datetime-local" name="follow"/></label>
          <label className={s.full}>Observações<textarea name="notes" maxLength={2000}/></label>
          <Submit>Salvar lead</Submit>
        </Action>
      </AdminModal></div>
      <div className={s.viewSwitch}><Link href="?tab=crm" aria-current="page">Cursos</Link><Link href="?tab=servicos-crm">Serviços agrícolas</Link><Link href="?tab=servico-orcamentos">Orçamentos agrícolas</Link></div>
      <div className={s.crmMetrics}>{metricRows.map(([label,value,k,v,Icon,tone])=>{const content=<><span className={s.metricIcon} data-tone={tone}><Icon size={19}/></span><span>{label}</span><strong>{value}</strong></>;return label==="Valor em negociação"?<div key={label} className={s.metricCard} data-money="true">{content}</div>:<Link key={label} href={filterHref(k,v)} className={s.metricCard}>{content}</Link>})}</div>
      <div className={s.card}><form className={s.crmFilters}><input type="hidden" name="tab" value="crm"/><input type="hidden" name="view" value={selectedView}/>
        <label><span className={s.visuallyHidden}>Buscar</span><span className={s.searchField}><Search size={18}/><input name="q" placeholder="Buscar por nome, cidade ou telefone" defaultValue={q}/></span></label>
        <label><span className={s.visuallyHidden}>Etapa</span><select name="stage" defaultValue={stage??""}><option value="">Todas as etapas</option><Options items={stages}/></select></label>
        <div className={s.crmFilterActions}><button className={s.crmPrimary}>Filtrar</button><Link href={filterHref("","")} className={s.crmSecondary} aria-label="Limpar filtros">Limpar</Link></div>
        <details className={s.crmFilterExtra} open={Boolean(filters.course||filters.sessionFilter||filters.priority||filters.agent||filters.source)||undefined}><summary><SlidersHorizontal size={15}/> Mais filtros</summary><div className={s.crmFilterFields}>
        <label>Curso<select name="course" defaultValue={filters.course??""}><option value="">Todos os cursos</option>{[...new Set(allRows.map(l=>String(l.course)))].sort().map(v=><option key={v}>{v}</option>)}</select></label>
        <label>Turma<select name="sessionFilter" defaultValue={filters.sessionFilter??""}><option value="">Todas as turmas</option>{sessionOptions}</select></label>
        <label>Prioridade<select name="priority" defaultValue={filters.priority??""}><option value="">Todas</option>{[0,1,2,3,4].map(n=><option key={n} value={n}>{leadPriorityLabel(n)}</option>)}</select></label>
        {admin&&<label>Responsável<select name="agent" defaultValue={filters.agent??""}><option value="">Todos</option>{[...new Set(allRows.map(l=>String(l.agent)))].map(v=><option key={v} value={v}>{responsible(v)}</option>)}</select></label>}
        <label>Origem<select name="source" defaultValue={filters.source??""}><option value="">Todas</option>{[...new Set(allRows.map(l=>String(l.source)))].sort().map(v=><option key={v}>{v}</option>)}</select></label>
        </div></details>
      </form></div>
      <div className={s.boardToolbar}><div className={s.contactsHeading}><h2>Seus contatos</h2><p>{rows.length} {rows.length===1?"lead encontrado":"leads encontrados"} · por prioridade de atendimento</p></div><div className={s.viewSwitch}><Link href={viewHref("kanban")} aria-current={selectedView==="kanban"?"page":undefined}>Kanban</Link><Link href={viewHref("lista")} aria-current={selectedView==="lista"?"page":undefined}>Lista</Link></div></div>
      {selectedView==="kanban"?<KanbanBoard cards={rows.map(l=>({id:l.id,stage:l.stage,offer:l.offer,content:renderLead(l)}))}/>:<div className={s.crmGrid}><div className={s.crmTableHead} aria-hidden="true"><span>Contato</span><span>Curso de interesse</span><span>Etapa</span><span>Próximo retorno</span><span>Valor</span><span>Ações</span></div>{rows.length?rows.map(renderLead):<p className={s.card}>Nenhum contato encontrado.</p>}</div>}
    </section>;
    function renderLead(l:(typeof rows)[number]){
        const t=classes.find(c=>c.id===l.session_id);
        const priority=leadPriority(l,now,today);
        const badge=<span className={s.stageBadge} data-stage={l.stage}>{stages[l.stage as keyof typeof stages]}</span>;
        const wa="https://wa.me/"+l.phone;
        return <article className={s.crmLead} key={l.id}>
          <div className={s.leadTop}><div className={s.leadAvatar}>{String(l.name).trim().split(/\s+/).slice(0,2).map((v:string)=>v[0]).join("").toUpperCase()||"?"}</div><div className={s.leadIdentity}><strong data-lead-name>{l.name}</strong><small data-lead-location>{l.city} / {l.uf} · {l.phone}</small></div></div>
          <div className={s.leadStage}>{badge}</div><div className={s.leadOpportunity}><div className={s.leadCourse}><span data-lead-interest>{l.course}</span><small>{l.source}</small></div><div className={s.leadReturn} data-late={priority===0}>{l.follow_up&&activeLead(l)?<><CalendarClock size={14}/><span>{priority===0||priority===1?leadPriorityLabel(priority)+" · ":""}{date(l.follow_up)}</span></>:<span>{activeLead(l)?priority===2?"Novo · sem retorno":"Sem retorno agendado":"Encerrado"}</span>}</div><b data-lead-value className={s.leadValue}>{l.offer!=null?money(l.offer):"Sem oferta"}</b></div>
          <div className={s.leadActions}><a className={s.crmSecondary} href={wa} target="_blank" rel="noreferrer" aria-label="WhatsApp" title="WhatsApp"><MessageCircle size={17}/><span className={s.actionText}>WhatsApp</span></a>
          <AdminModal title={l.name} trigger={<><span className={s.actionText}>Ver detalhes</span><ChevronRight size={18}/></>} drawer label="Ver detalhes">
            <div className={s.leadInfo}><strong>{l.course}</strong>{badge}<p>{l.phone} · {l.city} / {l.uf}</p><p>{l.email??"Sem e-mail"}</p><p>Origem: {l.source} · Responsável: {responsible(l.agent)}</p>{t&&<p>Turma: {t.title} · {t.city}</p>}<p>Oferta: {l.offer==null?"Não definida":money(l.offer)}</p>{l.notes&&<p>Observações: {l.notes}</p>}</div>
            <div className={s.leadActions}><a className={s.crmPrimary} href={wa} target="_blank" rel="noreferrer"><MessageCircle size={16}/> WhatsApp</a><a className={s.crmSecondary} href={"tel:+"+l.phone}><Phone size={16}/> Ligar</a></div>
            <Whats phone={l.phone} fields={{nome:l.name,curso:l.course,cidade:l.city,data:t?.starts_on.split("-").reverse().join("/"),valor:l.offer!=null?money(l.offer):""}}/>
            {!l.enrollment_id&&<>
              <Action op="contact" id={l.id} returnQuery={returnQuery}>
                <details className={s.full}><summary>Editar dados do contato e oportunidade</summary><div className={s.form}>
                  <label>Nome completo<input name="edit_name" defaultValue={l.name} minLength={2} maxLength={150} required/></label>
                  <label>WhatsApp com DDD<PhoneInput name="edit_phone" value={l.phone}/></label>
                  <label>E-mail<input type="email" name="edit_email" defaultValue={l.email??""} maxLength={200}/></label>
                  <label>Cidade<input name="edit_city" defaultValue={l.city} minLength={2} maxLength={100} required/></label>
                  <label>UF<select name="edit_uf" defaultValue={l.uf}>{UFS.map(v=><option key={v}>{v}</option>)}</select></label>
                  <label>Curso<input name="edit_course" defaultValue={l.course} required maxLength={180}/></label>
                  <label>Turma<select name="edit_session" defaultValue={l.session_id??""}><option value="">A definir</option>{l.session_id&&!classes.some(c=>c.id===l.session_id)&&<option value={l.session_id}>Turma anterior (preservar)</option>}{sessionOptions}</select></label>
                  <label>Origem<select name="edit_source" defaultValue={l.source}>{[...new Set([...sources,l.source])].map(v=><option key={v}>{v}</option>)}</select></label>
                  {admin&&<label>Responsável<select name="edit_agent" defaultValue={l.agent}><option value={owner}>Administrador responsável</option>{staffRows.filter(m=>m.enabled&&(m.profile==="admin"||m.rights.includes("crm"))&&m.id!==owner).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}{l.agent!==owner&&!staffRows.some(m=>m.id===l.agent&&m.enabled&&(m.profile==="admin"||m.rights.includes("crm")))&&<option value={l.agent}>Responsável atual (preservar)</option>}</select></label>}
                </div></details>
                <h3>Acompanhamento</h3>
                <label>Etapa do funil<select name="stage" defaultValue={l.stage}><Options items={Object.fromEntries(Object.entries(stages).filter(([k])=>k!=="convertido"))}/></select></label>
                <label>Próximo retorno<input type="datetime-local" name="follow" defaultValue={l.follow_up?local(l.follow_up):""}/></label>
                <label className={s.full}>Registrar contato e observações<textarea name="notes" maxLength={2000} placeholder="Informe o que foi tratado neste atendimento"/></label>
                <Amount name="offer" label="Oferta" value={l.offer}/>
                <label>Condições<input name="terms" defaultValue={l.terms??""}/></label>
                <label>Motivo da perda<input name="loss" defaultValue={l.loss??""}/></label>
                <Submit>Salvar alterações</Submit>
              </Action>
              <AdminModal title="Converter em aluno" label="Converter em aluno" primary trigger={<>Converter em aluno <ChevronRight size={16}/></>}>
                <div className={s.leadInfo}><strong>{l.name}</strong><p>{l.phone} · {l.city}/{l.uf}</p><p>{l.email??"Sem e-mail"}</p></div>
                <Action op="convert" id={l.id} returnQuery={returnQuery}>
                  <h3>Dados da matrícula</h3>
                  {admin&&studentRows.some(v=>phoneBR(v.phone??"")===l.phone)&&<label>Confirme o cadastro pelo RA<select required name="student" defaultValue=""><option value="">Selecione o cadastro</option><option value="new">Outra pessoa (telefone compartilhado)</option>{studentRows.filter(v=>phoneBR(v.phone??"")===l.phone).map(v=><option key={v.id} value={v.id}>{v.full_name} · RA {v.ra}</option>)}</select></label>}
                  <Terms sessions={openClasses.filter(c=>c.available>0)} session={openClasses.some(c=>c.id===l.session_id&&c.available>0)?l.session_id:undefined} today={today} offer={l.offer}/>
                  <p className={s.full}>A matrícula não confirma pagamento nem reserva automática de vaga. Os recebimentos são registrados no financeiro.</p>
                  {openClasses.some(c=>c.available>0)?<Submit>Confirmar matrícula</Submit>:<p role="alert">Nenhuma turma disponível.</p>}
                </Action>
              </AdminModal>
            </>}
            {l.enrollment_id&&admin&&<Link href={"?tab=contratos&gerar="+l.enrollment_id} className={s.crmPrimary}>Acessar contrato</Link>}
            <div className={s.leadHistory}><h3>Histórico</h3>{historyRows.filter(e=>e.target===l.id).map((e,i)=><p key={i}><Clock size={13}/> {date(e.at_time)} · {e.action==="site_interest"?"Site":responsible(e.actor)} · {e.detail.previous_stage?(stages[e.detail.previous_stage as keyof typeof stages]??e.detail.previous_stage)+" → ":""}{e.detail.stage?(stages[e.detail.stage as keyof typeof stages]??e.detail.stage):e.action} {e.detail.reason??""} {e.detail.notes??""} {e.action==="site_interest"?e.detail.course:""}</p>)}</div>
          </AdminModal></div>
        </article>;
      }
  }
  if (tab === "caixa" && finance) {
    const [en, st, rc,proofs] = await Promise.all([
      db
        .from("mba_training_enrollments")
        .select(
          "id,rm,session_id,student_id,seat,original_price_cents,agreed_price_cents,entry_cents,entry_due_on,payment_due_on,payment_method,payment_installments,payment_plan_version",
        )
        .order("rm", { ascending: false }),
      db.from("mba_training_students").select("id,full_name"),
      db.from("mba_training_receipts").select("*").order("paid_on"),
      db.from("mba_training_receipt_documents").select("receipt_id").limit(1000),
    ]);
    if (
      en.error ||
      st.error ||
      rc.error ||
      Math.max(en.data.length, st.data.length, rc.data.length) >= 1000
    )
      return error;
    return (
      <section className={s.card}>
        {feedback}
        <h2>Alunos <span className={s.countLabel}>({en.data.filter(e=>!filters.student||e.student_id===filters.student).length})</span></h2>{status==="comprovante-ok"&&<p role="status">Comprovante arquivado.</p>}{status==="comprovante-erro"&&<p role="alert">Não foi possível arquivar o comprovante. Confira o arquivo (PDF ou fotos, até 4 MB).</p>}
        {en.data.filter(e=>!filters.student||e.student_id===filters.student).map((e) => {
          const rows = rc.data.filter(
            (r) => r.enrollment_id === e.id,
          ) as Receipt[];
          const info = ledger(
            rows,
            e.agreed_price_cents,
            e.entry_cents,
            e.payment_due_on,
            e.entry_due_on,
            e.seat,
            today,
            e.payment_installments,
            e.payment_method,
          );
          const closed = e.seat === "cancelada";
          return (
            <details key={e.id} className={s.receiptCard} data-receipt-card>
              <summary className={s.receiptSummary}>
                <span className={s.receiptIdentity}><strong>{st.data.find((v) => v.id === e.student_id)?.full_name ?? "Aluno"}</strong><small>{e.payment_plan_version!==1?"Condições a confirmar":info.review?"Saldo a conferir":info.status}</small></span>
                <span className={s.receiptAmount}><small>{info.review||e.payment_plan_version!==1?"Contratado":"Saldo"}</small><strong>{money(info.review||e.payment_plan_version!==1?e.agreed_price_cents:info.balance)}</strong></span>
                <ChevronRight size={18} className={s.receiptChevron}/>
              </summary>
              <div className={s.receiptDetails}>
              <strong>
                {st.data.find((v) => v.id === e.student_id)?.full_name} · RM{" "}
                {e.rm}
              </strong>
              <span>
                {classes.find((c) => c.id === e.session_id)?.city} ·{" "}
                {e.payment_due_on?.split("-").reverse().join("/")}
              </span>
              {e.payment_plan_version !== 1 ? (
                <p>Condições a confirmar</p>
              ) : (
                <>
                  <strong>
                    {info.status} ·{" "}
                    {closed
                      ? "Vaga liberada"
                      : e.seat === "pendente"
                        ? "Sem reserva"
                        : "Vaga reservada"}
                  </strong>
                  <span>
                    Contratado {money(e.agreed_price_cents)}{" "}{e.original_price_cents!=null&&<>· Original {money(e.original_price_cents)} · Desconto {money(e.original_price_cents-e.agreed_price_cents)}{" "}</>}
                    {info.review ? (
                      " · Saldo a conferir"
                    ) : (
                      <>
                        {" "}
                        · Pago {money(info.paid)} · Saldo {money(info.balance)}{" "}
                        · Caixa líquido {money(info.cash)}
                      </>
                    )}
                  </span>
                  {!closed && info.balance > 0 && (
                    <details>
                      <summary>Registrar pagamento</summary>
                      <Action op="pay" id={e.id}>
                        {info.review && (
                          <label className={s.check}>
                            <input required type="checkbox" />
                            Conferi os pagamentos anteriores e vou registrar
                            cada recebimento uma única vez.
                          </label>
                        )}
                        <Receive
                          today={today}
                          entry={Math.min(
                            info.balance,
                            Math.max(0, e.entry_cents - info.deposit),
                          )}
                          balance={info.balance}
                        />
                      </Action>
                    </details>
                  )}
                  {rows.map((r) => (
                    <details key={r.id}>
                      <summary>
                        {r.paid_on.split("-").reverse().join("/")} ·{" "}
                        {paymentLabel(r.method)} · {money(r.amount)}{" "}
                        {r.reversed_by
                          ? "Estornado"
                          : r.cleared_on
                            ? "Liquidado"
                            : "A conciliar"}
                      </summary>
                      {!r.reversed_by && (
                        <a href={"/mba-treinamentos/admin/recibo/" + r.id}>
                          Baixar recibo PDF
                        </a>
                      )}
                      {proofs.data?.some(p=>p.receipt_id===r.id)?<a href={"/mba-treinamentos/admin/recibo/"+r.id+"/comprovante"} target="_blank" rel="noreferrer">Visualizar comprovante de pagamento</a>:!proofs.error&&<form action={archiveReceiptProof} className={s.form}><input type="hidden" name="receipt" value={r.id}/><label className={s.full}>Comprovante (PDF ou fotos JPG/PNG)<input type="file" name="proof" accept="application/pdf,image/jpeg,image/png" multiple required/></label><button>Arquivar comprovante</button></form>}
                      <p>
                        Bruto {money(r.gross)} · Taxas{" "}
                        {money(r.actual_fee ?? r.fee)} · Diferença{" "}
                        {money((r.actual_fee ?? r.fee) - r.fee)}
                      </p>
                      {!closed && !r.reversed_by && (
                        <>
                          {!r.cleared_on && (
                            <Action op="clear" id={e.id}>
                              <input
                                type="hidden"
                                name="receipt"
                                value={r.id}
                              />
                              <label>
                                Disponível em
                                <input
                                  type="date"
                                  name="date"
                                  defaultValue={today}
                                  max={today}
                                  required
                                />
                              </label>
                              <Amount
                                name="fee"
                                label="Taxa efetiva"
                                value={r.fee}
                              />
                              <button>Conciliar</button>
                            </Action>
                          )}
                          <Action op="reverse" id={e.id}>
                            <input type="hidden" name="receipt" value={r.id} />
                            <label>
                              Justificativa
                              <input name="notes" required minLength={3} />
                            </label>
                            <button className={s.danger}>
                              Estornar pagamento
                            </button>
                          </Action>
                        </>
                      )}
                    </details>
                  ))}
                  {admin && !closed && (
                    <details>
                      <summary>Reserva e desistência</summary>
                      {e.seat === "pendente" && (
                        <Action op="reserve" id={e.id}>
                          <label>
                            Justificativa
                            <input name="notes" required minLength={3} />
                          </label>
                          <button>Autorizar reserva</button>
                        </Action>
                      )}
                      <Action op="cancel" id={e.id}>
                        <label>
                          Solicitante
                          <input name="requested" required />
                        </label>
                        <label>
                          Motivo e justificativa da retenção
                          <textarea name="notes" required minLength={3} />
                        </label>
                        <Amount
                          name="penalty"
                          label="Multa avaliada"
                          value={0}
                        />
                        <Amount
                          name="retain"
                          label="Total a reter, incluindo eventual multa"
                          value={0}
                        />
                        <label className={s.check}>
                          <input required type="checkbox" />
                          Conferi a devolução e autorizo liberar a vaga
                        </label>
                        <button className={s.danger}>Cancelar matrícula</button>
                      </Action>
                    </details>
                  )}
                </>
              )}
              </div>
            </details>
          );
        })}
        {!en.data.some(e=>!filters.student||e.student_id===filters.student)&&<p>Nenhuma matrícula encontrada.</p>}
      </section>
    );
  }
  return error;
}