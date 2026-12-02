// Test-only fixture, no Supabase, real credentials, or Auth admin calls.
import {randomUUID} from 'node:crypto';
export const qa={session:null,tables:{},failMirror:false,authCalls:0};
export const getSessionProfile=async()=>qa.session;
const names=['core_apps','core_empresas','core_empresa_categorias','core_empresa_apps','core_assinaturas','core_usuarios','core_usuario_app_permissoes','core_logs'];
export function reset(tables){qa.tables=Object.fromEntries(names.map(n=>[n,structuredClone(tables[n]||[])]));qa.failMirror=false;qa.authCalls=0;}
export function createSupabaseAdminClient(){
 return {auth:{admin:{createUser(){qa.authCalls++;throw Error('Auth forbidden in isolated test')},deleteUser(){qa.authCalls++;throw Error('Auth forbidden in isolated test')}}},from(table){
  if(!names.includes(table))throw Error('Unexpected table: '+table);
  let filters=[],mode='select',payload,keys=[],limit=Infinity,single=false;
  const q={select(){return q},eq(k,v){filters.push(r=>r[k]===v);return q},in(k,v){filters.push(r=>v.includes(r[k]));return q},
   ilike(k,v){filters.push(r=>String(r[k]).toLowerCase()===v.replace(/\\([%_\\])/g,'$1').toLowerCase());return q},
   order(){return q},limit(n){limit=n;return q},maybeSingle(){single=true;return q},single(){single=true;return q},
   insert(v){mode='insert';payload=v;return q},update(v){mode='update';payload=v;return q},
   upsert(v,o){mode='upsert';payload=v;keys=o.onConflict.split(',');return q},delete(){mode='delete';return q},
   then(a,b){return Promise.resolve().then(run).then(a,b)}};
  function run(){
   let rows=qa.tables[table],found=rows.filter(r=>filters.every(f=>f(r))).slice(0,limit),data;
   if(table==='core_assinaturas'&&mode!=='select'&&qa.failMirror){qa.failMirror=false;return {data:null,error:new Error('QA mirror failure')}}
   if(mode==='select')data=found;
   else if(mode==='insert'){const row={id:randomUUID(),...payload};rows.push(row);data=[row]}
   else if(mode==='update'){for(const row of found)Object.assign(row,payload);data=found}
   else if(mode==='upsert'){let row=rows.find(r=>keys.every(k=>r[k]===payload[k]));if(row)Object.assign(row,payload);else{row={id:randomUUID(),...payload};rows.push(row)}data=[row]}
   else{qa.tables[table]=rows.filter(r=>!found.includes(r));data=found}
   return {data:structuredClone(single?(data[0]??null):data),error:null};
  }
  return q;
 }};
}
