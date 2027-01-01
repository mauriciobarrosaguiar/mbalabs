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
const trainingLead=crypto.randomUUID(),serviceLead=crypto.randomUUID();let trainingStage="novo",serviceStage="novo";const quoteRows=[],moves=[];
let paid = true;
let role = "admin",
  sales = true;
const authChecks={generated:null,changed:null,recovery:0,audits:[]};
const testPassword="Original-Teste!1234";
const server = createServer(async (req, res) => {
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
        rights: [role==="academico"?"academic":sales ? "crm" : "finance"],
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
        id: trainingLead,
        name: "Contato de teste",
        agent: actor,
        phone: "5563999999999",
        city: "Palmas",
        uf: "TO",
        source: "Site",
        stage: trainingStage,
        course: "Piloto",
        session_id: session,
        created_at: "2026-01-01",
        offer: 269700,
      },
    ],
    mba_agro_service_leads:[{id:serviceLead,name:"Fazenda de teste",agent:actor,phone:"5563999999998",city:"Palmas",uf:"TO",source:"WhatsApp",stage:serviceStage,service:"pulverizacao",farm:"Fazenda",created_at:"2026-01-01",offer:quoteRows.at(-1)?.total??null}],
    mba_agro_service_quotes:quoteRows,
    mba_training_events:moves,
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
  if(process.env.MBA_TEST_PASSWORD_ONLY==="1"){
    const url=new URL(req.url,base),authUser={...data.user,id:actor,email:"test@example.test"};
    let body={};if(req.method!=="GET"){let raw="";for await(const part of req)raw+=part;if(raw)body=JSON.parse(raw);}
    if(url.pathname.includes("/auth/v1/admin/users/")&&path===actor){
      if(req.method==="PUT")authChecks.generated=body.password;
      return res.end(JSON.stringify(authUser));
    }
    if(path==="core_usuarios"&&url.searchParams.get("auth_user_id")==="eq."+actor)return res.end(JSON.stringify([{tipo:"admin_empresa",status:"bloqueado"}]));
    if(path==="recover"){authChecks.recovery++;return res.end("{}");}
    if(path==="token"){
      if(body.password!==testPassword){res.statusCode=400;return res.end(JSON.stringify({message:"Invalid login credentials",code:"invalid_credentials"}));}
      const token="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9."+Buffer.from(JSON.stringify({sub:id,exp:Math.floor(Date.now()/1000)+3600})).toString("base64url")+".signature";
      return res.end(JSON.stringify({access_token:token,refresh_token:"fixture-only",expires_in:3600,token_type:"bearer",user:data.user}));
    }
    if(path==="user"&&req.method==="PUT"){authChecks.changed=body.password;return res.end(JSON.stringify(data.user));}
    if(path==="logout"){return res.end("{}");}
    if(path==="mba_training_events"&&req.method==="POST"){authChecks.audits.push(body);return res.end("[]");}
  }
  if(process.env.MBA_TEST_KANBAN_ONLY==="1"&&req.method==="POST"&&["mba_agro_move_lead","mba_agro_service_command"].includes(path)){
    let raw="";for await(const part of req)raw+=part;const body=JSON.parse(raw);
    if(path==="mba_agro_move_lead"){if(body.is_service)serviceStage=body.new_stage;else trainingStage=body.new_stage;moves.push({actor:body.actor_id,target:body.target_id,at_time:new Date().toISOString(),action:body.is_service?"service_stage_move":"stage_move",detail:{stage:body.new_stage,previous_stage:body.old_stage,reason:body.reason}});}
    else if(body.op==="quote"){quoteRows.push({id:body.request_id,lead_id:body.target_id,service:"pulverizacao",area:body.d.area,rate:body.d.rate,fixed:body.d.fixed,total:Math.round(body.d.area*body.d.rate)+body.d.fixed,created_at:new Date().toISOString()});}
    return res.end(JSON.stringify(body.target_id));
  }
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
  if(process.env.MBA_TEST_PASSWORD_ONLY==="1"){
    await page.setViewportSize({width:360,height:850});
    await page.goto(panel+"?tab=equipe");
    await page.getByText("Teste · Administrador",{exact:true}).click();
    await page.getByRole("button",{name:"Gerar senha inicial"}).click();
    await page.getByText("Somente o responsável geral",{exact:false}).waitFor();
    assert.equal(authChecks.generated,null);
    await page.locator("input[name=confirmReset]").check();
    await page.getByRole("button",{name:"Gerar senha inicial"}).click();
    const field=page.getByRole("textbox",{name:"Senha inicial gerada"});
    await field.waitFor();
    assert.equal(await field.inputValue(),authChecks.generated);
    assert.ok(authChecks.generated.length>=24);
    await page.getByRole("button",{name:"Ocultar",exact:true}).click();
    assert.equal(await field.count(),0);
    await page.getByRole("button",{name:"Enviar link de senha"}).click();
    await page.getByText("Link de recuperação solicitado.",{exact:false}).waitFor();
    assert.equal(authChecks.recovery,1);
    await page.goto(panel+"?tab=senha");
    await page.locator('input[name=current]').fill("incorreta");
    await page.locator('input[name=password]').fill("Nova-Senha-Teste!1234");
    await page.locator('input[name=confirmPassword]').fill("Nova-Senha-Teste!1234");
    await page.getByRole("button",{name:"Alterar minha senha"}).click();
    await page.getByText("Senha atual incorreta",{exact:false}).waitFor();
    assert.equal(authChecks.changed,null);
    await page.locator('input[name=current]').fill(testPassword);
    await page.locator('input[name=password]').fill("Nova-Senha-Teste!1234");
    await page.locator('input[name=confirmPassword]').fill("Nova-Senha-Teste!1234");
    await page.getByRole("button",{name:"Alterar minha senha"}).click();
    await page.getByText("Senha alterada.",{exact:false}).waitFor();
    assert.equal(authChecks.changed,"Nova-Senha-Teste!1234");
    assert.ok(authChecks.audits.some(e=>e.action==="password_initial_generated"));
    assert.ok(authChecks.audits.some(e=>e.action==="password_changed"));
    assert.ok(!JSON.stringify(authChecks.audits).includes(authChecks.generated));
    assert.ok(!JSON.stringify(authChecks.audits).includes(authChecks.changed));
    role="comercial";sales=true;
    await page.goto(panel+"?tab=equipe");
    assert.equal(await page.getByRole("button",{name:"Gerar senha inicial"}).count(),0);
    await page.goto(panel+"?tab=senha");assert.equal(await page.locator("h1").innerText(),"Minha senha");
    console.log("OK senha inicial autorizada, recuperação, troca própria, senha incorreta, auditoria sem segredo e acesso comercial");
  }else if(process.env.MBA_TEST_BRAND_ONLY==="1"){
    for(const width of [320,360,768,1366]){
      await page.setViewportSize({width,height:850});
      await page.goto(base+"/mba-treinamentos");
      const logo=page.locator('header img[src="/mba-treinamentos/brand-v3/logo.png"]');
      await logo.waitFor({state:"visible"});
      const result=await logo.evaluate(async el=>{await el.decode();return {w:el.naturalWidth,h:el.naturalHeight,renderW:el.clientWidth,renderH:el.clientHeight,overflow:document.documentElement.scrollWidth-innerWidth}});
      assert.deepEqual([result.w,result.h],[1620,971]);
      assert.ok(Math.abs(result.renderW/result.renderH-1620/971)<0.04,JSON.stringify(result));
      assert.ok(result.overflow<=1,JSON.stringify(result));
      assert.equal(await page.locator('header [class*="brandSubtitle"]').count(),0);
      console.log("OK logomarca pública proporcional",width,result);
    }
  }else if(process.env.MBA_TEST_KANBAN_ONLY==="1"){
    for(const width of [1366,768,360,320]){
     await page.setViewportSize({width,height:850});
     for(const tab of ["inicio","crm","servicos-crm","servico-orcamentos"]){
       await page.goto(panel+"?tab="+tab);
       await page.locator("[data-admin-workspace] h1").waitFor();
       assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=1),tab+" overflow "+width);
       if(tab==="crm"||tab==="servicos-crm")assert.equal(await page.locator('[aria-label="Colunas do funil, role horizontalmente"]>section').count(),6);
       if(width===1366||width===360)await page.screenshot({path:"/tmp/mba-"+tab+"-"+width+".png"});
       console.log("OK layout",tab,width);
     }
    }
    await page.setViewportSize({width:1366,height:850});await page.goto(panel+"?tab=crm");
    const leadCard=page.locator('[data-lead-id="'+trainingLead+'"]');
    const board=page.getByLabel("Colunas do funil, role horizontalmente");
    const destination=page.locator('section[data-stage="contato"]');
    await leadCard.scrollIntoViewIfNeeded();
    const startBox=await leadCard.boundingBox(),targetBox=await destination.boundingBox();
    await page.mouse.move(startBox.x+startBox.width/2,startBox.y+22);
    await page.mouse.down();
    await page.mouse.move(targetBox.x+targetBox.width/2,startBox.y+22,{steps:12});
    await page.locator('[data-kanban-ghost="true"]').waitFor();
    assert.equal(await destination.getAttribute("data-over"),"true");
    await page.mouse.up();
    await page.getByText("Etapa atualizada.",{exact:true}).waitFor();
    await page.waitForFunction(()=>document.querySelector('section[data-stage="contato"] [data-lead-id]'));
    assert.equal(trainingStage,"contato");assert.equal(moves.length,1);
    await page.getByRole("link",{name:"Lista",exact:true}).click();
    await page.getByText("Contato de teste",{exact:true}).first().waitFor();
    await page.getByRole("link",{name:"Kanban",exact:true}).click();
    await page.setViewportSize({width:360,height:850});
    const cdp=await page.context().newCDPSession(page);
    await cdp.send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:1});
    async function touch(type,x,y){await cdp.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"||type==="touchCancel"?[]:[{x:Math.round(x),y:Math.round(y),id:1}]});}
    async function mobileCard(id){
      const card=page.locator('[data-lead-id="'+id+'"]');
      await card.scrollIntoViewIfNeeded();await page.waitForTimeout(250);
      const box=await card.boundingBox(),rect=await board.boundingBox();
      const x=Math.max(rect.x+36,Math.min(box.x+box.width/2,rect.x+rect.width-36)),y=box.y+24;
      assert.ok(y>0&&y<850,JSON.stringify({box,rect,x,y}));return {x,y,rect,card};
    }
    // A fast horizontal swipe is ordinary scroll, not a lead movement.
    let touchCard=await mobileCard(trainingLead);
    const initialScroll=await board.evaluate(e=>e.scrollLeft);
    await touch("touchStart",touchCard.x,touchCard.y);
    await touch("touchMove",touchCard.x-45,touchCard.y);
    await touch("touchMove",touchCard.x-95,touchCard.y);
    await touch("touchEnd");
    await page.waitForTimeout(320);
    assert.equal(await page.locator('[data-kanban-ghost="true"]').count(),0);
    assert.equal(moves.length,1);
    assert.ok(await board.evaluate(e=>e.scrollLeft)>initialScroll+4,"normal swipe must scroll board");
    // Long press lifts the card; cancellation leaves the database unchanged.
    touchCard=await mobileCard(trainingLead);
    await touch("touchStart",touchCard.x,touchCard.y);
    await page.locator('[data-kanban-ghost="true"]').waitFor();
    await touch("touchCancel");
    await page.locator('[data-kanban-ghost="true"]').waitFor({state:"detached"});
    assert.equal(moves.length,1);
    async function moveByTouch(id,to){
      const {x,y,rect}=await mobileCard(id);
      const startingScroll=await board.evaluate(e=>e.scrollLeft);
      await touch("touchStart",x,y);
      const ghost=page.locator('[data-kanban-ghost="true"]');
      await ghost.waitFor();
      const original=await ghost.boundingBox();
      // Keep the finger near the visible right edge; auto-scroll continues without more events.
      const edge=Math.min(350,rect.x+rect.width-8);
      await touch("touchMove",edge,y+8);
      await page.waitForFunction(({edge,y,to})=>document.elementFromPoint(edge,y)?.closest("[data-kanban-stage]")?.getAttribute("data-kanban-stage")===to,{edge,y:y+8,to});
      assert.ok(await board.evaluate(e=>e.scrollLeft)>startingScroll+10,"edge auto-scroll must move board");
      const moved=await ghost.boundingBox();
      assert.ok(Math.abs(moved.x-original.x)>4||Math.abs(moved.y-original.y)>4,"floating card must follow the finger");
      const section=page.locator('section[data-stage="'+to+'"]');
      const target=await section.boundingBox();
      const dropX=Math.min(rect.x+rect.width-8,Math.max(rect.x+8,target.x+Math.min(target.width/2,40)));
      await touch("touchMove",dropX,y+8);
      await page.waitForFunction(to=>document.querySelector('section[data-stage="'+to+'"]')?.getAttribute("data-over")==="true",to);
      await page.screenshot({path:"/tmp/mba-touch-floating-"+to+".png"});
      await touch("touchEnd");
      await ghost.waitFor({state:"detached"});
      await page.getByText("Etapa atualizada.",{exact:true}).waitFor();
      await page.waitForFunction(({id,to})=>document.querySelector('section[data-stage="'+to+'"] [data-lead-id="'+id+'"]'),{id,to});
    }
    await moveByTouch(trainingLead,"negociacao");
    assert.equal(trainingStage,"negociacao");assert.equal(moves.length,2);
    await page.reload();
    await page.waitForFunction(()=>document.querySelector('section[data-stage="negociacao"] [data-lead-id]'));
    console.log("OK real touch: quick swipe, hold, floating preview, edge scroll, cancellation, drop and persisted stage");
    await page.locator('[data-lead-id="'+trainingLead+'"] select[aria-label="Mudar etapa do lead"]').selectOption("perdido");
    await page.getByRole("textbox",{name:"Informe por que o lead não foi convertido"}).fill("Sem interesse");
    await page.getByRole("button",{name:"Confirmar mudança"}).click();
    await page.getByText("Etapa atualizada.",{exact:true}).waitFor();
    await page.waitForFunction(()=>document.querySelector('section[data-stage="perdido"] [data-lead-id]'));
    assert.equal(trainingStage,"perdido");
    await page.locator('[data-lead-id="'+trainingLead+'"] select[aria-label="Mudar etapa do lead"]').selectOption("convertido");
    await page.getByRole("heading",{name:"Converter em aluno"}).waitFor();
    assert.equal(trainingStage,"perdido");
    await page.goto(panel+"?tab=servicos-crm");
    await moveByTouch(serviceLead,"negociacao");
    await page.waitForFunction(()=>document.querySelector('section[data-stage="negociacao"] [data-lead-id]'));
    assert.equal(serviceStage,"negociacao");
    await page.goto(panel+"?tab=servico-orcamentos");
    await page.getByRole("button",{name:"Novo orçamento",exact:true}).click();
    await page.locator('dialog[open] input[name=area]').fill("20");
    await page.locator('dialog[open] input[name=rate]').fill("10000");
    await page.locator('dialog[open] input[name=fixed]').fill("5000");
    await page.getByRole("button",{name:"Salvar orçamento"}).click();
    await page.getByText("Salvo com sucesso.",{exact:true}).waitFor();assert.equal(quoteRows.length,1);assert.equal(quoteRows[0].total,205000);
    await page.goto(panel+"?tab=servico-orcamentos");await page.getByText("R$ 2.050,00",{exact:true}).waitFor();
    console.log("OK drag/drop desktop and mobile, seletor mobile, perda, confirmação de conversão, orçamento de serviço");
  }else if(process.env.MBA_TEST_ADMIN_THEME_ONLY==="1"){
    const tabs={crm:"Leads e negociações",inicio:"Visão geral",corporativo:"Orçamentos corporativos",alunos:"Alunos",agenda:"Agenda",matriculas:"Matrículas e avaliações",contratos:"Contratos",certificados:"Certificados",caixa:"Recebimentos",equipe:"Usuários e permissões",site:"Conteúdo do site"};
    async function themeCheck(tab,width){
      console.log("THEME CHECK",width,tab);
      await page.goto(panel+"?tab="+tab+(tab==="crm"?"&view=lista":""));
      await page.locator("[data-admin-workspace] h1").waitFor({timeout:10000}).catch(async error=>{console.log("THEME PAGE",page.url(),(await page.locator("body").innerText()).slice(0,350));throw error});
      assert.equal(await page.locator("[data-admin-workspace] h1").innerText(),tabs[tab]);
      const result=await page.evaluate(()=>{
        const root=document.querySelector("[data-admin-workspace]");
        const visible=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility!=="hidden";
        const inputs=[...root.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]),select,textarea")].filter(visible);
        const dark=inputs.filter(e=>{const c=getComputedStyle(e).backgroundColor.match(/\d+/g)?.map(Number);return c&&c.length>=3&&c[0]+c[1]+c[2]<450;}).map(e=>e.name||e.getAttribute("placeholder")||e.tagName);
        return {overflow:document.documentElement.scrollWidth-innerWidth,dark,header:[...document.querySelectorAll("header")].filter(visible).some(e=>!root.contains(e)),background:getComputedStyle(root).backgroundColor};
      });
      assert.ok(result.overflow<=1,JSON.stringify({tab,width,...result}));
      assert.deepEqual(result.dark,[],JSON.stringify({tab,width,...result}));
      assert.equal(result.header,false,tab+" public header");
      assert.equal(result.background,"rgb(247, 248, 240)");
      if(width<=760){
        const gap=await page.evaluate(()=>{const h=document.querySelector("[data-admin-workspace] h1").getBoundingClientRect();const nav=document.querySelector('[class*="mobileNavigation"]').getBoundingClientRect();return h.top-nav.bottom});
        assert.ok(gap>=0&&gap<50,JSON.stringify({tab,width,gap}));
      }
      if(tab==="corporativo"){
        for(const name of ["Buscar","Novo orçamento"]){
          const button=page.getByRole("button",{name,exact:true});
          assert.equal(await button.evaluate(e=>e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1),true,name+" clipped "+width);
        }
      }
      if(tab==="caixa"){
        const card=page.locator("[data-receipt-card]").first();
        assert.ok(await card.isVisible());
        assert.equal(await card.evaluate(e=>e.open),false);
        assert.equal(await page.getByText("Registrar pagamento",{exact:true}).first().isVisible(),false);
        await card.locator(":scope>summary").click();
        assert.ok(await page.getByText("Registrar pagamento",{exact:true}).first().isVisible());
      }
      if(tab==="equipe"){
        await page.getByText("Vincular colaborador",{exact:true}).click();
        assert.equal(await page.locator('input[name="enabled"]').first().evaluate(e=>getComputedStyle(e.parentElement).display),"flex");
      }
      if(tab==="certificados")assert.equal(await page.getByText("Gerar certificados por aluno",{exact:true}).count(),0);
      if(tab==="crm"){
        const head=page.getByText("Contato",{exact:true});
        assert.equal(await head.isVisible(),width>980);
        const metric=page.getByText("R$ 2.697,00",{exact:true}).first();
        assert.ok(await metric.isVisible());
        assert.equal(await page.evaluate(()=>{const m=document.querySelector('[data-money="true"] strong');return m&&m.scrollWidth<=m.clientWidth+1}),true,"currency overflow "+width);
        await page.getByText("Mais filtros",{exact:true}).click();
        await page.locator("select[name=course]").waitFor({state:"visible"});
        await page.getByRole("button",{name:"Novo lead"}).click();
        await page.locator("dialog[open] input[name=phone]").waitFor({state:"visible"});
        assert.equal(await page.locator("dialog[open] input[name=phone]").evaluate(e=>getComputedStyle(e).backgroundColor),"rgb(247, 248, 240)");
        await page.getByRole("button",{name:"Fechar",exact:true}).click();
        await page.getByRole("button",{name:"Ver detalhes",exact:true}).first().click();
        await page.getByRole("button",{name:"Converter em aluno"}).waitFor({state:"visible"});
        await page.getByRole("button",{name:"Fechar",exact:true}).click();
      }
      if(Boolean(process.env.TEMP)&&["crm","inicio","corporativo"].includes(tab)&&[360,1366].includes(width))await page.screenshot({path:process.env.TEMP+"\\mba-theme-"+tab+"-"+width+".png",fullPage:false});
      console.log("THEME OK",width,tab);
    }
    for(const width of [320,360,768,1366]){
      await page.setViewportSize({width,height:850});
      for(const tab of Object.keys(tabs))await themeCheck(tab,width);
    }
    await page.setViewportSize({width:1366,height:850});
    await page.goto(panel+"?tab=crm");
    await page.getByRole("button",{name:"Recolher menu"}).click();
    assert.equal(await page.getByRole("button",{name:"Expandir menu"}).isVisible(),true);
    await page.getByRole("button",{name:"Expandir menu"}).click();
    await page.setViewportSize({width:360,height:850});
    await page.getByRole("button",{name:"Menu",exact:true}).click();
    await page.getByRole("button",{name:"Fechar menu"}).waitFor();
    await page.getByRole("button",{name:"Fechar menu"}).click();
    for(const [profile,target] of [["comercial","crm"],["financeiro","caixa"],["academico","agenda"]]){
      role=profile;sales=profile==="comercial";
      await page.goto(panel+"?tab=inicio");
      assert.equal(await page.locator("[data-admin-workspace] h1").innerText(),tabs[target]);
      if(profile==="academico"){
        await page.goto(panel+"?tab=matriculas");
        assert.equal(await page.locator("h1").innerText(),tabs.matriculas);
        assert.equal(await page.getByText("Dados comerciais e contrato",{exact:true}).count(),0);
        assert.equal(await page.getByText("Nova matrícula",{exact:true}).count(),0);
        await page.goto(panel+"?tab=contratos");
        assert.equal(await page.locator("h1").innerText(),tabs.agenda);
        await page.goto(panel+"?tab=caixa");
        assert.equal(await page.locator("h1").innerText(),tabs.agenda);
        await page.goto(panel+"?tab=certificados");
        assert.equal(await page.locator("h1").innerText(),tabs.certificados);
      }
    }
    role="admin";sales=true;
    await page.setViewportSize({width:360,height:850});
    await page.goto(panel+"?tab=contratos&model=1");
    await page.getByLabel("Inserir campo automático").selectOption("aluno");
    const body=page.getByLabel("Texto do modelo");
    const before=await body.inputValue();
    await body.focus();
    await body.press("End");
    await page.getByRole("button",{name:"Inserir campo",exact:true}).click();
    const after=await body.inputValue();
    assert.equal(after.length,before.length+"{{aluno}}".length);
    await page.getByText("Prévia do texto (campos automáticos)",{exact:true}).click();
    assert.ok(await page.getByText("[Aluno]",{exact:false}).first().isVisible());
    console.log("THEME OK menus, perfis e editor do modelo de contrato");
  }else if(process.env.MBA_TEST_QUOTE_ONLY==="1"){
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
          equipe: "Vincular colaborador",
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
          await page.locator("[data-receipt-card]>summary").first().click();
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