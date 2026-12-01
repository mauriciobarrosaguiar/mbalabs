import test,{beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {NextRequest} from 'next/server.js';
import {state} from './helpers/dronegestor-oauth-fixture.mjs';
const fixture=new URL('./helpers/dronegestor-oauth-fixture.mjs',import.meta.url).href;
const hook=registerHooks({resolve(s,c,n){
 if(s==='@/lib/agrodoc-cloud')return{url:fixture,shortCircuit:true};
 if(s==='next/server')return n('next/server.js',c);return n(s,c);
}});
const {GET}=await import('../src/app/api/dronegestor/cloud/google/callback/route.ts');hook.deregister();
beforeEach(()=>Object.assign(state,{writeError:null,used:[],existing:{account_subject:'google-test',refresh_token_encrypted:'test-only'},files:[],events:[],writes:0,folders:0,context:{user_id:'user-A',owner_type:'empresa',owner_id:'company-A',can_manage:true}}));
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
