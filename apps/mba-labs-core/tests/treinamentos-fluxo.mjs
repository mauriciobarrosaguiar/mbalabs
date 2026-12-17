import { chromium } from "playwright";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
for (const name of [
  ".env",
  ".env.local",
  ".env.production",
  ".env.production.local",
])
  assert.ok(!existsSync("apps/mba-labs-core/" + name));
// Windows, PostgreSQL 18 e pg. Nenhuma conexão a bancos pré-existentes.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { Client } = process.env.MBA_USE_PGLITE==="1"?{}:createRequire(import.meta.url)("pg");
// O adaptador HTTP simula o Supabase. As ações usam PostgreSQL temporário real.
const dir = mkdtempSync(join(tmpdir(), "mba-isolado-"));
const isolated=process.env.MBA_USE_PGLITE==="1";
const bin = join(process.env.ProgramFiles??"", "PostgreSQL", "18", "bin");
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
const pgLite=isolated?new PGlite():null;
const a=pgLite??new Client(config),b=pgLite??new Client(config);
try {
  if(!isolated){writeFileSync(pw, config.password);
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
  await Promise.all([a.connect(), b.connect()]);}
  const db = {
    exec: (sql) => pgLite?pgLite.exec(sql):a.query(sql),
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
  await db.exec(source("site-capture"));
  await db.exec(source("edit-contact"));
  await db.exec(readFileSync("supabase/migrations/20261217111646_mba_training_versioned_contracts.sql","utf8"));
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

  await db.exec(
    "alter table mba_training_enrollments add column rm integer generated always as identity; update mba_training_sessions set title='Turma isolada',city='Palmas/TO',starts_on='2099-01-01'; grant execute on function mba_training_command(uuid,uuid,uuid,text,uuid,jsonb) to service_role",
  );
  await db.exec("grant select,insert,update on mba_training_students,mba_training_sessions,mba_training_enrollments to service_role");
  await b.query("set role service_role");
  const host = "127.0.0.1",
    base = "http://127.0.0.1:41426",
    panel = base + "/mba-treinamentos/admin";
  let operator = sales;
  const server = createServer(async (req, res) => {
    res.setHeader("content-type", "application/json");
    try {
      const url = new URL(req.url, base),
        path = url.pathname.split("/").at(-1);
      let value = [];
      if (path === "user")
        value = {
          id: operator,
          email: (operator === sales ? "sales" : "finance") + "@example.test",
          email_confirmed_at: "2026-01-01",
          app_metadata: {},
          user_metadata: {},
          aud: "authenticated",
        };
      else if (path === "mba_training_command" || path === "mba_training_update_contact") {
        let raw = "";
        for await (const part of req) raw += part;
        const d = JSON.parse(raw);
        assert.equal(d.actor_id, operator);
        value = (
          await b.query("select "+path+"($1,$2,$3,$4,$5,$6) id", [
            operator,
            d.owner_id,
            d.request_id,
            d.op,
            d.target_id,
            d.d,
          ])
        ).rows[0].id;
        console.log("RPC", d.op);
      } else if(path==="mba_training_capture_interest") {
        let raw="";for await(const part of req) raw+=part;const d=JSON.parse(raw);
        await b.query("select mba_training_capture_interest($1,$2,$3,$4,$5,$6,$7,$8,$9)",[d.p_owner,d.p_name,d.p_phone,d.p_city,d.p_uf,d.p_course,d.p_profile,d.p_experience,d.p_fingerprint]);value=null;
      } else if (
        [
          "mba_training_sessions",
          "mba_training_students",
          "mba_training_enrollments",
          "mba_training_receipts",
          "mba_training_events",
          "mba_training_staff",
          "mba_training_leads",
        ].includes(path)
      ) {
        value = (await a.query("select * from " + path)).rows;
        if (path === "mba_training_sessions")
          for (const r of value) {
            r.starts_on = new Date(r.starts_on).toISOString().slice(0, 10);
            r.ends_on = new Date(r.ends_on).toISOString().slice(0, 10);
          }
        if (path === "mba_training_staff")
          value = value.filter((r) => r.id === operator);
      }
      res.end(
        JSON.stringify(value, (k, v) =>
          k.endsWith("_on") && typeof v === "string" ? v.slice(0, 10) : v,
        ),
      );
    } catch (e) {
      console.log(e.message);
      res.statusCode = 400;
      res.end(JSON.stringify({ message: e.message }));
    }
  });
  await new Promise((resolve, reject) =>
    server.once("error", reject).listen(41425, host, resolve),
  );
  const child = spawn(
    process.execPath,
    [
      createRequire(import.meta.url).resolve("next/dist/bin/next"),
      "start",
      "-H",
      host,
      "-p",
      "41426",
    ],
    {
      cwd: "apps/mba-labs-core",
      env: {
        ...process.env,
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:41425",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "local-only",
        SUPABASE_SERVICE_ROLE_KEY: "local-only",
        MBA_TRAINING_OWNER_USER_ID: owner,
      },
      stdio: "inherit",
    },
  );
  let browser;
  try {
    browser = await chromium.launch(process.env.MBA_CHROMIUM_PATH?{executablePath:process.env.MBA_CHROMIUM_PATH,args:["--no-sandbox"]}:{channel:"chrome"});
    for (let i = 0; i < 40; i++) {
      try {
        await fetch(base + "/mba-treinamentos/brand-v2/favicon.png");
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 250));
      }
    }
    const page = await browser.newPage();
    page.setDefaultTimeout(12000);
    await page.route("**/*", (route) =>
      route.request().url().startsWith(base) ? route.continue() : route.abort(),
    );

    const value =
      "base64-" +
      Buffer.from(
        JSON.stringify({
          access_token: "isolated",
          refresh_token: "isolated",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: { id: owner },
        }),
      ).toString("base64url");
    await page
      .context()
      .addCookies([{ name: "sb-127-auth-token", value, url: base }]);

    const click = (t) => page.getByText(t, { exact: true }).first().click();
    const field = (n) =>
      page.locator('form [name="' + n + '"]:visible').first();
    async function submit(t) {
      const button = page.getByRole("button", { name: t, exact: true });

      await button.click();
      await page.getByText("Salvo com sucesso.", { exact: true }).waitFor();
      await page.goto(panel);
    }
    await page.goto(panel);
    await page.getByRole("button",{name:"Novo lead"}).click();
    await field("name").fill("Contato Isolado");
    await field("phone").fill("63999999999");
    await field("city").fill("Palmas");
    await field("session").selectOption(session);
    await field("offer").pressSequentially("269700");
    assert.equal(await field("offer").inputValue(), "2697,00");
    await submit("Salvar lead");
    await page.getByRole("button",{name:"Ver detalhes"}).first().click();
    await page.getByText("Editar dados do contato e oportunidade",{exact:true}).click();
    await page.locator("dialog[open] input[name=edit_city]").fill("Araguaína");
    await page.locator("dialog[open] select[name=stage]").selectOption("negociacao");
    await field("notes").fill("Contato isolado");
    await field("follow").fill("2098-12-01T11:30");
    await submit("Salvar alterações");
    assert.equal(
      (await one("select stage from mba_training_leads")).stage,
      "negociacao",
    );
    assert.equal((await one("select city from mba_training_leads")).city,"Araguaína");
    await page.getByRole("button",{name:"Ver detalhes"}).first().click();
    await click("Converter em aluno");
    await field("payment_mode").selectOption("entrada");
    await field("entry").pressSequentially("39700");
    assert.equal(await field("entry").inputValue(), "397,00");
    assert.equal(await field("payment_due_on").inputValue(), "2099-01-01");
    await submit("Confirmar matrícula");
    assert.equal(
      (await one("select seat from mba_training_enrollments")).seat,
      "pendente",
    );
    operator = finance;
    await page.goto(panel);
    await page.locator("[data-receipt-card]>summary").first().click();
    await click("Registrar pagamento");
    assert.equal(await field("amount").inputValue(), "397,00");
    await submit("Confirmar recebimento");
    assert.equal(
      (await one("select seat from mba_training_enrollments")).seat,
      "paga",
    );
    assert.match(await page.locator("body").innerText(), /2\.300,00/);
    await page.locator("[data-receipt-card]>summary").first().click();
    await click("Registrar pagamento");
    await submit("Confirmar recebimento");
    assert.equal(
      Number((await one("select sum(amount) n from mba_training_receipts")).n),
      269700,
    );
    assert.match(await page.locator("body").innerText(), /Quitado/);
    await page.goto(base+"/mba-treinamentos");
    const publicForm=page.locator("form").filter({hasText:"Tenho interesse"});
    await publicForm.locator("[name=name]").fill("Lead Site Isolado");
    await publicForm.locator("[name=phone]").fill("63988888888");
    await publicForm.locator("[name=city]").fill("Palmas");
    await publicForm.locator("[name=course]").selectOption("Piloto de drone agrícola");
    await publicForm.locator("[name=consent]").check();
    const waRequest=page.waitForRequest(r=>r.url().startsWith("https://wa.me/"));
    await publicForm.getByRole("button",{name:"Registrar e abrir WhatsApp"}).click();
    await waRequest;
    assert.equal((await one("select stage from mba_training_leads where phone='5563988888888'")).stage,"novo");
    console.log("OK captação pública antes de abrir WhatsApp");
    console.log(
      "OK navegador + Next + PostgreSQL, login e transporte Supabase simulados",
    );
  } finally {
    await browser?.close();
    child.kill();
    server.close();
  }
} finally {
  if(pgLite)await pgLite.close();else await Promise.allSettled([a.end(), b.end()]);
  if (started) ctl("-m", "fast", "-w", "stop");
  rmSync(dir, { recursive: true, force: true });
}
