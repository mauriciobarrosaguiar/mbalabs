import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const root=new URL('../../../',import.meta.url);
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',C='00000000-0000-4000-8000-000000000003';
test('SQL descartável: transferência, replay, histórico, reconexão e índice',async()=>{
 const db=new PGlite();
 try{
 await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;');
 for(const file of ['supabase/migrations/20261117190000_agrodoc_cloud_storage.sql','docs/AGROVOO-OAUTH-BIND-PROPOSAL.sql','docs/AGROVOO-OAUTH-UNIQUE-PROPOSAL.sql']) await db.exec(await readFile(new URL(file,root),'utf8'));
 const conn=(owner,subject)=>({owner_type:'empresa',owner_id:owner,provider:'google_drive',account_subject:subject,created_by:owner,access_token_encrypted:'fake',refresh_token_encrypted:'fake'});
 const bind=(c,g=null)=>db.query('SELECT agrodoc_bind_google_identity($1::jsonb,$2::jsonb)',[JSON.stringify(c),g&&JSON.stringify(g)]);
 const source=async()=>(await db.query('SELECT * FROM agrodoc_cloud_connections WHERE owner_id=$1',[A])).rows[0];
 await bind(conn(A,'fake-subject')); await bind(conn(A,'fake-subject'));
 await assert.rejects(bind(conn(B,'fake-subject')),e=>e.code==='23505');
 let src=await source();
 const grant={purpose:'google-identity-transfer',sourceId:src.id,sourceVersion:src.updated_at.toISOString(),sourceOwnerType:'empresa',sourceOwnerId:A,targetOwnerType:'empresa',targetOwnerId:B,subject:'fake-subject',actorId:A,expires:Date.now()+300000};
 await db.query("INSERT INTO agrodoc_cloud_files(owner_type,owner_id,os_id,category,original_name,mime_type,size_bytes,uploaded_by,status) VALUES('empresa',$1,'fake-os','test','fake.pdf','application/pdf',1,$1,'failed')",[A]);
 await assert.rejects(bind(conn(C,'fake-subject'),grant));
 await assert.rejects(bind(conn(B,'fake-subject'),{...grant,expires:0}));
 await bind(conn(A,'fake-subject'));
 await assert.rejects(bind(conn(B,'fake-subject'),grant));
 grant.sourceVersion=(await source()).updated_at.toISOString();
 await assert.rejects(bind({...conn(B,'fake-subject'),created_by:'invalid-uuid'},grant));
 assert.equal((await source()).account_subject,'fake-subject');
 await bind(conn(B,'fake-subject'),grant);
 await assert.rejects(bind(conn(C,'fake-subject'),{...grant,targetOwnerId:C}));
 await bind(conn(B,'fake-subject'));
 await assert.rejects(bind(conn(A,'different-subject')));
 src=await source();
 assert.equal(src.account_subject,null);assert.equal(src.status,'disconnected');assert.equal(src.refresh_token_encrypted,null);
 assert.equal((await db.query('SELECT owner_id FROM agrodoc_cloud_files')).rows[0].owner_id,A);
 assert.equal((await db.query("SELECT count(*)::int n FROM agrodoc_cloud_connections WHERE account_subject='fake-subject'")).rows[0].n,1);
 await db.exec('SET ROLE authenticated');
 await assert.rejects(bind(conn(C,'fake-other')),e=>e.code==='42501');
 }finally{await db.close();}
});
