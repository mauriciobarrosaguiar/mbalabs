import test,{beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {NextRequest} from 'next/server.js';
import {state} from './helpers/dronegestor-oauth-fixture.mjs';
const fixture=new URL('./helpers/dronegestor-oauth-fixture.mjs',import.meta.url).href;
const hook=registerHooks({resolve(s,c,n){
 if(s==='@/lib/agrodoc-cloud-transfer')return{url:new URL('../src/lib/agrodoc-cloud-transfer.ts',import.meta.url).href,shortCircuit:true};
 if(s==='@/lib/agrodoc-cloud')return{url:fixture,shortCircuit:true};
 if(s==='next/server')return n('next/server.js',c);return n(s,c);
}});
const {GET}=await import('../src/app/api/dronegestor/cloud/google/callback/route.ts');const {POST:transferPost}=await import('../src/app/api/dronegestor/cloud/google/transfer/route.ts');hook.deregister();
beforeEach(()=>{delete state.decoded;delete state.saved.transfer;Object.assign(state,{writeError:null,used:[],existing:{id:'source',updated_at:'2026-01-01',account_subject:'google-test',refresh_token_encrypted:'test-only'},files:[],events:[],writes:0,folders:0,context:{user_id:'user-A',owner_type:'empresa',owner_id:'company-A',can_manage:true}});});
async function callback(){
 const original=globalThis.fetch;
 globalThis.fetch=async()=>Response.json({sub:'google-test',email:'qa@example.invalid'});
 try{return await GET(new NextRequest('https://example.invalid/api/dronegestor/cloud/google/callback?state=state-test&code=test-only',{headers:{cookie:'agrodoc_drive_oauth=test-only'}}));}
 finally{globalThis.fetch=original;}
}
test('OAuth traduz 23505 sem revelar constraint, detalhes SQL ou credenciais',async()=>{
 state.writeError={code:'23505',message:'PRIVATE_SQL_DETAIL',details:'PRIVATE_ID'};
 const r=await callback(),url=new URL(r.headers.get('location'));
 assert.match(url.searchParams.get('drive_error'),/já está vinculada/);
 assert.doesNotMatch(url.href,/PRIVATE|23505|test-only/);
 assert.equal(state.events.length,0);
 assert.match(r.headers.get('set-cookie'),/Max-Age=0/);
});
test('OAuth falha de banco inesperada também não expõe detalhes internos',async()=>{
 state.writeError={code:'XX000',message:'PRIVATE_DATABASE_ERROR'};
 const r=await callback(),url=new URL(r.headers.get('location'));
 assert.equal(url.searchParams.get('drive_error'),'Não foi possível salvar a conexão Google. Tente novamente.');
 assert.equal(state.events.length,0);
});
test('OAuth bloqueia identidade de outra empresa antes de criar pasta ou gravar',async()=>{
 state.used=[{owner_type:'empresa',owner_id:'company-B'}];
 const r=await callback();
 assert.match(new URL(r.headers.get('location')).searchParams.get('drive_error'),/já está vinculada/);
 assert.equal(state.folders,0);assert.equal(state.writes,0);
});
test('OAuth mantém conta anterior com histórico ao tentar trocar identidade',async()=>{
 state.existing={account_subject:'google-old'};state.files=[{id:'historical-file'}];
 const r=await callback();
 assert.match(new URL(r.headers.get('location')).searchParams.get('drive_error'),/preservar o histórico/);
 assert.equal(state.folders,0);assert.equal(state.writes,0);
});
test('OAuth rejeita troca de sessão durante autorização',async()=>{
 state.context.owner_id='company-B';
 const r=await callback();
 assert.match(new URL(r.headers.get('location')).searchParams.get('drive_error'),/mudou durante/);
 assert.equal(state.folders,0);assert.equal(state.writes,0);
});
test('OAuth reconexão do mesmo escopo preserva fluxo e registra sucesso',async()=>{
 const r=await callback();assert.equal(new URL(r.headers.get('location')).searchParams.get('drive'),'connected');
 assert.equal(state.writes,1);assert.equal(state.events.length,1);
});

for(const [name,grant] of [
 ['outra empresa',{targetOwnerId:'company-B'}],
 ['outra identidade',{subject:'another-google'}],
 ['expirada',{expires:0}]
]) test('Transferência rejeita autorização '+name,async()=>{
 state.saved.transfer={purpose:'google-identity-transfer',sourceId:'source',sourceVersion:'2026-01-01',
 sourceOwnerType:'empresa',sourceOwnerId:'company-source',targetOwnerType:'empresa',targetOwnerId:'company-A',
 subject:'google-test',actorId:'source-manager',expires:Date.now()+300000,...grant};
 const r=await callback();assert.match(new URL(r.headers.get('location')).searchParams.get('drive_error'),/transferência inválida/);
 assert.equal(state.writes,0);assert.equal(state.folders,0);
});
test('Transferência autorizada só conclui após confirmação atômica',async()=>{
 state.saved.transfer={purpose:'google-identity-transfer',sourceId:'source',sourceVersion:'2026-01-01',
 sourceOwnerType:'empresa',sourceOwnerId:'company-source',targetOwnerType:'empresa',targetOwnerId:'company-A',
 subject:'google-test',actorId:'source-manager',expires:Date.now()+300000};
 state.used=[{owner_type:'empresa',owner_id:'company-source'}];
 state.writeError={code:'23505'};
 const r=await callback();assert.match(new URL(r.headers.get('location')).searchParams.get('drive_error'),/já está vinculada/);
 assert.equal(state.events.length,0);
});

test('Transferência com autorização da origem e OAuth do destino conclui',async()=>{
 state.saved.transfer={purpose:'google-identity-transfer',sourceId:'source',sourceVersion:'2026-01-01',
 sourceOwnerType:'empresa',sourceOwnerId:'company-source',targetOwnerType:'empresa',targetOwnerId:'company-A',
 subject:'google-test',actorId:'source-manager',expires:Date.now()+300000};
 state.used=[{owner_type:'empresa',owner_id:'company-source'}];
 const r=await callback();assert.equal(new URL(r.headers.get('location')).searchParams.get('drive'),'connected');
 assert.equal(state.writes,1);assert.equal(state.events.length,1);
});

const target='00000000-0000-4000-8000-000000000002';
function transferRequest(body,origin='https://example.invalid'){
 return new NextRequest('https://example.invalid/api/dronegestor/cloud/google/transfer',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
}
test('Transferência exige origem HTTP válida e gestão autenticada',async()=>{
 assert.equal((await transferPost(transferRequest({action:'authorize',targetOwnerType:'empresa',targetOwnerId:target},'https://other.invalid'))).status,403);
 state.context.can_manage=false;
 assert.equal((await transferPost(transferRequest({action:'authorize',targetOwnerType:'empresa',targetOwnerId:target}))).status,409);
});
test('Gestão da origem emite autorização sem desconectar ou gravar',async()=>{
 const r=await transferPost(transferRequest({action:'authorize',targetOwnerType:'empresa',targetOwnerId:target}));
 assert.equal(r.status,200);assert.ok((await r.json()).authorization);
 assert.equal(state.writes,0);assert.equal(r.headers.get('cache-control'),'no-store');
});
test('Empresa diferente do destino não pode aceitar a autorização',async()=>{
 state.decoded={purpose:'google-identity-transfer',sourceId:'source',sourceVersion:'2026-01-01',sourceOwnerType:'empresa',sourceOwnerId:'company-source',targetOwnerType:'empresa',targetOwnerId:target,subject:'google-test',actorId:'source-manager',expires:Date.now()+300000};
 assert.equal((await transferPost(transferRequest({action:'accept',authorization:'encrypted-fake'}))).status,409);
 assert.equal(state.writes,0);
});
