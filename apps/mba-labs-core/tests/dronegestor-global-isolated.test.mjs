import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {qa,reset} from './helpers/dronegestor-global-isolated-fixture.mjs';
const fixture=new URL('./helpers/dronegestor-global-isolated-fixture.mjs',import.meta.url).href;
const hooks=registerHooks({resolve(s,c,n){
 if(['@/lib/core-data','@mba-labs/shared/supabase/server'].includes(s))return {url:fixture,shortCircuit:true};
 if(s.startsWith('@/lib/'))return {url:new URL('../src/lib/'+s.slice(6)+'.ts',import.meta.url).href,shortCircuit:true};
 if(s==='./dronegestor-role')return {url:new URL('../src/lib/dronegestor-role.ts',import.meta.url).href,shortCircuit:true};
 if(s==='next/server')return n('next/server.js',c);return n(s,c);
}});
let GET,POST;try{({GET,POST}=await import('../src/app/api/dronegestor/administracao/route.ts'));}finally{hooks.deregister();}
const {NextRequest}=await import('next/server.js');
const COMPANY='11111111-1111-4111-8111-111111111111',CATEGORY='22222222-2222-4222-8222-222222222222',OTHER='33333333-3333-4333-8333-333333333333';
const APP='qa-agrovoo',OTHER_APP='qa-other-app';
function session(tipo='admin_master',status='ativo'){qa.session={user:{id:'qa-actor'},profile:{id:'qa-actor',tipo,status},permissoes:[],appsLiberados:[]}}
async function call(body,expected=200){const res=await POST(new NextRequest('https://example.invalid/api/dronegestor/administracao',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}));const data=await res.json();assert.equal(res.status,expected,JSON.stringify(data));return data}
const access=(status='ativo',inicio='2026-01-01',vencimento='2099-12-31',empresaId=COMPANY)=>({action:'acesso',empresaId,status,data_inicio:inicio,data_vencimento:vencimento});
const administrator={action:'administrador',empresaId:COMPANY,nome:'QA Existing Account',email:'qa-existing@example.invalid'};
function setup(){
 reset({core_apps:[{id:APP,slug:'dronegestor',ativo:true},{id:OTHER_APP,slug:'other',ativo:true}],
 core_empresas:[{id:COMPANY,nome:'QA ONLY',nome_fantasia:'QA ONLY',status:'ativa',categoria_id:CATEGORY},{id:OTHER,nome:'QA OTHER',status:'bloqueada',categoria_id:CATEGORY}],
 core_empresa_categorias:[{id:CATEGORY,nome:'QA',status:'ativa'}],
 core_empresa_apps:[{id:'contract-qa',empresa_id:COMPANY,app_id:APP,plano_id:'qa-plan',status:'teste',data_inicio:'2026-01-01',data_vencimento:'2099-12-31'},{id:'contract-other',empresa_id:COMPANY,app_id:OTHER_APP,status:'ativo',plano_id:'qa-other-plan'}],
 core_assinaturas:[{id:'subscription-qa',empresa_id:COMPANY,app_id:APP,plano_id:'qa-plan',status:'teste',inicio:'2026-01-01',vencimento:'2099-12-31'},{id:'subscription-other',empresa_id:COMPANY,app_id:OTHER_APP,status:'ativa',plano_id:'qa-other-plan'}],
 core_usuarios:[{id:'qa-existing-user',empresa_id:COMPANY,nome:'QA Existing Account',email:'qa-existing@example.invalid',tipo:'usuario',tipo_global:'usuario',status:'ativo'}]});
 session();
}
function unchanged(before){assert.deepEqual(qa.tables,before)}
function contract(){return qa.tables.core_empresa_apps.find(x=>x.id==='contract-qa')}
function subscription(){return qa.tables.core_assinaturas.find(x=>x.id==='subscription-qa')}
const scenario=(name,fn)=>test(name,async()=>{setup();const fetch=globalThis.fetch;globalThis.fetch=()=>{throw Error('Network forbidden in global QA')};try{await fn();assert.equal(qa.authCalls,0)}finally{globalThis.fetch=fetch;qa.session=null}});
scenario('global offline: company create/edit, validation and role isolation',async()=>{
 const c=await call({action:'empresa',nome_fantasia:'QA FICTICIA SEM VALIDADE',categoria_id:CATEGORY});
 const id=c.empresaId;
 assert.ok(qa.tables.core_empresas.find(x=>x.id===id&&x.status==='ativa'));
 await call({action:'empresa',id,nome_fantasia:'QA FICTICIA EDITADA',categoria_id:CATEGORY});
 assert.ok(qa.tables.core_empresas.find(x=>x.id===id&&x.nome==='QA FICTICIA EDITADA'));
 const before=structuredClone(qa.tables);
 await call({action:'empresa',nome_fantasia:'QA INVALID',categoria_id:CATEGORY,cnpj:'123'},400);
 for(const role of ['admin_empresa','gestor_operacional','responsavel_tecnico','usuario']){
   session(role);assert.equal((await GET()).status,403);await call(access(),403);
 }
 session('admin_master','inativo');await call(access(),403);
 qa.session={user:null,profile:null};await call(access(),401);
 unchanged(before);
});
scenario('global offline: access states, dates and rollback preserve other apps',async()=>{
 const otherContract=structuredClone(qa.tables.core_empresa_apps[1]),otherSub=structuredClone(qa.tables.core_assinaturas[1]);
 const before=structuredClone(qa.tables);
 await call(access('ativo','2026-02-30','2099-12-31'),400);
 await call(access('ativo','2026-11-30','2026-11-29'),400);
 await call(access('ativo','2026-01-01','2099-12-31',OTHER),403);
 await call({...access(),app_id:OTHER_APP},400);
 unchanged(before);
 for(const [status,mirror] of [['ativo','ativa'],['bloqueado','bloqueada'],['teste','teste'],['cancelado','cancelada']]){
   await call(access(status));assert.equal(contract().status,status);assert.equal(subscription().status,mirror);
   assert.equal(contract().plano_id,'qa-plan');assert.equal(subscription().plano_id,'qa-plan');
 }
 const prior=structuredClone(qa.tables);qa.failMirror=true;
 await call(access('ativo'),500);unchanged(prior);
 assert.deepEqual(qa.tables.core_empresa_apps[1],otherContract);
 assert.deepEqual(qa.tables.core_assinaturas[1],otherSub);
});
scenario('global offline: expired/blocked access denies admin; existing account link limited to AgroVoo',async()=>{
 await call(access('ativo','2000-01-01','2000-12-31'));
 let before=structuredClone(qa.tables);await call(administrator,403);unchanged(before);
 await call(access('bloqueado'));
 before=structuredClone(qa.tables);await call(administrator,403);unchanged(before);
 await call(access('ativo'));
 await call(administrator);
 assert.equal(qa.tables.core_usuarios.length,1);
 assert.equal(qa.tables.core_usuarios[0].tipo_global,'usuario');
 assert.equal(qa.tables.core_usuario_app_permissoes.length,1);
 assert.equal(qa.tables.core_usuario_app_permissoes[0].perfil_app,'admin_empresa');
 assert.equal(qa.tables.core_usuario_app_permissoes[0].app_id,APP);
 const res=await GET();assert.equal(res.status,200);
 const payload=await res.json();
 assert.equal(payload.administrators.length,1);
 assert.equal(payload.administrators[0].empresa_id,COMPANY);
 before=structuredClone(qa.tables);await call(administrator,403);
 unchanged(before);
});
