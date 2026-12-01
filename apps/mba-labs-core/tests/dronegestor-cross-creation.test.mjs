import test,{beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {NextRequest} from 'next/server.js';
import {state} from './helpers/dronegestor-planning-fixture.mjs';
const fixture=new URL('./helpers/dronegestor-planning-fixture.mjs',import.meta.url).href;
const hook=registerHooks({resolve(s,c,n){if(['@/lib/core-data','@mba-labs/shared/supabase/server'].includes(s))return{url:fixture,shortCircuit:true};if(s.startsWith('@/lib/'))return{url:new URL('../src/lib/'+s.slice(6)+'.ts',import.meta.url).href,shortCircuit:true};if(s==='next/server')return n('next/server.js',c);return n(s,c);}});
const {POST}=await import('../src/app/api/dronegestor/cadastros/route.ts');hook.deregister();
beforeEach(()=>Object.assign(state,{session:{user:{id:'auth'},profile:{id:'rt',tipo:'usuario',status:'ativo',empresa_id:'A'},permissoes:[{appSlug:'dronegestor',perfil:'responsavel_tecnico'}],appsLiberados:[{slug:'dronegestor',canAccess:true}]},factories:0,writes:0,queries:[],audit:[],rows:[{id:'foreign',app_slug:'dronegestor',empresa_id:'B',acao:'cadastro_cliente',detalhes:{entityId:'foreign-client',ativo:true,data:{nome:'FICTICIO'}}}]}));
for(const [type,data] of [['fazenda',{nome:'FICTICIO',clienteId:'foreign-client',municipio:'Palmas',uf:'TO'}],['talhao',{nome:'FICTICIO',fazendaId:'foreign-farm',areaHa:1}],['os',{clienteId:'foreign-client',fazendaId:'foreign-farm',talhaoId:'foreign-plot',areaHa:1}]])test(type+': vínculo externo responde 404 sem escrita',async()=>{
 const r=await POST(new NextRequest('https://localhost/api/dronegestor/cadastros',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({type,data})}));
 assert.equal(r.status,404);assert.equal(state.writes,0);assert.equal(state.audit.length,0);assert.equal(state.rows.length,1);
});
