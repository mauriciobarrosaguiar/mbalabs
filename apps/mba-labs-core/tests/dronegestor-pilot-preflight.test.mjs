import test,{beforeEach} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import { readFileSync } from "node:fs";
import {qa} from "./helpers/dronegestor-pilot-preflight-fixture.mjs";
const fixture=new URL("./helpers/dronegestor-pilot-preflight-fixture.mjs",import.meta.url).href;
const hooks=registerHooks({resolve(specifier,context,next){if(["@/lib/core-data","@mba-labs/shared/supabase/server","@/lib/dronegestor-os-access"].includes(specifier))return {url:fixture,shortCircuit:true};if(specifier==="@/lib/dronegestor-role")return {url:new URL("../src/lib/dronegestor-role.ts",import.meta.url).href,shortCircuit:true};if(specifier==="next/server")return next("next/server.js",context);return next(specifier,context);}});
const {POST}=await import("../src/app/api/dronegestor/preflight/route.ts");
hooks.deregister();
const row=(acao,detalhes,empresa_id="company")=>({app_slug:"dronegestor",acao,empresa_id,detalhes:{ordemServicoId:"OS-QA",...detalhes}});
const doc=(tipo,company)=>row("documento_operacao_v1",{tipo},company);
const sarpas=(status="autorizado",numero="QA-ONLY")=>row("sarpas_operacao_v1",{status,numero});
const snapshot=()=>({mission:{ordemServicoId:"OS-QA",drone:"QA",registroAnac:"QA",tipoAtividade:"pulverizacao",cultura:"QA",alvo:"QA",area:1,pontaModelo:"QA",volume:10,tanque:20,faixa:5,velocidadeKmh:10,alturaM:3,produtos:[{nome:"QA",dose:1,unidade:"mL/ha"}]},riskAccepted:true,insightAccepted:true,calibration:{ar:true,fluxometro:true,bomba:true},checklist:{area:true,pessoasAnimais:true,obstaculos:true,drone:true,controle:true,pulverizacao:true,clima:true,documentos:true}});
async function run(s=snapshot()){const r=await POST({json:async()=>({osId:"OS-QA",snapshot:s})});assert.equal(r.status,200,JSON.stringify(await r.clone().json()));return r.json()}
beforeEach(()=>{qa.rows=[doc("receituario"),doc("sarpas_autorizacao"),sarpas()];qa.assignedId="pilot";qa.osStatus="preparacao";});
test("pilot preflight succeeds without per-OS SISANT attachment",async()=>{const p=await run();assert.equal(p.ready,true);assert.ok(p.items.every(i=>i.ok));assert.ok(!p.items.some(i=>i.label==="Segurança"));});
test("SARPAS attachment is warned and exposed; another company's file is ignored",async()=>{qa.rows=[doc("receituario"),doc("sarpas_autorizacao","other"),sarpas()];const p=await run();assert.equal(p.ready,true);const item=p.items.find(i=>i.id==="sarpas");assert.equal(item.ok,false);assert.equal(item.warningOnly,true);assert.equal(item.needsAttachment,true);assert.equal(item.needsRecord,false);});
test("authorization must be persisted, even if a file or a local reference exists",async()=>{qa.rows=[doc("receituario"),doc("sarpas_autorizacao"),sarpas("solicitado","")];const s=snapshot();s.mission.sarpasNumero="OLD";const p=await run(s);assert.equal(p.ready,true);const item=p.items.find(i=>i.id==="sarpas");assert.equal(item.ok,false);assert.equal(item.warningOnly,true);assert.equal(item.needsRecord,true);});
test("missing risk confirmation routes to physical checklist, not removed safety step",async()=>{const s=snapshot();s.riskAccepted=false;const p=await run(s);assert.equal(p.ready,false);assert.equal(p.nextView,"checklist");});
test("an explicitly unsafe recorded distance still prevents start",async()=>{const s=snapshot();s.mission.distanciaSensivel=20;const p=await run(s);assert.equal(p.ready,false);assert.equal(p.nextView,"checklist");});
test("missing receipt does not block product and dose review",async()=>{qa.rows=[doc("sarpas_autorizacao"),sarpas()];const p=await run();assert.equal(p.ready,true);assert.equal(p.items.find(i=>i.id==="documents").detail,"QA — 1 mL/ha");});
test("field and administrative closure retain separate document checks",()=>{const read=path=>readFileSync(new URL("../src/"+path,import.meta.url),"utf8");assert.doesNotMatch(read("app/api/dronegestor/cadastros/route.ts"),/documentTypes.has\("sisant_certidao"\)/);assert.doesNotMatch(read("app/api/dronegestor/state/route.ts"),/types.has\("sisant_certidao"\)/);assert.match(read("app/api/dronegestor/fechamento/route.ts"),/types.has\("sisant_certidao"\)/);assert.doesNotMatch(read("app/apps/dronegestor/campo/DroneGestorAppV3.tsx"),/view === "seguranca" &&/);assert.match(read("app/apps/dronegestor/documentos/page.tsx"),/focusedSarpas/);});

test("no calibration or SARPAS request does not block field recording",async()=>{qa.rows=[];const s=snapshot();s.calibration={ar:false,fluxometro:false,bomba:false};const p=await run(s);assert.equal(p.ready,true);assert.equal(p.items.find(i=>i.id==="sarpas").warningOnly,true);assert.ok(p.items.find(i=>i.id==="sarpas").detail.includes("não voe"));});
test("explicit denial stays blocking",async()=>{qa.rows=[sarpas("negado","")];const p=await run();assert.equal(p.ready,false);assert.equal(p.nextId,"sarpas");assert.equal(p.items.find(i=>i.id==="sarpas").warningOnly,false);});
test("product review converts concentration to dose per hectare",async()=>{const s=snapshot();s.mission.produtos=[{nome:"QA 2",dose:50,unidade:"mL/100L"}];const p=await run(s);assert.equal(p.items.find(i=>i.id==="documents").detail,"QA 2 — 5 mL/ha");});
