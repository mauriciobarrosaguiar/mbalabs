import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const root=new URL('../src/app/apps/dronegestor/',import.meta.url);
const read=p=>readFileSync(new URL(p,root),'utf8');
test('AgroVoo public links are canonical; technical scope is retained',()=>{
 for(const entry of readdirSync(root,{recursive:true})){
  const name=entry.replaceAll('\\\\','/');
  if(!name.endsWith('.tsx'))continue;
  const source=read(name).replace('scope: "/apps/dronegestor/calculadora"','');
  assert.ok(!source.includes('/apps/dronegestor'),name);
  assert.ok(!source.includes('/apps/agrovoo/agrovoo'),name);
 }
 assert.ok(read('AgroDocUi.tsx').includes('ROOT = "/apps/agrovoo"'));
 assert.ok(read('agrovoo/piloto/AgroVooPilotHome.tsx').includes('ROOT+"/piloto/treinamento"'));
});
test('Campo keeps the modern shell and the original operational bridges',()=>{
 const shell=read('DroneAppShell.tsx');
 assert.ok(shell.includes('fieldMode={pilotField}'));
 assert.ok(shell.includes('if (canManage) return <AgroVooAdminShell'));
 const pilot=read('agrovoo/AgroVooPilotShell.tsx');
 assert.ok(pilot.includes('fieldMode?"agrovoo-pilot-field"'));
 const campo=read('campo/page.tsx');
 for(const name of ['DroneRegulatoryGuard','DronePilotPermissionBridge','DroneGuidedFieldMode','DronePersistenceSync','DroneOsLifecycleSync','DroneWeatherSync'])assert.ok(campo.includes('<'+name),name);
 assert.ok(read('campo/DroneGestorAppV3.tsx').includes('dronegestor:mission:v2'));
});
