// Node 24. Executar da raiz com @electric-sql/pglite instalado em diretório temporário via NODE_PATH.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");
const db = new PGlite();
const uuid = () => crypto.randomUUID();
const owner = uuid(),
  sales = uuid(),
  finance = uuid(),
  session = uuid();
const source = (name) =>
  readFileSync("docs/mba-treinamentos-" + name + ".sql", "utf8");
const one = async (sql) => (await db.query(sql)).rows[0];
try {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
insert into auth.users values ('${owner}','owner@example.test',now()),('${sales}','sales@example.test',now()),('${finance}','finance@example.test',now());
create table mba_training_sessions(id uuid primary key,capacity integer,title text,city text,starts_on date,ends_on date default '2099-01-01',aircraft_model text);
create table mba_training_certificates(enrollment_id uuid);
insert into mba_training_sessions(id,capacity) values ('${session}',1);
create table mba_training_students(id uuid primary key default gen_random_uuid(),full_name text,phone text,email text,municipality text,state text,created_by uuid);
create table mba_training_enrollments(id uuid primary key default gen_random_uuid(),student_id uuid references mba_training_students,session_id uuid references mba_training_sessions,created_by uuid,agreed_price_cents integer,payment_method text,payment_due_on date,payment_terms text,payment_installments integer,commercial_updated_by uuid,commercial_updated_at timestamptz,unique(student_id,session_id));`);
  await db.exec(source("payment-plan"));
  await db.exec(source("20261216-operacao"));
  await db.exec(source("edit-contact"));
  const run = async (actor, op, id, data, key = uuid()) =>
    (
      await db.query("select mba_training_command($1,$2,$3,$4,$5,$6) as id", [
        actor,
        owner,
        key,
        op,
        id,
        JSON.stringify(data),
      ])
    ).rows[0].id;
  for (const [id, name, profile, right] of [
    [sales, "sales", "comercial", "crm"],
    [finance, "finance", "financeiro", "finance"],
  ])
    await run(owner, "staff", id, {
      name,
      email: name + "@example.test",
      profile,
      rights: [right],
      all: false,
      enabled: true,
    });
  const lead = {
    name: "Teste isolado",
    phone: "5563999999900",
    city: "Palmas",
    uf: "TO",
    course: "Piloto",
    source: "Site",
    agent: sales,
  };
  const first = uuid(),
    second = uuid();
  await run(sales, "lead", first, lead);
  await assert.rejects(run(sales, "lead", uuid(), lead), /duplicate/);
  await assert.rejects(run(finance, "contact", first, {}), /denied/);
  await assert.rejects(run(sales, "staff", sales, {}), /denied/);
  await run(sales, "contact", first, {
    stage: "negociacao",
    notes: "Retornar",
    follow: "2027-01-01T14:00:00Z",
  });
  assert.ok(
    (
      await one(
        "select follow_up from mba_training_leads where stage='negociacao'",
      )
    ).follow_up,
  );
  const update=(actor,id,data,key=uuid())=>db.query("select mba_training_update_contact($1,$2,$3,'contact',$4,$5)",[actor,owner,key,id,JSON.stringify(data)]);
  const contactEdit={stage:"negociacao",notes:"Contato atualizado",follow:"2027-01-01T14:00:00Z",offer:269700,edit:{name:"Contato revisado",phone:lead.phone,city:"Araguaína",uf:"TO",course:"Piloto",email:null,source:"Site",session:null}};
  const editKey=uuid();
  await update(sales,first,contactEdit,editKey);
  assert.equal((await one("select city from mba_training_leads where id='"+first+"'")).city,"Araguaína");
  await assert.rejects(update(sales,first,{...contactEdit,edit:{...contactEdit.edit,agent:finance}}),/denied/);
  await assert.rejects(update(finance,first,contactEdit),/denied/);
  await update(sales,first,{...contactEdit,edit:{...contactEdit.edit,city:"Palmas"}});
  await update(sales,first,contactEdit,editKey);
  assert.equal((await one("select city from mba_training_leads where id='"+first+"'")).city,"Palmas");
  assert.equal((await one("select detail->'previous_contact'->>'city' city from mba_training_events where id='"+editKey+"'")).city,"Palmas");
  const terms = {
    session,
    p_price: 269700,
    p_entry: 39700,
    p_entry_method: "pix",
    p_entry_due: "2026-01-01",
    p_method: "pix",
    p_installments: 1,
    p_due: "2027-01-01",
  };
  const e = await run(sales, "convert", first, terms);
  assert.equal(await run(sales, "convert", first, terms), e);
  assert.equal(
    (
      await one(
        "select count(*)::int n from mba_training_enrollments where seat='pendente'",
      )
    ).n,
    1,
  );
  await run(sales, "lead", second, { ...lead, phone: "5563999999901" });
  await assert.rejects(update(sales,second,contactEdit),/duplicate/);
  assert.equal((await one("select stage from mba_training_leads where id='"+second+"'")).stage,"novo");
  await assert.rejects(
    run(sales, "convert", second, { ...terms, p_entry: 300000 }),
  );
  assert.equal(
    (await one("select count(*)::int n from mba_training_students")).n,
    1,
  );
  const other = await run(sales, "convert", second, terms);
  const pay = {
      kind: "entrada",
      method: "pix",
      amount: 39700,
      gross: 39700,
      fee: 0,
      date: "2026-01-01",
    },
    key = uuid();
  await assert.rejects(run(sales, "pay", e, pay), /denied/);
  await run(finance, "pay", e, pay, key);
  await run(finance, "pay", e, pay, key);
  await assert.rejects(run(finance, "pay", other, pay), /full/);
  const due = async () =>
    Number(
      (
        await one(
          "select 269700-coalesce(sum(amount),0) due from mba_training_receipts where reversed_by is null",
        )
      ).due,
    );
  assert.equal(await due(), 230000);
  await run(finance, "pay", e, {
    ...pay,
    kind: "saldo",
    amount: 30000,
    gross: 30000,
  });
  assert.equal(await due(), 200000);
  const card = uuid();
  await run(
    finance,
    "pay",
    e,
    {
      ...pay,
      kind: "saldo",
      method: "cartao_credito",
      amount: 200000,
      gross: 210527,
      fee: 10527,
    },
    card,
  );
  assert.equal(await due(), 0);
  await run(finance, "clear", e, {
    receipt: card,
    date: "2026-01-02",
    fee: 10500,
  });
  await run(finance, "reverse", e, { receipt: card, notes: "Correção" });
  assert.equal(await due(), 200000);
  await run(owner, "cancel", e, { notes: "Desistência", retain: 0 });
  await run(finance, "pay", other, pay);
  const third = uuid(),
    enrollKey = uuid();
  await db.query("insert into mba_training_students(id) values($1)", [third]);
  const enrolled = await run(owner, "enroll", third, terms, enrollKey);
  assert.equal(await run(owner, "enroll", third, terms, enrollKey), enrolled);
  await assert.rejects(
    run(owner, "reserve", enrolled, { notes: "Sem vaga" }),
    /full/,
  );
  const edit = {
    notes: "Alterar local",
    title: "Turma",
    city: "Palmas/TO",
    venue: "Local teste",
    start: "2099-01-01",
    end: "2099-01-02",
    capacity: 2,
    cancel: false,
  };
  await assert.rejects(run(sales, "session", session, edit), /denied/);
  await assert.rejects(
    run(owner, "session", session, { ...edit, cancel: true }),
    /active/,
  );
  await run(owner, "session", session, edit);
  assert.equal(
    (await one("select capacity from mba_training_sessions")).capacity,
    2,
  );
  await db.exec(source("site-capture"));
  const capture=(phone,course,fingerprint="a".repeat(64))=>db.query("select mba_training_capture_interest($1,$2,$3,$4,$5,$6,$7,$8,$9)",[owner,"Teste site",phone,"Palmas","TO",course,"Produtor rural","Nunca pilotei",fingerprint]);
  await db.exec("set role service_role");
  await capture(lead.phone,"Piloto de drone agrícola");
  await capture(lead.phone,"Piloto de drone agrícola");
  await capture(lead.phone,"Piloto de drone agrícola + CAAR");
  await capture("5563988888877","Piloto de drone agrícola");
  assert.equal((await one("select count(*)::int n from mba_training_events where action='site_interest'")).n,3);
  assert.equal((await one("select stage from mba_training_leads where phone='5563999999900'")).stage,"convertido");
  assert.equal((await one("select stage from mba_training_leads where phone='5563988888877'")).stage,"novo");
  await assert.rejects(capture("invalid","Piloto de drone agrícola"),/invalid/);
  await db.exec("reset role");
  await db.exec("set role anon");
  await assert.rejects(capture("5563988888877","Piloto de drone agrícola"),/permission denied/);
  await assert.rejects(update(sales,first,contactEdit),/permission denied/);
  await db.exec("reset role");
  await db.exec("set role authenticated");
  await assert.rejects(capture("5563988888877","Piloto de drone agrícola"),/permission denied/);
  await assert.rejects(
    db.query("select * from mba_training_leads"),
    /permission denied/,
  );
  await assert.rejects(run(owner, "reserve", other, {}), /permission denied/);
  console.log(
    "OK CRM, conversão, rollback, reserva, lotação, recebimentos, conciliação, estorno, desistência e permissões",
  );
} catch (e) {
  console.error(e.message, e.where);
  process.exitCode = 1;
} finally {
  await db.close();
}
