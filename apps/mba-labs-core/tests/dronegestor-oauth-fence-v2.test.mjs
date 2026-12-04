import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {registerHooks} from 'node:module';
import {PGlite} from '@electric-sql/pglite';
import {NextRequest} from 'next/server.js';
import {state} from './helpers/qa-oauth-v2-sql-adapter.mjs';
const fixture=new URL('./helpers/qa-oauth-v2-sql-adapter.mjs',import.meta.url).href;
const hook=registerHooks({resolve(s,c,n){
 if(['server-only','@/lib/core-data','@/lib/dronegestor-role','@mba-labs/shared/supabase/server'].includes(s))return{url:fixture,shortCircuit:true};
 if(s.startsWith('@/lib/'))return{url:new URL('../src/lib/'+s.slice(6)+'.ts',import.meta.url).href,shortCircuit:true};
 if(s==='next/server')return n('next/server.js',c);return n(s,c);
}});
const cloud=await import('../src/lib/agrodoc-cloud.ts');
const {GET:start}=await import('../src/app/api/dronegestor/cloud/google/start/route.ts');
const {GET:callback}=await import('../src/app/api/dronegestor/cloud/google/callback/route.ts');
hook.deregister();
Object.assign(process.env,{AGRODOC_GOOGLE_CLIENT_ID:'qa-client',AGRODOC_GOOGLE_CLIENT_SECRET:'qa-secret',AGRODOC_GOOGLE_REDIRECT_URI:'https://example.invalid/api/dronegestor/cloud/google/callback',AGRODOC_CLOUD_ENCRYPTION_KEY:'qa-only-synthetic-secret-at-least-32-characters'});
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',actor=state.user;
const CA='00000000-0000-4000-8000-000000000011',CB='00000000-0000-4000-8000-000000000012';
const X='00000000-0000-4000-8000-000000000021',Y='00000000-0000-4000-8000-000000000022';
const version='2026-12-04T00:00:00.000Z';
const ctx=owner=>({owner_type:'empresa',owner_id:owner,user_id:actor,can_manage:true});
const base='https://example.invalid/api/dronegestor/cloud/google/';
const scope=owner=>createHash('sha256').update('empresa:'+owner).digest('hex').slice(0,24);
const originalFetch=globalThis.fetch;
let calls=[],providerMode='ok';
function label(owner){return owner===A?'A':'B';}
globalThis.fetch=async(url,opts={})=>{
 const path=String(url);calls.push(path.split('?')[0]);
 if(path==='https://oauth2.googleapis.com/token'){
  if(providerMode==='timeout')throw new TypeError('synthetic lost response');
  if(providerMode==='denied')return Response.json({error:'invalid_grant'},{status:400});
  const g=opts.body.get('grant_type');const who=g==='refresh_token'?opts.body.get('refresh_token').endsWith('A')?'A':'B':label(state.owner);
  return Response.json({access_token:'new-access-'+who,refresh_token:'new-refresh-'+who,expires_in:3600,scope:'https://www.googleapis.com/auth/drive.file'});
 }
 if(path==='https://openidconnect.googleapis.com/v1/userinfo')return Response.json({sub:'synthetic-'+label(state.owner),email:'qa-'+label(state.owner)+'@example.invalid'});
 if(path.startsWith('https://www.googleapis.com/drive/v3/files/root-')){
  return Response.json({id:'root-'+label(state.owner),mimeType:'application/vnd.google-apps.folder',trashed:false,appProperties:{agrovoo_scope:scope(state.owner)}});
 }
 throw Error('UNEXPECTED_NETWORK: '+path.split('?')[0]);
};
async function setup(){
 state.db=new PGlite();
 await state.db.exec('CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;');
 await state.db.exec(readFileSync(new URL('../../../supabase/migrations/20261117190000_agrodoc_cloud_storage.sql',import.meta.url),'utf8'));
 await state.db.exec(readFileSync(new URL('./helpers/qa-oauth-existing-binding.sql',import.meta.url),'utf8'));
 await state.db.exec('CREATE UNIQUE INDEX qa_identity_unique ON public.agrodoc_cloud_connections(provider,account_subject) WHERE account_subject IS NOT NULL;');
 for(const [owner,id,tag] of [[A,CA,'A'],[B,CB,'B']]){
  await state.db.query("INSERT INTO agrodoc_cloud_connections(id,owner_type,owner_id,provider,account_subject,account_email,root_folder_id,status,refresh_token_encrypted,access_token_encrypted,token_expires_at,updated_at) VALUES($1,'empresa',$2,'google_drive',$3,$4,$5,'connected',$6,$7,'2000-01-01',$8)",[id,owner,'synthetic-'+tag,'qa-'+tag+'@example.invalid','root-'+tag,cloud.encryptCloud('refresh-'+tag),cloud.encryptCloud('access-'+tag),version]);
  await state.db.query("INSERT INTO agrodoc_cloud_folders(owner_type,owner_id,provider,folder_key,provider_folder_id) VALUES('empresa',$1,'google_drive',$2,$3)",[owner,'account:synthetic-'+tag+':scope:'+scope(owner)+':root','root-'+tag]);
  await state.db.query("INSERT INTO agrodoc_cloud_files(owner_type,owner_id,os_id,category,original_name,mime_type,size_bytes,uploaded_by,status) VALUES('empresa',$1,'os-'+$2,'foto','synthetic','image/png',1,$3,'synced')".replace("'os-'+$2","$2"),[owner,'os-'+tag,actor]);
 }
 await state.db.exec(readFileSync(new URL('../../../docs/agrodoc-cloud/revocation-schema-v2-proposal.sql',import.meta.url),'utf8'));
 await state.db.exec('SET ROLE service_role');
 calls=[];providerMode='ok';state.owner=A;
}
async function close(){await state.db.close();state.db=null;}
async function row(owner){return cloud.cloudConnection(ctx(owner));}
const rpc=(n,args={})=>cloud.oauthFenceRpc('agrodoc_oauth_v2_'+n,args);
const claim=(id,kind,owner,connection=null,v=null,epoch=null)=>rpc('claim',{p_id:id,p_kind:kind,p_owner_type:'empresa',p_owner:owner,p_connection:connection,p_version:v,p_epoch:epoch});
const rows=async sql=>JSON.parse(JSON.stringify((await state.db.query(sql)).rows,(_,x)=>typeof x==='bigint'?String(x):x));
async function consent(){const r=await start(new NextRequest(base+'start'));const cookie=r.cookies.get('agrodoc_drive_oauth');return {r,cookie,state:cookie?JSON.parse(cloud.decryptCloud(cookie.value)):null};}
async function complete(c){return callback(new NextRequest(base+'callback?code=qa-code&state='+encodeURIComponent(c.state.state),{headers:{cookie:'agrodoc_drive_oauth='+c.cookie.value}}));}
test('real OAuth handlers and identity fences on disposable PostgreSQL',async t=>{
 try{
 await setup();
 try{
 await t.test('actual start and callback persist the original identity via guarded RPC',async()=>{
  const before=await row(A);const c=await consent();assert.equal(new URL(c.r.headers.get('location')).hostname,'accounts.google.com');assert.equal(c.state.epoch,'0');
  const response=await complete(c);assert.equal(new URL(response.headers.get('location')).searchParams.get('drive'),'connected');
  const after=await row(A);assert.equal(after.id,before.id);assert.equal(after.account_subject,before.account_subject);assert.equal(after.root_folder_id,before.root_folder_id);
  assert.equal((await rows('SELECT count(*)::int AS n FROM agrodoc_oauth_operations'))[0].n,0);
  assert.equal((await rows("SELECT count(*)::int n FROM agrodoc_cloud_events WHERE action='connection_authorized'"))[0].n,1);
 });
 await t.test('old cookie without epoch cannot reach Google token endpoint',async()=>{
  const c=await consent();delete c.state.epoch;c.cookie.value=cloud.encryptCloud(JSON.stringify(c.state));const n=calls.length;const r=await complete(c);assert.match(new URL(r.headers.get('location')).searchParams.get('drive_error'),/antiga/);assert.equal(calls.length,n);
 });
 await t.test('stale consent is invalidated before remote exchange by revocation epoch',async()=>{
  const c=await consent();const a=await row(A);assert.equal(await claim(X,'revoke',A,CA,a.updated_at),true);assert.equal(await rpc('release',{p_id:X}),true);const n=calls.length;const r=await complete(c);assert.match(new URL(r.headers.get('location')).searchParams.get('drive_error'),/antiga|concorrente/);assert.equal(calls.length,n);
 });
 await t.test('pending revoke A does not block actual refresh and cached access B',async()=>{
  const a=await row(A);const b=await row(B);const files=await rows('SELECT * FROM agrodoc_cloud_files ORDER BY id');const folders=await rows('SELECT * FROM agrodoc_cloud_folders ORDER BY id');
  assert.equal(await claim(X,'revoke',A,CA,a.updated_at),true);assert.equal(await rpc('sent',{p_id:X}),true);
  assert.equal(await rpc('release',{p_id:X}),false);
  const n=calls.length;await assert.rejects(cloud.googleAccessToken(ctx(A)),/revogação|Desconexão/);assert.equal(calls.length,n);
  state.owner=B;const refreshed=await cloud.googleAccessToken(ctx(B));assert.equal(refreshed.token,'new-access-B');assert.equal((await row(B)).account_subject,b.account_subject);assert.equal(cloud.decryptCloud((await row(B)).refresh_token_encrypted),'new-refresh-B');assert.equal(calls.length,n+1);
  assert.equal((await cloud.googleAccessToken(ctx(B))).token,'new-access-B');assert.equal(calls.length,n+1);
  assert.deepEqual(await row(A),a);
  const blocked=await consent();assert.match(new URL(blocked.r.headers.get('location')).searchParams.get('drive_error'),/temporariamente/);
  assert.equal(await claim(Y,'refresh',A,CA,a.updated_at),false);
  await assert.rejects(state.db.query("UPDATE agrodoc_cloud_connections SET access_token_encrypted='legacy' WHERE id=$1",[CA]),{code:'55000'});
  await assert.rejects(state.db.query("INSERT INTO agrodoc_cloud_files(owner_type,owner_id,os_id,category,original_name,mime_type,size_bytes,uploaded_by,status) VALUES('empresa',$1,'new','foto','fake','image/png',1,$2,'pending')",[A,actor]),{code:'55000'});
  assert.equal(await rpc('accept_revoke',{p_id:X,p_actor:actor}),true);
  const disconnected=await row(A);assert.equal(disconnected.status,'disconnected');assert.equal(disconnected.account_subject,a.account_subject);assert.equal(disconnected.root_folder_id,a.root_folder_id);assert.equal(disconnected.refresh_token_encrypted,null);
  assert.deepEqual(await rows('SELECT * FROM agrodoc_cloud_files ORDER BY id'),files);assert.deepEqual(await rows('SELECT * FROM agrodoc_cloud_folders ORDER BY id'),folders);
  assert.equal((await cloud.googleAccessToken(ctx(B))).token,'new-access-B');assert.equal(await rpc('release',{p_id:X}),false);
 });
 }finally{await close();}
 await setup();
 try{
 await t.test('ambiguous refresh A retains reservation but B continues normally',async()=>{
  providerMode='timeout';await assert.rejects(cloud.googleAccessToken(ctx(A)),/synthetic/);
  assert.equal((await rows("SELECT count(*)::int n FROM agrodoc_oauth_operations WHERE kind='refresh' AND phase='remote_started'"))[0].n,1);
  const n=calls.length;await assert.rejects(cloud.googleAccessToken(ctx(A)),/concorrente/);assert.equal(calls.length,n);
  providerMode='ok';state.owner=B;assert.equal((await cloud.googleAccessToken(ctx(B))).token,'new-access-B');
  const a=await row(A);assert.equal(await claim(X,'revoke',A,CA,a.updated_at),false);
 });
 }finally{await close();}
 await setup();
 try{
 await t.test('definitive OAuth rejection releases the reservation, no fake success',async()=>{
  providerMode='denied';await assert.rejects(cloud.googleAccessToken(ctx(A)),/expirou|revogada/);
  assert.equal((await rows('SELECT count(*)::int n FROM agrodoc_oauth_operations'))[0].n,0);
  providerMode='ok';assert.equal((await cloud.googleAccessToken(ctx(A))).token,'new-access-A');
 });
 await t.test('unknown identity exchange blocks revocation, not unrelated renewal',async()=>{
  const epoch=await rpc('epoch');assert.equal(await claim(X,'exchange',A,null,null,epoch),true);assert.equal(await rpc('sent',{p_id:X}),true);
  const b=await row(B);assert.equal(await claim(Y,'revoke',B,CB,b.updated_at),false);
  state.owner=B;assert.equal((await cloud.googleAccessToken(ctx(B))).token,'new-access-B');
  assert.equal(await rpc('release',{p_id:X}),false);assert.equal(await rpc('observed',{p_id:X}),true);assert.equal(await rpc('release',{p_id:X}),true);
 });
 await t.test('untrusted roles cannot access or execute fence RPC',async()=>{
  const [p]=await rows("SELECT has_table_privilege('authenticated','agrodoc_oauth_operations','SELECT') AS rd, has_function_privilege('anon','agrodoc_oauth_v2_release(uuid)','EXECUTE') AS release");
  assert.equal(p.rd,false);assert.equal(p.release,false);
 });
 }finally{await close();}
 }finally{globalThis.fetch=originalFetch;if(state.db)await close();}
});
