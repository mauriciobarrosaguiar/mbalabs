// Disposable SQL adapter at the existing route-test injection seam. No network.
import {PGlite} from '@electric-sql/pglite';
export {state,getSessionProfile} from './dronegestor-planning-fixture.mjs';
let database;
export async function open(path){database=new PGlite(path);await database.waitReady;return database;}
export async function close(){await database.close();}
export const db=()=>database;
export function createSupabaseAdminClient(){return {from(table){
 if(!['core_logs','agrodoc_cloud_files','core_usuarios'].includes(table))throw Error('Unexpected table '+table);
 const filters=[],params=[],orders=[];let mode='read',payload,take=null,one=false;
 const key=k=>{if(k.includes('->>')){const [a,b]=k.split('->>');if(!/^[a-zA-Z_]+$/.test(a+b))throw Error('Unsafe field');return `"${a}"->>'${b}'`;}if(!/^[a-zA-Z_]+$/.test(k))throw Error('Unsafe field');return `"${k}"`;};
 const value=v=>{params.push(v);return '$'+params.length;};
 const q={select(){return q;},eq(k,v){filters.push(`${key(k)}=${value(v)}`);return q;},is(k,v){if(v!==null)throw Error('Only NULL');filters.push(`${key(k)} IS NULL`);return q;},contains(k,v){filters.push(`${key(k)} @> ${value(JSON.stringify(v))}::jsonb`);return q;},in(k,v){filters.push(`${key(k)} IN (${v.map(value).join(',')})`);return q;},order(k,o={}){orders.push(`${key(k)} ${o.ascending===false?'DESC':'ASC'}`);return q;},limit(n){take=n;return q;},insert(v){mode='insert';payload=v;return q;},update(v){mode='update';payload=v;return q;},delete(){mode='delete';return q;},single(){one=true;return q;},maybeSingle(){one=true;return q;},then(a,b){return execute().then(a,b);}};
 async function execute(){try{
  let sql;
  if(mode==='insert'){
   const rows=Array.isArray(payload)?payload:[payload],keys=Object.keys(rows[0]);
   sql=`INSERT INTO ${table} (${keys.map(key).join(',')}) VALUES `+rows.map(row=>'('+keys.map(k=>value(k==='detalhes'?JSON.stringify(row[k]):row[k])).join(',')+')').join(',')+' RETURNING *';
  }else{
   const where=filters.length?' WHERE '+filters.join(' AND '):'';
   if(mode==='update')sql=`UPDATE ${table} SET `+Object.entries(payload).map(([k,v])=>`${key(k)}=${value(k==='detalhes'?JSON.stringify(v):v)}`).join(',')+where+' RETURNING *';
   else if(mode==='delete')sql=`DELETE FROM ${table}`+where+' RETURNING *';
   else sql=`SELECT * FROM ${table}`+where+(orders.length?' ORDER BY '+orders.join(','):'')+(take!==null?' LIMIT '+Number(take):'');
  }
  const r=await database.query(sql,params);return {data:one?r.rows[0]??null:r.rows,error:null};
 }catch(error){return {data:null,error};}}
 return q;
}};}
