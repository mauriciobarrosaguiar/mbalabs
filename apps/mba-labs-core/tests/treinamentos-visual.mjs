// Executar da pasta do app com build local limpo, sem arquivos de ambiente.
import { inflateSync } from "node:zlib";
import { PDFDocument, PDFRawStream } from "pdf-lib";
import { chromium } from "playwright";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
for (const name of [
  ".env",
  ".env.local",
  ".env.production",
  ".env.production.local",
])
  assert.ok(!existsSync(name));
const owner = crypto.randomUUID(),
  actor = crypto.randomUUID(),
  session = crypto.randomUUID(),
  enrollment = crypto.randomUUID();
const host = "127.0.0.1",
  base = "http://127.0.0.1:41426",
  panel = base + "/mba-treinamentos/admin";
const payment = crypto.randomUUID();
let paid = true;
let role = "admin",
  sales = true;
const server = createServer((req, res) => {
  const path = new URL(req.url, base).pathname.split("/").at(-1);
  const id = role === "admin" ? owner : actor;
  const data = {
    user: {
      id,
      email: "test@example.test",
      email_confirmed_at: "2026-01-01",
      app_metadata: {},
      user_metadata: {},
      aud: "authenticated",
    },
    core_usuarios: [{ tipo: "super_admin", status: "ativo" }],
    mba_training_staff: [
      {
        id: actor,
        name: "Teste",
        email: "test@example.test",
        profile: role,
        rights: [sales ? "crm" : "finance"],
        enabled: true,
        all_leads: false,
      },
    ],
    mba_training_sessions: [
      {
        id: session,
        title: "Turma isolada",
        city: "Palmas",
        starts_on: "2027-01-29",
        ends_on: "2027-01-31",
        capacity: 4,
        total_hours: 24,
        curriculum_version: 3,
      },
    ],
    mba_training_leads: [
      {
        id: crypto.randomUUID(),
        name: "Contato de teste",
        agent: actor,
        phone: "5563999999999",
        city: "Palmas",
        uf: "TO",
        source: "Site",
        stage: "novo",
        course: "Piloto",
        session_id: session,
        created_at: "2026-01-01",
        offer: 269700,
      },
    ],
    mba_training_students: [
      {
        id: actor,
        full_name: "Aluno isolado",
        ra: 1,
        birth_date: "1990-01-01",
        cpf: "52998224725",
        street: "Teste",
        address_number: "1",
        district: "Teste",
        municipality: "Palmas",
        state: "TO",
        postal_code: "77000000",
      },
    ],
    mba_training_enrollments: [
      {
        id: enrollment,
        rm: 1,
        student_id: actor,
        session_id: session,
        payment_method: "pix",
        entry_due_on: "2026-01-01",
        entry_method: "pix",
        payment_installments: 1,
        seat: paid ? "paga" : "pendente",
        payment_plan_version: 1,
        entry_cents: 39700,
        agreed_price_cents: 269700,
        payment_due_on: "2027-01-29",
      },
    ],
    mba_training_receipts: !paid
      ? []
      : [
          {
            id: payment,
            enrollment_id: enrollment,
            paid_on: "2026-01-01",
            kind: "entrada",
            amount: 39700,
            gross: 39700,
            fee: 0,
            method: "pix",
            cleared_on: "2026-01-01",
          },
        ],
  };
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(data[path] ?? []));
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
    env: {
      ...process.env,
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:41425",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "local-only",
      SUPABASE_SERVICE_ROLE_KEY: "local-only",
      MBA_TRAINING_OWNER_USER_ID: owner,
      MBA_TRAINING_CORPORATE_PRICES: JSON.stringify({caar:70000,packages:{4:500000,6:600000,8:700000,10:800000}}),
    },
    stdio: "inherit",
  },
);
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  for (let i = 0; i < 40; i++) {
    try {
      await fetch(base + "/mba-treinamentos/brand-v2/favicon.png");
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  const page = await browser.newPage();
  page.setDefaultTimeout(4500);
  await page.route("**/*", (route) =>
    route.request().url().startsWith(base) ? route.continue() : route.abort(),
  );
  await page.goto(panel);
  assert.match(page.url(), /login/);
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
  if(process.env.MBA_TEST_QUOTE_ONLY==="1"){
    await page.goto(panel+"?tab=corporativo");
    const input=page.getByLabel("Deslocamento (R$)",{exact:true});
    await input.fill("");
    for(const [digit,expected] of [["1","0,01"],["0","0,10"],["0","1,00"],["0","10,00"]]){
      await input.pressSequentially(digit);
      assert.equal(await input.inputValue(),expected);
    }
    const logistics=page.locator("dt").filter({hasText:/^Logística$/}).first().locator("xpath=following-sibling::dd[1]");
    assert.match(await logistics.innerText(),/10,00/);
    console.log("OK moeda progressiva e cálculo logístico no orçamento");
  }else{
  async function pdfText(route) {
    const res = await page.request.get(panel + route, { maxRedirects: 0 });
    assert.equal(res.status(), 200);
    assert.match(res.headers()["cache-control"], /no-store/);
    const doc = await PDFDocument.load(await res.body());
    return doc.context
      .enumerateIndirectObjects()
      .flatMap(([, obj]) => {
        if (
          !(obj instanceof PDFRawStream) ||
          !obj.dict.toString().includes("FlateDecode")
        )
          return [];
        const raw = inflateSync(obj.contents).toString("latin1");
        return [...raw.matchAll(/<([0-9A-F]+)> Tj/gi)].map((m) =>
          Buffer.from(m[1], "hex").toString("latin1"),
        );
      })
      .join(" ");
  }
  assert.match(await pdfText("/recibo/" + payment), /397,00/);
  const confirmed = await pdfText("/contrato/" + enrollment);
  assert.match(confirmed, /Pré-matrícula recebida/);
  assert.match(confirmed, /2\.300,00/);
  paid = false;
  const pending = await pdfText("/contrato/" + enrollment);
  assert.match(pending, /Pré-matrícula pendente/);
  assert.doesNotMatch(pending, /Pagamento confirmado/);
  assert.match(pending, /2\.697,00/);
  paid = true;
  console.log("OK recibo, contrato pago e pendente");
  for (role of ["admin", "comercial", "financeiro"]) {
    sales = role !== "financeiro";
    if (role === "comercial") {
      const res = await page.request.get(panel + "/recibo/" + payment, {
        maxRedirects: 0,
      });
      assert.equal(res.status(), 404);
    }
    for (const width of [360, 1366]) {
      await page.setViewportSize({ width, height: 840 });
      for (const tab of role === "admin"
        ? ["crm", "caixa", "equipe", "inicio", "agenda"]
        : ["crm", "caixa"]) {
        await page.goto(panel + "?tab=" + tab);
        const body = await page.locator("body").innerText();
        const expected = role === "admin" ? tab : sales ? "crm" : "caixa";
        const needle = {
          crm: "Contato de teste",
          caixa: "Aluno isolado",
          equipe: "Vincular conta",
          inicio: "Comercial e matrículas",
          agenda: "Agendar turma",
        }[expected];
        assert.ok(
          body.includes(needle),
          role + " " + tab + " " + body.slice(0, 190),
        );
        if (role !== "admin")
          assert.ok(
            !body.includes(sales ? "Aluno isolado" : "Contato de teste"),
          );
        if (expected === "crm") {
          await page.getByRole("button",{name:"Novo lead"}).click();
          const phone = page.locator("dialog[open] input[name=phone]");
          await phone.waitFor({ state: "visible" });
          await page.getByRole("button",{name:"Fechar",exact:true}).click();
          await page.getByRole("button",{name:"Ver detalhes"}).first().click();
          await page.getByRole("button",{name:"Converter em aluno"}).waitFor();
          await page.getByRole("button",{name:"Fechar",exact:true}).click();
        }
        if (expected === "caixa") {
          assert.match(body, /2\.300,00/);
          await page
            .getByText("Registrar pagamento", { exact: true })
            .first()
            .click();
        }
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        );
        assert.ok(
          overflow <= 1,
          role + " " + width + " " + tab + " overflow " + overflow,
        );
        console.log("OK", role, width, tab);
      }
    }
  }
  }
} finally {
  await browser?.close();
  child.kill();
  server.close();
}
