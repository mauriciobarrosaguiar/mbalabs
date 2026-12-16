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
  assert.match(route,/allTrue\(snapshot.calibration\)/);
  assert.match(route,/allTrue\(snapshot.checklist\)/);
});
test("pilot order layout does not repeat the dashboard heading or permission banner",()=>{
  assert.doesNotMatch(source("app/apps/dronegestor/AgroDocOperations.tsx"),/title="Minhas operações"/);
  assert.doesNotMatch(source("app/apps/dronegestor/gestao/DroneGestaoClientV3.tsx"),/O perfil piloto recebe somente/);
});
