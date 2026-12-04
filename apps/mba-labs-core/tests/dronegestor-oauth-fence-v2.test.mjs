import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {registerHooks} from 'node:module';
import {PGlite} from '@electric-sql/pglite';
import {NextRequest} from 'next/server.js';
import {state} from './helpers/qa-oauth-v2-sql-adapter.mjs';
const fixture=new URL('./helpers/qa-oauth-v2-sql-adapter.mjs',import.meta.url).href;
const hook=registerHooks({resolve(s,c,n){
 if(['server-only','@/lib/core-data','@/lib/dronegestor-role','@mba-labs/shared/supabase/server','@/lib/agrodoc-oauth-transition'].includes(s))return{url:fixture,shortCircuit:true};
 if(s.startsWith('@/lib/'))return{url:new URL('../src/lib/'+s.slice(6)+'.ts',import.meta.url).href,shortCircuit:true};
 if(s==='next/server')return n('next/server.js',c);return n(s,c);
}});
const cloud=await import('../src/lib/agrodoc-cloud.ts');
const {GET:start}=await import('../src/app/api/dronegestor/cloud/google/start/route.ts');
const {GET:callback}=await import('../src/app/api/dronegestor/cloud/google/callback/route.ts');
const {GET:cloudGet,POST:cloudPost}=await import('../src/app/api/dronegestor/cloud/route.ts');
hook.deregister();
Object.assign(process.env,{AGRODOC_GOOGLE_CLIENT_ID:'qa-client',AGRODOC_GOOGLE_CLIENT_SECRET:'qa-secret',AGRODOC_GOOGLE_REDIRECT_URI:'https://example.invalid/api/dronegestor/cloud/google/callback',AGRODOC_CLOUD_ENCRYPTION_KEY:'qa-only-synthetic-secret-at-least-32-characters'});
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',actor=state.user;
const C='00000000-0000-4000-8000-000000000004',D='00000000-0000-4000-8000-000000000005';
const CA='00000000-0000-4000-8000-000000000011',CB='00000000-0000-4000-8000-000000000012';
const X='00000000-0000-4000-8000-000000000021',Y='00000000-0000-4000-8000-000000000022';
const projectFor=owner=>owner===C?'dedicated-c':owner===D?'dedicated-d':'legacy';
const registry={'dedicated-c':{projectNumber:'200',clientId:'qa-client-c',clientSecret:'qa-secret-c'},'dedicated-d':{projectNumber:'300',clientId:'qa-client-d',clientSecret:'qa-secret-d'}};
const version='2026-12-04T00:00:00.000Z';
const ctx=owner=>({owner_type:'empresa',owner_id:owner,user_id:actor,can_manage:true});
const base='https://example.invalid/api/dronegestor/cloud/google/';
const scope=owner=>createHash('sha256').update('empresa:'+owner).digest('hex').slice(0,24);
const originalFetch=globalThis.fetch;
let calls=[],providerMode='ok',identityOverride=null,clientCalls=[];
function label(owner){return owner===A?'A':owner===B?'B':owner===C?'C':'D';}
globalThis.fetch=async(url,opts={})=>{
 const path=String(url);calls.push(path.split('?')[0]);
 if(path==='https://oauth2.googleapis.com/revoke'){
  assert.equal(opts.method,'POST');assert.equal(opts.redirect,'error');assert.match(opts.body.get('token'),/refresh-/);
  if(providerMode==='revoke_timeout')throw new TypeError('synthetic revocation reply lost');
  if(providerMode==='revoke_503')return new Response('',{status:503});
  return new Response('',{status:200});
 }
 if(path==='https://oauth2.googleapis.com/token'){
  if(providerMode==='timeout')throw new TypeError('synthetic lost response');
  if(providerMode==='denied')return Response.json({error:'invalid_grant'},{status:400});
  const g=opts.body.get('grant_type');const who=g==='refresh_token'?opts.body.get('refresh_token').slice(-1):label(state.owner);
  clientCalls.push({kind:g,client:opts.body.get('client_id'),owner:state.owner});
  const actualOwner=g==='refresh_token'?({A,B,C,D})[who]:state.owner;
  const expected=projectFor(actualOwner)==='legacy'?'qa-client':registry[projectFor(actualOwner)].clientId;
  assert.equal(opts.body.get('client_id'),expected);
  return Response.json({access_token:'new-access-'+who,refresh_token:'new-refresh-'+who,expires_in:3600,scope:'https://www.googleapis.com/auth/drive.file'});
 }
 if(path==='https://openidconnect.googleapis.com/v1/userinfo')return Response.json({sub:'synthetic-'+(identityOverride||label(state.owner)),email:'qa-'+(identityOverride||label(state.owner))+'@example.invalid'});
 if(path.startsWith('https://www.googleapis.com/drive/v3/files?')){
  if(opts.method==='POST'){assert.equal(JSON.parse(opts.body).appProperties.agrovoo_scope,scope(state.owner));return Response.json({id:'root-'+label(state.owner)});}
  return Response.json({files:[]});
 }
 if(path.startsWith('https://www.googleapis.com/drive/v3/files/root-')){
  return Response.json({id:'root-'+label(state.owner),mimeType:'application/vnd.google-apps.folder',trashed:false,appProperties:{agrovoo_scope:scope(state.owner)}});
 }
 throw Error('UNEXPECTED_NETWORK: '+path.split('?')[0]);
};
async function setup(dataDir){
 state.db=dataDir?new PGlite(dataDir):new PGlite();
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
 await state.db.exec("INSERT INTO agrodoc_oauth_projects(project_key,google_project_number,oauth_client_id) VALUES('legacy','100','qa-client'),('dedicated-c','200','qa-client-c'),('dedicated-d','300','qa-client-d')");
 await state.db.query("INSERT INTO agrodoc_oauth_owner_projects(owner_type,owner_id,project_key) VALUES('empresa',$1,'legacy'),('empresa',$2,'legacy'),('empresa',$3,'dedicated-c'),('empresa',$4,'dedicated-d')",[A,B,C,D]);
 await state.db.exec('SET ROLE service_role');
 process.env.AGRODOC_GOOGLE_PROJECTS_JSON=JSON.stringify(registry);
 clientCalls=[];identityOverride=null;calls=[];providerMode='ok';state.owner=A;state.manage=true;state.enableRevoke=false;state.rpcFault=null;
}
async function close(){await state.db.close();state.db=null;}
async function row(owner){return cloud.cloudConnection(ctx(owner));}
const rpc=(n,args={})=>cloud.oauthFenceRpc('agrodoc_oauth_v2_'+n,args);
const claim=(id,kind,owner,connection=null,v=null,epoch=null)=>rpc('claim',{p_id:id,p_kind:kind,p_owner_type:'empresa',p_owner:owner,p_project:projectFor(owner),p_connection:connection,p_version:v,p_epoch:epoch});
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
  assert.equal(await rpc('ack_revoke',{p_id:X,p_actor:actor,p_owner_type:'empresa',p_owner:A}),true);
  assert.equal(await rpc('reconcile_revoke',{p_id:X,p_actor:actor,p_owner_type:'empresa',p_owner:A,p_mode:'finish_acknowledged'}),'remote_accepted');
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
  const epoch=await rpc('epoch',{p_owner_type:'empresa',p_owner:A,p_project:'legacy'});assert.equal(await claim(X,'exchange',A,null,null,epoch),true);assert.equal(await rpc('sent',{p_id:X}),true);
  const b=await row(B);assert.equal(await claim(Y,'revoke',B,CB,b.updated_at),false);
  state.owner=B;assert.equal((await cloud.googleAccessToken(ctx(B))).token,'new-access-B');
  assert.equal(await rpc('release',{p_id:X}),false);assert.equal(await rpc('observed',{p_id:X}),true);assert.equal(await rpc('release',{p_id:X}),true);
 });
 await t.test('untrusted roles cannot access or execute fence RPC',async()=>{
  const [p]=await rows("SELECT has_table_privilege('authenticated','agrodoc_oauth_operations','SELECT') AS rd, has_function_privilege('anon','agrodoc_oauth_v2_release(uuid)','EXECUTE') AS release");
  assert.equal(p.rd,false);assert.equal(p.release,false);
 });
 }finally{await close();}
 const action=async(body,origin='https://example.invalid')=>cloudPost(new Request('https://example.invalid/api/dronegestor/cloud',{method:'POST',headers:{'Content-Type':'application/json',origin},body:JSON.stringify(body)}));
 const status=async()=>{const r=await cloudGet();assert.equal(r.status,200);return (await r.json()).revocation;};
 const recovery=(id,mode,extra={},origin)=>action({action:'revocation_reconcile',operationId:id,mode,...extra},origin);
 const history=async name=>(await state.db.query('SELECT count(*)::int n FROM agrodoc_cloud_events WHERE action=$1',[name])).rows[0].n;
 const revokes=()=>calls.filter(p=>p==='https://oauth2.googleapis.com/revoke').length;
 await setup();
 try{
 await t.test('crash before send: reservation is cancelled atomically, replay idempotent, late sender fenced',async()=>{
  const original=await row(A);state.enableRevoke=true;state.rpcFault={name:'agrodoc_oauth_v2_claim',when:'after'};
  const first=await action({action:'disconnect'});assert.equal(first.status,202);assert.equal(revokes(),0);
  const saved=await status();assert.equal(saved.phase,'reserved');assert.equal(saved.sentAt,null);
  assert.deepEqual(Object.keys(saved).sort(),['createdAt','id','localDisconnectedAt','phase','providerAckAt','sentAt'].sort());
  assert.equal((await recovery(saved.id,'cancel_before_send',{},'https://outside.invalid')).status,403);
  state.owner=B;assert.equal(await status(),null);assert.equal((await recovery(saved.id,'cancel_before_send')).status,409);state.owner=A;
  state.manage=false;assert.equal((await recovery(saved.id,'cancel_before_send')).status,403);state.manage=true;
  const cancel=await recovery(saved.id,'cancel_before_send');assert.equal(cancel.status,200);
  assert.equal(await status(),null);assert.equal(await rpc('sent',{p_id:saved.id}),false);
  assert.equal((await recovery(saved.id,'cancel_before_send')).status,200);assert.equal(await history('connection_revocation_cancelled_before_send'),1);
  assert.deepEqual(await row(A),original);assert.equal(revokes(),0);
 });
 }finally{await close();}
 await setup();
 try{
 await t.test('Google accepted, acknowledgement commit response lost: recover locally, never resend',async()=>{
  const b=await row(B);const a=await row(A);const files=await rows('SELECT * FROM agrodoc_cloud_files ORDER BY id');const folders=await rows('SELECT * FROM agrodoc_cloud_folders ORDER BY id');
  state.enableRevoke=true;state.rpcFault={name:'agrodoc_oauth_v2_ack_revoke',when:'after'};
  assert.equal((await action({action:'disconnect'})).status,202);assert.equal(revokes(),1);
  const saved=await status();assert.equal(saved.phase,'remote_acknowledged');assert.ok(saved.providerAckAt);assert.equal(saved.localDisconnectedAt,null);assert.deepEqual(await row(A),a);
  assert.equal((await recovery(saved.id,'cancel_before_send')).status,409);
  assert.equal((await recovery(saved.id,'quarantine_uncertain',{confirmLocalOnly:true})).status,409);
  state.owner=B;assert.equal((await recovery(saved.id,'finish_acknowledged')).status,409);state.owner=A;
  const result=await recovery(saved.id,'finish_acknowledged');assert.equal(result.status,202);assert.match((await result.json()).message,/propagação ainda não comprovada/);
  const done=await status();assert.equal(done.phase,'remote_accepted');assert.ok(done.localDisconnectedAt);assert.equal(done.providerAckAt,saved.providerAckAt);
  assert.equal((await recovery(saved.id,'finish_acknowledged')).status,202);
  assert.equal(await history('connection_revocation_acknowledged'),1);assert.equal(await history('connection_revocation_accepted'),1);
  const local=await row(A);assert.equal(local.status,'disconnected');assert.equal(local.access_token_encrypted,null);assert.equal(local.refresh_token_encrypted,null);assert.equal(local.root_folder_id,a.root_folder_id);assert.equal(local.account_subject,a.account_subject);
  assert.deepEqual(await row(B),b);assert.deepEqual(await rows('SELECT * FROM agrodoc_cloud_files ORDER BY id'),files);assert.deepEqual(await rows('SELECT * FROM agrodoc_cloud_folders ORDER BY id'),folders);
  assert.equal(await rpc('release',{p_id:saved.id}),false);assert.equal(revokes(),1);
  assert.equal((await cloud.googleAccessToken(ctx(B))).token,'new-access-B');assert.equal(revokes(),1);
 });
 }finally{await close();}
 await setup();
 try{
 await t.test('local finalization commit response lost: read status and replay without duplicate history',async()=>{
  state.enableRevoke=true;state.rpcFault={name:'agrodoc_oauth_v2_reconcile_revoke',when:'after'};
  const r=await action({action:'disconnect'});assert.equal(r.status,202);assert.equal(revokes(),1);
  const saved=await status();assert.equal(saved.phase,'remote_accepted');assert.equal((await recovery(saved.id,'finish_acknowledged')).status,202);
  assert.equal(await history('connection_revocation_accepted'),1);assert.equal(await history('connection_revocation_acknowledged'),1);assert.equal(revokes(),1);
 });
 }finally{await close();}
 await setup();
 try{
 await t.test('network timeout: no fabricated acknowledgement, explicit local-only quarantine, late ACK recorded',async()=>{
  const a=await row(A);const b=await row(B);state.enableRevoke=true;providerMode='revoke_timeout';
  const r=await action({action:'disconnect'});assert.equal(r.status,202);assert.equal(revokes(),1);
  const saved=await status();assert.equal(saved.phase,'remote_started');assert.ok(saved.sentAt);assert.equal(saved.providerAckAt,null);
  assert.deepEqual(await row(A),a);assert.equal((await recovery(saved.id,'finish_acknowledged',{providerAckAt:new Date().toISOString()})).status,409);
  assert.equal((await recovery(saved.id,'cancel_before_send')).status,409);
  assert.equal((await recovery(saved.id,'quarantine_uncertain')).status,400);
  assert.equal((await recovery(saved.id,'quarantine_uncertain',{confirmLocalOnly:true})).status,202);
  assert.equal((await recovery(saved.id,'quarantine_uncertain',{confirmLocalOnly:true})).status,202);
  const quarantined=await status();assert.equal(quarantined.phase,'local_quarantined');assert.equal(quarantined.providerAckAt,null);assert.ok(quarantined.localDisconnectedAt);
  assert.equal((await row(A)).status,'disconnected');assert.equal((await row(A)).refresh_token_encrypted,null);assert.equal((await row(A)).account_subject,a.account_subject);assert.deepEqual(await row(B),b);
  assert.equal(await history('connection_revocation_quarantined'),1);assert.equal(await history('connection_revocation_acknowledged'),0);
  assert.equal(await rpc('release',{p_id:saved.id}),false);
  assert.equal(await rpc('ack_revoke',{p_id:saved.id,p_actor:actor,p_owner_type:'empresa',p_owner:B}),false);
  assert.equal(await rpc('ack_revoke',{p_id:saved.id,p_actor:actor,p_owner_type:'empresa',p_owner:A}),true);
  assert.equal(await rpc('ack_revoke',{p_id:saved.id,p_actor:actor,p_owner_type:'empresa',p_owner:A}),true);
  const late=await status();assert.equal(late.phase,'remote_accepted');assert.ok(late.providerAckAt);assert.equal(late.localDisconnectedAt,quarantined.localDisconnectedAt);
  assert.equal(await history('connection_revocation_acknowledged'),1);
  assert.equal((await row(A)).refresh_token_encrypted,null);assert.equal(revokes(),1);
 });
 }finally{await close();}
 await setup();
 try{
 await t.test('sent marker reply lost: no provider call, outcome still fenced; 503 is not success',async()=>{
  state.enableRevoke=true;state.rpcFault={name:'agrodoc_oauth_v2_sent',when:'after'};
  assert.equal((await action({action:'disconnect'})).status,202);assert.equal(revokes(),0);
  const saved=await status();assert.equal(saved.phase,'remote_started');assert.equal((await recovery(saved.id,'cancel_before_send')).status,409);
  state.owner=B;providerMode='revoke_503';assert.equal((await action({action:'disconnect'})).status,202);assert.equal(revokes(),1);
  const b=await status();assert.equal(b.phase,'remote_started');assert.equal(b.providerAckAt,null);assert.equal((await row(B)).status,'connected');
  assert.equal(await rpc('release',{p_id:b.id}),false);
 });
 await t.test('recovery and acknowledgement RPCs denied to untrusted roles',async()=>{
  const [priv]=await rows("SELECT has_function_privilege('anon','agrodoc_oauth_v2_ack_revoke(uuid,uuid,text,uuid)','EXECUTE') AS ack,has_function_privilege('authenticated','agrodoc_oauth_v2_reconcile_revoke(uuid,uuid,text,uuid,text)','EXECUTE') AS rec,has_function_privilege('authenticated','agrodoc_oauth_v2_revocation_status(text,uuid)','EXECUTE') AS status");
  assert.deepEqual(priv,{ack:false,rec:false,status:false});
 });
 }finally{await close();}
 const disk=mkdtempSync(join(tmpdir(),'agrovoo-revoke-qa-'));
 try{
 await setup(disk);
 await t.test('persisted acknowledgement survives database close and reopen, recovery uses no remote request',async()=>{
  state.enableRevoke=true;state.rpcFault={name:'agrodoc_oauth_v2_reconcile_revoke',when:'before'};
  const r=await action({action:'disconnect'});assert.equal(r.status,202);assert.equal(revokes(),1);
  const before=await status();assert.equal(before.phase,'remote_acknowledged');
  const files=await rows('SELECT * FROM agrodoc_cloud_files ORDER BY id');
  await close();state.db=new PGlite(disk);await state.db.exec('SET ROLE service_role');
  state.rpcFault=null;state.enableRevoke=false; // Recovery must work even with revocation disabled.
  assert.deepEqual(await status(),before);assert.equal((await recovery(before.id,'finish_acknowledged')).status,202);
  assert.equal((await status()).phase,'remote_accepted');assert.equal((await row(A)).refresh_token_encrypted,null);
  assert.deepEqual(await rows('SELECT * FROM agrodoc_cloud_files ORDER BY id'),files);assert.equal(revokes(),1);
 });
 }finally{if(state.db)await close();rmSync(disk,{recursive:true,force:true});}
 await setup();
 try{
 await t.test('pending legacy revocation does not block a NEW customer in a dedicated Google project',async()=>{
  const a=await row(A);const b=await row(B);const docs=await rows('SELECT * FROM agrodoc_cloud_files ORDER BY id');
  // A revocation starts AFTER C received its consent cookie: only legacy epoch changes.
  state.owner=C;const c=await consent();assert.equal(c.state.projectKey,'dedicated-c');assert.equal(c.state.epoch,'0');
  assert.equal(new URL(c.r.headers.get('location')).searchParams.get('client_id'),'qa-client-c');
  assert.equal(await row(C),null);
  state.owner=A;state.enableRevoke=true;providerMode='revoke_timeout';
  assert.equal((await action({action:'disconnect'})).status,202);const pending=await status();assert.equal(pending.phase,'remote_started');
  state.owner=B;assert.match(new URL((await consent()).r.headers.get('location')).searchParams.get('drive_error'),/temporariamente/);
  state.owner=C;providerMode='ok';const response=await complete(c);assert.equal(new URL(response.headers.get('location')).searchParams.get('drive'),'connected');
  assert.equal((await row(C)).account_subject,'synthetic-C');assert.equal((await row(C)).root_folder_id,'root-C');
  assert.equal(clientCalls.at(-1).client,'qa-client-c');assert.deepEqual(await row(A),a);assert.deepEqual(await row(B),b);
  assert.deepEqual(await rows('SELECT * FROM agrodoc_cloud_files ORDER BY id'),docs);
  // Another new customer can also start and complete while the original reservation persists.
  state.owner=D;const d=await consent();assert.equal(d.state.projectKey,'dedicated-d');assert.equal(new URL((await complete(d)).headers.get('location')).searchParams.get('drive'),'connected');
  assert.equal(clientCalls.at(-1).client,'qa-client-d');state.owner=A;assert.deepEqual(await status(),pending);
 });
 await t.test('dedicated connection refresh uses original assigned credentials; no fallback to legacy',async()=>{
  state.owner=C;const c=await row(C);
  // Advance the clock locally to force renewal without mutating guarded credentials.
  const originalNow=Date.now;Date.now=()=>new Date(c.token_expires_at).getTime()+1000;
  try{assert.equal((await cloud.googleAccessToken(ctx(C))).token,'new-access-C');assert.equal(clientCalls.at(-1).client,'qa-client-c');}
  finally{Date.now=originalNow;}
  const saved=process.env.AGRODOC_GOOGLE_PROJECTS_JSON;process.env.AGRODOC_GOOGLE_PROJECTS_JSON='{}';
  try{const n=calls.length;assert.match(new URL((await consent()).r.headers.get('location')).searchParams.get('drive_error'),/não configurado/);assert.equal(calls.length,n);}
  finally{process.env.AGRODOC_GOOGLE_PROJECTS_JSON=saved;}
 });
 await t.test('project is selected from immutable assignment, not client or cookie; no cross-project claim',async()=>{
  state.owner=C;const c=await consent();const n=calls.length;c.state.projectKey='legacy';c.cookie.value=cloud.encryptCloud(JSON.stringify(c.state));
  assert.match(new URL((await complete(c)).headers.get('location')).searchParams.get('drive_error'),/projeto incompatível/);assert.equal(calls.length,n);
  assert.equal(await rpc('claim',{p_id:Y,p_kind:'exchange',p_owner_type:'empresa',p_owner:C,p_project:'legacy',p_epoch:'0'}),false);
  assert.equal(await rpc('epoch',{p_owner_type:'empresa',p_owner:C,p_project:'legacy'}),null);
  const saved=process.env.AGRODOC_GOOGLE_PROJECTS_JSON;process.env.AGRODOC_GOOGLE_PROJECTS_JSON=JSON.stringify({...registry,'dedicated-c':{...registry['dedicated-c'],projectNumber:'100'}});
  try{assert.match(new URL((await consent()).r.headers.get('location')).searchParams.get('drive_error'),/não conferem/);assert.equal(calls.length,n);}
  finally{process.env.AGRODOC_GOOGLE_PROJECTS_JSON=saved;}
 });
 await t.test('global identity uniqueness remains enforced across projects before any Drive access',async()=>{
  state.owner=C;const c=await consent();const prior=await row(C);identityOverride='A';const n=calls.length;
  const rejected=await complete(c);identityOverride=null;
  assert.match(new URL(rejected.headers.get('location')).searchParams.get('drive_error'),/já está vinculada/);
  assert.ok(calls.slice(n).every(x=>!x.includes('www.googleapis.com/drive/')));assert.deepEqual(await row(C),prior);
  assert.equal((await row(A)).account_subject,'synthetic-A');
 });
 await t.test('unprovisioned owner fails closed; application role cannot assign or relabel projects',async()=>{
  state.owner='00000000-0000-4000-8000-000000000099';const n=calls.length;
  assert.match(new URL((await consent()).r.headers.get('location')).searchParams.get('drive_error'),/não provisionado/);assert.equal(calls.length,n);
  const [priv]=await rows("SELECT has_table_privilege('service_role','agrodoc_oauth_owner_projects','INSERT') AS assign,has_column_privilege('service_role','agrodoc_oauth_projects','oauth_client_id','UPDATE') AS change_client,has_table_privilege('authenticated','agrodoc_oauth_projects','SELECT') AS read");
  assert.deepEqual(priv,{assign:false,change_client:false,read:false});
 });
 }finally{await close();}
 }finally{globalThis.fetch=originalFetch;if(state.db)await close();}
});
