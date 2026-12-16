import Link from "next/link";
import { requireOperator } from "./access";
import { executeOperation } from "./operation-actions";
import { phoneBR, ledger, stages, type Receipt } from "./operations";
import { money, paymentLabel } from "./payment-plan";
import { Permissions, Amount, Receive, Terms, Whats } from "./OperationFields";
import { UFS } from "./student-fields";
import s from "./admin.module.css";
const messages: Record<string, string> = {
  convite: "Convite enviado. Aguarde a confirmação para vincular a conta.",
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
}: {
  op: string;
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <form className={s.form} action={executeOperation}>
      <input type="hidden" name="request" value={crypto.randomUUID()} />
      <input type="hidden" name="target" value={id ?? crypto.randomUUID()} />
      <input type="hidden" name="op" value={op} />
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
}: {
  tab: string;
  status?: string;
  today: string;
  stage?: string;
  q?: string;
}) {
  const { db, userId, admin, crm, finance, all } = await requireOperator();
  const feedback =
    status && messages[status] ? (
      <p
        className={status === "operacao-ok" ? s.success : s.error}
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
        <h2>Usuários e permissões</h2>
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
        <Link href="/recuperar-senha">Recuperar minha senha</Link>
        {[null, ...staff.data].map((m) => (
          <details key={m?.id ?? "new"} className={s.record}>
            <summary>
              {m
                ? m.name + " · " + m.profile + (m.enabled ? "" : " · Inativo")
                : "Vincular conta confirmada"}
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
          </details>
        ))}
        <h3>Últimas operações</h3>
        {history.data?.map((e, i) => (
          <p key={i}>
            {date(e.at_time)} ·{" "}
            {staff.data.find((m) => m.id === e.actor)?.name ?? "Administrador"}{" "}
            · {e.action}
          </p>
        ))}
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
    let query = db
      .from("mba_training_leads")
      .select("*")
      .order("created_at", { ascending: false });
    if (!all) query = query.eq("agent", userId);
    if (stage) query = query.eq("stage", stage);
    const leads = await query;
    if (leads.error || leads.data.length >= 1000) return error;
    const students = admin
      ? await db.from("mba_training_students").select("id,full_name,phone,ra")
      : { data: [], error: null };
    if (students.error) return error;
    const rows = leads.data.filter(
      (l) =>
        !q ||
        [l.name, l.phone, l.city]
          .join(" ")
          .toLowerCase()
          .includes(q.toLowerCase()),
    );
    const history = rows.length
      ? await db
          .from("mba_training_events")
          .select("actor,target,at_time,detail,action")
          .in(
            "target",
            rows.map((l) => l.id),
          )
          .in("action", ["lead", "contact", "convert"])
          .order("at_time", { ascending: false })
      : { data: [], error: null };
    if (history.error) return error;
    return (
      <section className={s.card}>
        {feedback}
        <details className={s.creationPanel}>
          <summary>Novo lead</summary>
          <Action op="lead">
            <label>
              Nome
              <input name="name" required />
            </label>
            <label>
              WhatsApp com DDD
              <input name="phone" type="tel" required />
            </label>
            <label>
              Cidade
              <input name="city" required />
            </label>
            <label>
              UF
              <select name="uf" defaultValue="TO">
                {UFS.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              E-mail
              <input type="email" name="email" />
            </label>
            <label>
              Curso
              <input
                name="course"
                required
                defaultValue="Piloto de drone agrícola"
              />
            </label>
            <label>
              Turma
              <select name="session">
                <option value="">A definir</option>
                {classes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.city} · {t.starts_on}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Origem
              <select name="source">
                {[
                  "WhatsApp",
                  "Instagram",
                  "Facebook",
                  "Site",
                  "Indicação",
                  "Parceiro",
                  "Prospecção ativa",
                  "Outros",
                ].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            {admin && (
              <label>
                Responsável
                <select name="agent">
                  <option value="">Eu</option>
                  {staff.data
                    .filter(
                      (m) =>
                        m.enabled &&
                        m.rights.includes("crm") &&
                        m.id !== userId,
                    )
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <Amount name="offer" label="Oferta" />
            <label>
              Condições
              <input name="terms" />
            </label>
            <label>
              Retorno
              <input type="datetime-local" name="follow" />
            </label>
            <label>
              Observações
              <textarea name="notes" />
            </label>
            <button>Salvar lead</button>
          </Action>
        </details>
        <form className={s.form}>
          <input type="hidden" name="tab" value="crm" />
          <input
            name="q"
            aria-label="Pesquisar"
            placeholder="Nome, cidade ou telefone"
            defaultValue={q}
          />
          <select aria-label="Etapa" name="stage" defaultValue={stage}>
            <option value="">Todas as etapas</option>
            <Options items={stages} />
          </select>
          <button>Filtrar</button>
        </form>
        <h3>{rows.length} contatos</h3>
        {rows.map((l) => {
          const t = classes.find((c) => c.id === l.session_id);
          const hours =
            (new Date().getTime() -
              Date.parse(l.last_contact || l.created_at)) /
            3600000;
          const late =
            l.follow_up && Date.parse(l.follow_up) < new Date().getTime();
          return (
            <article className={s.record} key={l.id}>
              <strong>
                {l.name} · {stages[l.stage as keyof typeof stages]}
              </strong>
              <span>
                {l.city} / {l.uf} · {l.phone} · {l.source}
              </span>
              <span>
                {l.course} · {l.offer != null ? money(l.offer) : "Sem oferta"} ·{" "}
                {l.terms}
              </span>
              <Whats
                phone={l.phone}
                fields={{
                  nome: l.name,
                  curso: l.course,
                  cidade: l.city,
                  data: t?.starts_on.split("-").reverse().join("/"),
                  valor: l.offer != null ? money(l.offer) : "",
                }}
              />
              {!l.enrollment_id && (
                <>
                  {l.stage !== "perdido" && (
                    <strong className={late ? s.error : undefined}>
                      {late
                        ? "Retorno vencido"
                        : l.stage === "novo"
                          ? "Fazer primeiro contato"
                          : hours >= 72
                            ? "Retomar negociação"
                            : hours >= 24
                              ? "Acompanhar contato"
                              : "Próximo retorno"}{" "}
                      {l.follow_up && date(l.follow_up)}
                    </strong>
                  )}
                  <Action op="contact" id={l.id}>
                    <label>
                      Etapa
                      <select name="stage" defaultValue={l.stage}>
                        <Options
                          items={Object.fromEntries(
                            Object.entries(stages).filter(
                              ([k]) => k !== "convertido",
                            ),
                          )}
                        />
                      </select>
                    </label>
                    <label>
                      Retorno
                      <input
                        type="datetime-local"
                        name="follow"
                        defaultValue={l.follow_up ? local(l.follow_up) : ""}
                      />
                    </label>
                    <label>
                      Registrar contato
                      <input name="notes" />
                    </label>
                    <details>
                      <summary>Negociação e perda</summary>
                      <Amount name="offer" label="Oferta" value={l.offer} />
                      <label>
                        Condições
                        <input name="terms" defaultValue={l.terms} />
                      </label>
                      <label>
                        Motivo da perda
                        <input name="loss" defaultValue={l.loss} />
                      </label>
                    </details>
                    <button>Atualizar</button>
                  </Action>
                  <details>
                    <summary>Converter em aluno</summary>
                    <Action op="convert" id={l.id}>
                      {admin &&
                        students.data.some(
                          (v) => phoneBR(v.phone ?? "") === l.phone,
                        ) && (
                          <label>
                            Confirme o cadastro pelo RA
                            <select required name="student" defaultValue="">
                              <option value="">
                                Selecione o aluno existente
                              </option>
                              {students.data
                                .filter(
                                  (v) => phoneBR(v.phone ?? "") === l.phone,
                                )
                                .map((v) => (
                                  <option key={v.id} value={v.id}>
                                    {v.full_name} · RA {v.ra}
                                  </option>
                                ))}
                            </select>
                          </label>
                        )}
                      <Terms
                        sessions={classes}
                        session={l.session_id}
                        today={today}
                        offer={l.offer}
                      />
                      <button>Matricular sem reservar vaga</button>
                    </Action>
                  </details>
                </>
              )}
              <details>
                <summary>Histórico</summary>
                {history.data
                  .filter((e) => e.target === l.id)
                  .map((e, i) => (
                    <p key={i}>
                      {date(e.at_time)} ·{" "}
                      {e.actor === userId
                        ? "Eu"
                        : (staff.data.find((m) => m.id === e.actor)?.name ??
                          "Equipe")}{" "}
                      · {e.detail.stage ?? e.action} {e.detail.notes}
                    </p>
                  ))}
              </details>
            </article>
          );
        })}
      </section>
    );
  }
  if (tab === "caixa" && finance) {
    const [en, st, rc] = await Promise.all([
      db
        .from("mba_training_enrollments")
        .select(
          "id,rm,session_id,student_id,seat,agreed_price_cents,entry_cents,entry_due_on,payment_due_on,payment_method,payment_installments,payment_plan_version",
        )
        .order("rm", { ascending: false }),
      db.from("mba_training_students").select("id,full_name"),
      db.from("mba_training_receipts").select("*").order("paid_on"),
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
        <h2>Recebimentos por matrícula</h2>
        {en.data.map((e) => {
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
            <article key={e.id} className={s.record}>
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
                    Contratado {money(e.agreed_price_cents)}{" "}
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
                        <label>
                          Conferi a devolução e autorizo liberar a vaga
                          <input required type="checkbox" />
                        </label>
                        <button className={s.danger}>Cancelar matrícula</button>
                      </Action>
                    </details>
                  )}
                </>
              )}
            </article>
          );
        })}
      </section>
    );
  }
  return error;
}
