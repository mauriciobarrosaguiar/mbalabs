import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {negativeCases,qaCompanies} from '../src/lib/agrovoo-qa-negative-cases.ts';
const source=readFileSync(new URL('../src/app/apps/dronegestor/qa-api/page.tsx',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
async function page(env,session){
 const prior=process.env.VERCEL_ENV;process.env.VERCEL_ENV=env;
 try{
  const m={exports:{}};new Function('require','module','exports',compiled)(s=>s==='next/navigation'?{notFound(){throw Error('404');},redirect(){throw Error('LOGIN');}}:s==='@/lib/core-data'?{getSessionProfile:async()=>session}:s==='@/lib/agrovoo-qa-negative-cases'?{qaCompanies}:s==='@/lib/dronegestor-role'?{droneGestorRole:()=> 'piloto'}:s==='react/jsx-runtime'?{jsx:()=> 'RENDERED'}:{NegativeApiRunner(){}},m,m.exports);return await m.exports.default();
 }finally{if(prior===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=prior;}
}
const valid={user:{id:'u'},profile:{status:'ativo',empresa_id:qaCompanies.p63.company,email:'qa@example.invalid'},appsLiberados:[{slug:'dronegestor',canAccess:true}]};
test('executor é inacessível em produção, sem sessão, sem app ou fora dos tenants fictícios',async()=>{
 await assert.rejects(page('production',valid),/404/);
 await assert.rejects(page('preview',{}),/LOGIN/);
 await assert.rejects(page('preview',{...valid,profile:{...valid.profile,empresa_id:'real-company'}}),/404/);
 await assert.rejects(page('preview',{...valid,appsLiberados:[]}),/404/);
 assert.equal(await page('preview',valid),'RENDERED');
});
test('matriz é fechada em endpoints internos e sem OAuth',()=>{
 for(const c of Object.values(qaCompanies))for(const role of ['admin_empresa','gestor_operacional','responsavel_tecnico','piloto']){
  const cases=negativeCases(c.company,role);assert.equal(new Set(cases.map(x=>x.id)).size,cases.length);
  for(const item of cases){assert.match(item.path,/^\/api\/dronegestor\//);assert.doesNotMatch(item.path,/google|callback|disconnect/);assert.ok(item.expected.every(s=>[403,404,405].includes(s)));}
 }
 assert.throws(()=>negativeCases('real-company','admin_empresa'));
});
