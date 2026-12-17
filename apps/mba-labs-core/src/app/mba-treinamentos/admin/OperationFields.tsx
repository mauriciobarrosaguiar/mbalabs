"use client";
import { useState } from "react";
import styles from "./admin.module.css";
import { mask, cardGross, formatPhoneBR } from "./operations";
import { money, splitBalance } from "./payment-plan";
import { parsePrice, PAYMENTS } from "./student-fields";
import PaymentFields from "./PaymentFields";
export function PhoneInput({name="phone",value="",required=true}:{name?:string;value?:string;required?:boolean}){
 const [phone,setPhone]=useState(()=>formatPhoneBR(value));
 return <input name={name} type="tel" inputMode="tel" autoComplete="tel" placeholder="(63) 99999-9999" required={required} maxLength={18} value={phone} onChange={e=>setPhone(formatPhoneBR(e.target.value))}/>;
}
export function Amount({
  name,
  label,
  value,
}: {
  name: string;
  label: string;
  value?: number | null;
}) {
  return (
    <label>
      {label} (R$)
      <input
        name={name}
        inputMode="numeric"
        onFocus={(e) => e.currentTarget.select()}
        onClick={(e) => e.currentTarget.select()}
        defaultValue={value == null ? "" : mask(String(value))}
        onChange={(e) => (e.target.value = mask(e.target.value))}
        placeholder="0,00"
      />
    </label>
  );
}
type Session = { id: string; title: string; city: string; starts_on: string; available?: number };
export function Terms({
  sessions,
  session,
  today,
  offer,
}: {
  sessions: Session[];
  session?: string;
  today: string;
  offer?: number | null;
}) {
  const [id, set] = useState(session ?? "");
  const due = sessions.find((s) => s.id === id)?.starts_on;
  return (
    <>
      <label>
        Turma
        <select
          name="session"
          required
          value={id}
          onChange={(e) => set(e.target.value)}
        >
          <option value="">Selecione</option>
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title} · {s.city} ·{" "}
              {s.starts_on.split("-").reverse().join("/")} {s.available!==undefined?" · "+s.available+" vagas":""}
            </option>
          ))}
        </select>
      </label>
      <PaymentFields
        key={id}
        today={today}
        due={due}
        initial={
          offer
            ? {
                agreed_price_cents: offer,
                entry_cents: 0,
                entry_due_on: null,
                entry_method: null,
                payment_due_on: due ?? null,
                payment_method: "pix",
                payment_installments: 1,
                payment_terms: null,
                payment_plan_version: 1,
              }
            : undefined
        }
      />
    </>
  );
}
export function Receive({
  today,
  entry,
  balance,
}: {
  today: string;
  entry: number;
  balance: number;
}) {
  const [method, set] = useState("pix"),
    [value, change] = useState(mask(String(entry || balance))),
    [bps, rate] = useState(""),
    [fixed, fee] = useState(""),
    [parts, count] = useState(1);
  const amount = parsePrice(value) ?? 0,
    card = method.startsWith("cartao"),
    percent = parsePrice(bps || "0") ?? 10000;
  const gross =
    card && amount > 0 && percent < 10000
      ? cardGross(amount, percent, parsePrice(fixed) || 0)
      : amount;
  const installments = splitBalance(
    gross,
    method === "cartao_credito" ? parts : 1,
  );
  return (
    <>
      <label>
        Finalidade
        <select name="kind" defaultValue={entry ? "entrada" : "saldo"}>
          <option value="entrada">Pré-matrícula</option>
          <option value="saldo">Saldo</option>
          <option value="outro">Outro</option>
        </select>
      </label>
      <label>
        Valor abatido (R$)
        <input
          name="amount"
          required
          inputMode="numeric"
          onFocus={(e) => e.currentTarget.select()}
          onClick={(e) => e.currentTarget.select()}
          value={value}
          onChange={(e) => change(mask(e.target.value))}
        />
      </label>
      <label>
        Forma
        <select
          name="method"
          value={method}
          onChange={(e) => set(e.target.value)}
        >
          {PAYMENTS.filter(([k]) => k !== "cortesia").map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      {card && (
        <>
          <label>
            Taxa com antecipação (%)
            <input
              required
              inputMode="decimal"
              onFocus={(e) => e.currentTarget.select()}
              onClick={(e) => e.currentTarget.select()}
              value={bps}
              onChange={(e) => rate(mask(e.target.value))}
            />
          </label>
          <label>
            Fixa (R$)
            <input
              inputMode="numeric"
              onFocus={(e) => e.currentTarget.select()}
              onClick={(e) => e.currentTarget.select()}
              value={fixed}
              onChange={(e) => fee(mask(e.target.value))}
            />
          </label>
          {method === "cartao_credito" && (
            <label>
              Parcelas
              <input
                type="number"
                required
                min={1}
                max={60}
                value={parts}
                onChange={(e) => count(Number(e.target.value))}
              />
            </label>
          )}
          <output>
            Total {money(gross)} · Taxas {money(gross - amount)} ·{" "}
            {installments.map(money).join(" + ")}
          </output>
        </>
      )}
      <input type="hidden" name="gross" value={mask(String(gross))} />
      <input type="hidden" name="fee" value={mask(String(gross - amount))} />
      <label>
        Data
        <input
          name="date"
          type="date"
          defaultValue={today}
          max={today}
          required
        />
      </label>
      <label>
        Identificador da transação
        <input name="reference" maxLength={120} />
      </label>
      <label>
        Observações
        <input name="notes" />
      </label>
      <button
        disabled={
          amount > balance ||
          !amount ||
          (card && (percent >= 10000 || !installments.length))
        }
      >
        Confirmar recebimento
      </button>
    </>
  );
}
const messages = [
  "Olá, {nome}! Como posso ajudar?",
  "Olá, {nome}! Vamos conversar sobre {curso} em {cidade}?",
  "O investimento em {curso} é {valor}.",
  "Olá, {nome}! Recebeu as informações?",
  "Ficou alguma dúvida sobre {curso}?",
  "Podemos iniciar sua pré-matrícula?",
  "Olá, {nome}! Confirmamos o recebimento.",
  "Olá, {nome}! Podemos combinar a quitação do saldo?",
  "Confirma presença em {cidade} no dia {data}?",
  "Olá, {nome}! Ainda tem interesse em {curso}?",
];
export function Whats({
  phone,
  fields,
}: {
  phone: string;
  fields: Record<string, string>;
}) {
  const fill = (v: string) =>
    v.replace(/\{(\w+)\}/g, (_, k) => fields[k] || "[preencher]");
  const [msg, set] = useState(fill(messages[0]));
  return (
    <details>
      <summary>WhatsApp</summary>
      <select aria-label="Modelo" onChange={(e) => set(fill(e.target.value))}>
        {messages.map((m) => (
          <option key={m}>{m}</option>
        ))}
      </select>
      <textarea
        aria-label="Mensagem"
        value={msg}
        onChange={(e) => set(e.target.value)}
      />
      {msg.includes("[preencher]") ? (
        <p>Complete os campos da mensagem.</p>
      ) : (
        <a
          target="_blank"
          rel="noreferrer"
          href={"https://wa.me/" + phone + "?text=" + encodeURIComponent(msg)}
        >
          Abrir conversa
        </a>
      )}
    </details>
  );
}
type Member = {
  profile: string;
  rights: string[];
  enabled: boolean;
  all_leads: boolean;
};
export function Permissions({ member }: { member: Member | null }) {
  const [profile, set] = useState(member?.profile ?? "comercial");
  return (
    <>
      <label>
        Perfil
        <select
          name="profile"
          value={profile}
          onChange={(e) => set(e.target.value)}
        >
          <option value="comercial">Comercial</option>
          <option value="financeiro">Financeiro</option>
          <option value="academico">Gestão acadêmica</option>
          <option value="admin">Administrador · acesso completo</option>
        </select>
      </label>
      <label className={styles.check}>
        <input
          type="checkbox"
          name="enabled"
          defaultChecked={member?.enabled ?? true}
        />{" "}
        Ativo
      </label>
      {profile !== "admin" && (
        <fieldset key={profile} className={styles.permissionFields}>
          <legend>Permissões</legend>
          {Object.entries({
            crm: "Gerenciar leads e converter",
            all: "Ver todos os leads",
            finance: "Consultar e lançar recebimentos",
            academic: "Gerenciar turmas, avaliações e certificados",
          }).map(([k, v]) => (
            <label key={k} className={styles.check}>
              <input
                type="checkbox"
                name={k}
                defaultChecked={
                  profile === member?.profile
                    ? k === "all"
                      ? member.all_leads
                      : member.rights.includes(k)
                    : k === (profile === "financeiro" ? "finance" : profile === "academico" ? "academic" : "crm")
                }
              />
              {v}
            </label>
          ))}
        </fieldset>
      )}
    </>
  );
}
