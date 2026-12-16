import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = path => readFileSync(new URL("../src/"+path,import.meta.url),"utf8");
test("Agenda has its own authenticated page and navigation",()=>{
  assert.match(source("app/apps/dronegestor/DroneAppShell.tsx"),/path: "agenda", title: "Agenda"/);
  assert.doesNotMatch(source("app/apps/dronegestor/DroneAppShell.tsx"),/path: "#agenda"/);
  assert.match(source("app/apps/dronegestor/agenda/page.tsx"),/requireAppAccess\("dronegestor"/);
  assert.match(source("app/apps/dronegestor/agenda/DroneAgenda.tsx"),/\/api\/dronegestor\/cadastros\?type=os/);
});
test("OS start checks the pilot's local climate confirmation instead of forcing numeric entry",()=>{
  const route=source("app/api/dronegestor/cadastros/route.ts");
  assert.match(route,/objectValue\(snapshot.checklist\)\.clima !== true/);
  assert.doesNotMatch(route,/!mission\.climaCampoConfirmado/);
  assert.doesNotMatch(route,/allTrue\(snapshot.calibration\)/);
  assert.match(route,/allTrue\(snapshot.checklist\)/);
});
test("pilot order layout does not repeat the dashboard heading or permission banner",()=>{
  assert.doesNotMatch(source("app/apps/dronegestor/AgroDocOperations.tsx"),/title="Minhas operações"/);
  assert.doesNotMatch(source("app/apps/dronegestor/gestao/DroneGestaoClientV3.tsx"),/O perfil piloto recebe somente/);
});

test("Optional phone GPS and numeric distance do not block the field flow; physical checks remain",()=>{
  const start=source("app/api/dronegestor/cadastros/route.ts");
  const pre=source("app/api/dronegestor/preflight/route.ts");
  const state=source("app/api/dronegestor/state/route.ts");
  const close=source("app/api/dronegestor/fechamento/route.ts");
  const ux=source("app/apps/dronegestor/campo/DroneSimpleFlowUX.tsx");
  const field=source("app/apps/dronegestor/campo/DroneGestorAppV3.tsx");
  assert.doesNotMatch(start,/!hasDroneCoordinates/);
  assert.doesNotMatch(pre,/id: "gps"/);
  assert.doesNotMatch(state,/if \(!summary.gps.disponivel\)/);
  assert.doesNotMatch(close,/hasDroneCoordinates/);
  assert.doesNotMatch(ux,/if\(!gpsOk\)|if\(!sensitiveOk\)/);
  assert.doesNotMatch(field,/&& gpsReady|&& sensitiveReady/);
  assert.match(start,/snapshot.checklist\).clima !== true/);
  assert.match(state,/!summary.checklistConcluido/);
  assert.match(state,/sarpasServer.autorizado/);
  assert.match(state,/summary.areaSensivel.distanciaM !== null/);
  assert.match(pre,/mission.distanciaSensivel != null/);
});
