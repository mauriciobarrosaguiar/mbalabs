import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {state,init,reconnect,cloudConnection} from './helpers/qa-cloud-version-fixture.mjs';
const fixture=new URL('./helpers/qa-cloud-version-fixture.mjs',import.meta.url).href;
const hook=registerHooks({resolve(s,c,n){if(s==='@/lib/agrodoc-cloud')return{url:fixture,shortCircuit:true};if(s==='next/server')return n('next/server.js',c);return n(s,c);}});
const {POST}=await import('../src/app/api/dronegestor/cloud/route.ts');hook.deregister();
const request=action=>new Request('https://example.invalid/api/dronegestor/cloud',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action})});
async function scenario(fn){await init();const fetch=globalThis.fetch;globalThis.fetch=async()=>{await state.onRevoke?.();return Response.json({});};try{await fn();}finally{globalThis.fetch=fetch;await state.db.close();}}
test('test normal, escopo preservado',()=>scenario(async()=>{const r=await POST(request('test'));assert.equal(r.status,200);assert.equal(state.events[0],'connection_test');assert.equal((await cloudConnection({...state.ctx,owner_id:'QA-B'})).updated_at,'v1');}));
test('renovacao durante teste usa snapshot do token renovado',()=>scenario(async()=>{state.onRefresh=reconnect;const r=await POST(request('test'));assert.equal(r.status,200);assert.match(state.path,/root-2/);assert.equal((await cloudConnection(state.ctx)).access_token_encrypted,'token-2');}));
test('reconexao durante chamada Drive impede escrita de teste obsoleto',()=>scenario(async()=>{state.onDrive=reconnect;const r=await POST(request('test'));assert.equal(r.status,409);assert.equal((await cloudConnection(state.ctx)).updated_at,'v2');assert.equal(state.events.length,0);}));
test('desconexao normal preserva identidade e historico, remove tokens locais',()=>scenario(async()=>{const r=await POST(request('disconnect'));assert.equal(r.status,200);const c=await cloudConnection(state.ctx);assert.equal(c.status,'disconnected');assert.equal(c.account_subject,'fake');assert.equal(c.access_token_encrypted,null);assert.equal(state.events[0],'connection_disconnected');}));
test('reconexao durante revogacao simulada impede apagar credenciais novas localmente',()=>scenario(async()=>{state.onRevoke=reconnect;const r=await POST(request('disconnect'));assert.equal(r.status,409);const c=await cloudConnection(state.ctx);assert.equal(c.status,'connected');assert.equal(c.access_token_encrypted,'token-2');assert.equal(state.events.length,0);}));
test('piloto nao gerencia conexao',()=>scenario(async()=>{state.ctx.can_manage=false;assert.equal((await POST(request('disconnect'))).status,403);assert.equal(state.events.length,0);}));
