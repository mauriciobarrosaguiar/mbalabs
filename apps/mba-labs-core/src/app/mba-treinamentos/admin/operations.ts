export const stages = {
  novo: "Novo lead",
  contato: "Contato realizado",
  negociacao: "Em negociação",
  aguardando: "Aguardando pagamento",
  convertido: "Convertido",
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
  const late = Boolean(
    balance &&
    ((due && due < today) || (entry > deposit && entryDue && entryDue < today)),
  );
  const status =
    seat === "cancelada"
      ? "Cancelado"
      : !price
        ? "Cortesia"
        : !balance
          ? "Quitado"
          : late
            ? "Inadimplente"
            : paid > deposit
              ? "Pagamento parcial"
              : seat !== "pendente"
                ? "Vaga reservada"
                : "Aguardando pré-matrícula";
  return { active, paid, cash, deposit, balance, late, status };
}
