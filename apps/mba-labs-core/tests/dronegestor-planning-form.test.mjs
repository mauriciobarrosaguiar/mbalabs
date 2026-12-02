import test from 'node:test';
import assert from 'node:assert/strict';
import {buildDronePlanPatch} from '../src/lib/dronegestor-planning-form.ts';
import {validateDronePlan} from '../src/lib/dronegestor-planning.ts';
const equipment={nome:'QA FICTICIO',marca:'TESTE',modelo:'VIRTUAL',registroAnac:'FICTICIO',tanqueL:20};
const input={tipoAtividade:'pulverizacao',equipamentoId:'drone-qa',pontaModelo:'SIMULACAO',volume:10,tanque:20,faixa:5,velocidadeKmh:18,alturaM:3,produtos:[{nome:'FICTICIO',dose:100,unidade:'mL/ha'}]};
test('persisted plan can be edited without resending server-owned metadata',()=>{
  const stored=validateDronePlan(input,equipment);
  assert.ok(stored.equipamentoNome&&stored.drone&&stored.registroAnac&&stored.produtos[0].id);
  const patch=buildDronePlanPatch('os-qa','v2',{...stored,volume:'12',empresaId:'ignored',status:'ignored'});
  assert.deepEqual(Object.keys(patch).sort(),['osId','expectedUpdatedAt','tipoAtividade','equipamentoId','pontaModelo','volume','tanque','faixa','velocidadeKmh','alturaM','produtos'].sort());
  assert.equal(patch.osId,'os-qa');assert.equal(patch.expectedUpdatedAt,'v2');
  assert.deepEqual(patch.produtos,[{nome:'FICTICIO',dose:100,unidade:'mL/ha'}]);
  assert.equal(validateDronePlan(patch,equipment).volume,12);
  assert.equal(stored.volume,10);
});
test('first save and reload keep all editable fields and version guard',()=>{
  const patch=buildDronePlanPatch('os-qa',null,input);
  assert.deepEqual(patch,{osId:'os-qa',expectedUpdatedAt:null,...input});
  assert.notEqual(patch.produtos,input.produtos);
  assert.deepEqual(validateDronePlan(patch,equipment),validateDronePlan(input,equipment));
});
