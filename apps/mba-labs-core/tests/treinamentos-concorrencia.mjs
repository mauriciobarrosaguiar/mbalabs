// Windows, PostgreSQL 18 e pg. Nenhuma conexão a bancos pré-existentes.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { Client } = createRequire(import.meta.url)("pg");
const dir = mkdtempSync(join(tmpdir(), "mba-isolado-"));
const bin = join(process.env.ProgramFiles, "PostgreSQL", "18", "bin");
const config = {
  user: "postgres",
  host: "127.0.0.1",
  port: 41539,
  database: "postgres",
  password: crypto.randomUUID(),
};
const pw = join(dir, "local.txt"),
  data = join(dir, "data");
const ctl = (...args) =>
  execFileSync(join(bin, "pg_ctl.exe"), ["-D", data, ...args], {
    stdio: "ignore",
  });
let started = false;
const a = new Client(config),
  b = new Client(config);
try {
  writeFileSync(pw, config.password);
  execFileSync(
    join(bin, "initdb.exe"),
    [
      "-D",
      data,
      "-U",
      "postgres",
      "-E",
      "UTF8",
      "--locale=C",
      "--auth=scram-sha-256",
      "--pwfile=" + pw,
    ],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
  ctl("-l", join(dir, "log"), "-o", "-h 127.0.0.1 -p 41539", "-w", "start");
  started = true;
  await Promise.all([a.connect(), b.connect()]);
  const db = {
    exec: (sql) => a.query(sql),
    query: (...args) => a.query(...args),
  };
  const uuid = () => crypto.randomUUID();
  const owner = uuid(),
    sales = uuid(),
    finance = uuid(),
    session = uuid();
  const source = (name) =>
    readFileSync("docs/mba-treinamentos-" + name + ".sql", "utf8");
  const one = async (sql) => (await db.query(sql)).rows[0];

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
  };
  await a.query("begin");
  await run(finance, "pay", e, pay);
  const contending = assert.rejects(
    b.query("select mba_training_command($1,$2,$3,'pay',$4,$5)", [
      finance,
      owner,
      uuid(),
      other,
      JSON.stringify(pay),
    ]),
    /full/,
  );
  let waiting = false;
  for (let i = 0; i < 100 && !waiting; i++) {
    const result = await a.query(
      "select pg_backend_pid()=any(pg_blocking_pids($1)) waiting",
      [b.processID],
    );
    waiting = result.rows[0].waiting;
  }
  await a.query("commit");
  await contending;
  assert.equal(waiting, true);
  assert.equal(
    (await one("select count(*)::int n from mba_training_receipts")).n,
    1,
  );
  assert.equal(
    (
      await one(
        "select count(*)::int n from mba_training_enrollments where seat='paga'",
      )
    ).n,
    1,
  );
  console.log(
    "OK última vaga disputada por duas conexões, uma reserva e um pagamento",
  );
} finally {
  await Promise.allSettled([a.end(), b.end()]);
  if (started) ctl("-m", "fast", "-w", "stop");
  rmSync(dir, { recursive: true, force: true });
}
