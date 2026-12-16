import test from "node:test";
import assert from "node:assert/strict";
import {
  cardGross,
  ledger,
  mask,
  phoneBR,
} from "../src/app/mba-treinamentos/admin/operations.ts";
test("centavos progressivos sem ponto flutuante", () => {
  assert.deepEqual(["1", "10", "100", "1000", "2.697,00"].map(mask), [
    "0,01",
    "0,10",
    "1,00",
    "10,00",
    "2697,00",
  ]);
});
test("telefone nacional e internacional", () => {
  assert.equal(phoneBR("(63) 99999-9900"), phoneBR("+55 63 99999-9900"));
});
test("cartão cobre taxa fixa e percentual com arredondamento para cima", () => {
  assert.equal(cardGross(230000, 500, 100), 242211);
  assert.throws(() => cardGross(230000, 10000, 0));
});
test("entrada, parcial, cartão a receber e estorno", () => {
  const entry = {
    amount: 39700,
    gross: 39700,
    kind: "entrada",
    cleared_on: "2026-01-01",
    fee: 0,
  };
  const card = { amount: 230000, gross: 242106, kind: "saldo", fee: 12106 };
  const read = (rows) =>
    ledger(
      rows,
      269700,
      39700,
      "2027-01-01",
      "2026-01-01",
      "paga",
      "2026-10-01",
    );
  assert.equal(read([]).late, true);
  assert.equal(read([entry]).balance, 230000);
  assert.equal(read([entry, card]).cash, 39700);
  assert.equal(read([entry, card]).balance, 0);
  assert.equal(
    read([entry, { ...card, cleared_on: "2026-01-02", actual_fee: 12100 }])
      .cash,
    269706,
  );
  assert.equal(
    read([entry, { ...card, reversed_by: "event" }]).balance,
    230000,
  );
});
