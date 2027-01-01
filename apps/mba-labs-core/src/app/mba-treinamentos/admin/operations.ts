export const stages = {
  novo: "Novo lead",
  contato: "Contato realizado",
  negociacao: "Em negociação",
  aguardando: "Aguardando pagamento",
  convertido: "Convertido em aluno",
  perdido: "Não convertido",
};
export function mask(value: string) {
  const digits = value.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  return digits ? digits.padStart(3, "0").replace(/(\d{2})$/, ",$1") : "";
}
export function phoneBR(v: string) {
  const digits = v.replace(/\D/g, "");
  return /^[1-9]\d{9,10}$/.test(digits) ? "55" + digits : digits;
}
export function cardGross(amount: number, bps: number, fixed: number) {
  if (
    ![amount, bps, fixed].every(Number.isSafeInteger) ||
    bps < 0 ||
    bps >= 10000 ||
    fixed < 0 ||
    amount < 1 ||
    amount + fixed > 200000000
  )
    throw Error("Taxas inválidas");
  return Math.ceil(((amount + fixed) * 10000) / (10000 - bps));
}
export type Receipt = {
  id: string;
  enrollment_id: string;
  paid_on: string;
  amount: number;
  method: string;
  kind: string;
  gross: number;
  fee: number;
  actual_fee: number | null;
  cleared_on: string | null;
  reversed_by: string | null;
};
export function ledger(
  rows: Receipt[],
  price: number,
  entry: number,
  due: string | null,
  entryDue: string | null,
  seat: string,
  today: string,
  installments = 1,
  method = "pix",
) {
  const active = rows.filter((r) => !r.reversed_by);
  const paid = active.reduce((s, r) => s + r.amount, 0);
  const cash = active.reduce(
    (s, r) => s + (r.cleared_on ? r.gross - (r.actual_fee ?? r.fee) : 0),
    0,
  );
  const deposit = active.reduce(
    (s, r) => s + (r.kind === "entrada" ? r.amount : 0),
    0,
  );
  const balance = seat === "cancelada" ? 0 : price - paid;
  const review = seat === "legado" && price > 0 && active.length === 0;
  // A compra no cartão vence para a empresa na data da operação.
  const count =
    method === "cartao_credito" ? 1 : Math.max(1, installments || 1);
  const installment = Math.floor((price - entry) / count);
  let matured = 0;
  if (due && due < today) {
    const [year, month, day] = due.split("-").map(Number);
    for (let i = 0; i < count; i++) {
      const last = new Date(Date.UTC(year, month + i, 0)).getUTCDate();
      const date = new Date(Date.UTC(year, month - 1 + i, Math.min(day, last)));
      if (date.toISOString().slice(0, 10) >= today) break;
      matured +=
        i === count - 1 ? price - entry - i * installment : installment;
    }
  }
  const overdue =
    review || !balance
      ? 0
      : Math.min(
          balance,
          (entryDue && entryDue < today ? Math.max(0, entry - deposit) : 0) +
            Math.max(0, matured - (paid - deposit)),
        );
  const late = overdue > 0;
  const status = review
    ? "Conferir recebimentos anteriores"
    : seat === "cancelada"
      ? "Cancelado"
      : !price
        ? "Cortesia"
        : !balance
          ? "Quitado"
          : late
            ? "Inadimplente"
            : paid > 0
              ? "Parcialmente pago"
              : seat !== "pendente"
                ? "Vaga reservada"
                : "Aguardando pré-matrícula";
  return {
    active,
    paid,
    cash,
    deposit,
    balance,
    review,
    overdue,
    late,
    status,
  };
}

type LeadTiming={stage:string;follow_up:string|null;last_contact?:string|null};
export const activeLead=(l:LeadTiming)=>!["convertido","perdido"].includes(l.stage);
export function leadPriority(l:LeadTiming,now:number,today:string){
 if(!activeLead(l))return 4;
 if(l.follow_up){const follow=Date.parse(l.follow_up);if(follow<now)return 0;if(new Date(follow).toLocaleDateString("en-CA",{timeZone:"America/Araguaina"})===today)return 1}
 if(l.stage==="novo"&&!l.last_contact)return 2;
 return 3;
}
export const leadPriorityLabel=(n:number)=>["Retorno atrasado","Retorno hoje","Primeiro contato","Negociação ativa","Encerrado"][n]??"";

/** A máscara limita a entrada nacional, mas aceita colagem com +55. */
export function formatPhoneBR(value:string) {
 let d=value.replace(/\D/g,"");
 if(d.length>11&&d.startsWith("55"))d=d.slice(2);
 d=d.slice(0,11);
 if(!d)return "";
 if(d.length<=2)return "("+d;
 const local=d.slice(2),split=local.length>8?5:4;
 return "("+d.slice(0,2)+") "+local.slice(0,split)+(local.length>split?"-"+local.slice(split):"");
}
