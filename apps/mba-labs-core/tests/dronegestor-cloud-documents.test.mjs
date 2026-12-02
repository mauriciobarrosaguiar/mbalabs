import test from 'node:test';
import assert from 'node:assert/strict';
import {agroVooCloudDocuments} from '../src/lib/agrovoo-cloud-documents.ts';
const doc=(id,owner_type,owner_id,status='synced',extra={})=>({id,owner_type,owner_id,status,provider:'google_drive',provider_file_id:'drive-'+id,os_id:'OS-QA',category:'mapa_aplicacao',original_name:id+'.kml',created_at:'2026-12-01T00:00:00Z',...extra});
const rows=[doc('A','empresa','A'),doc('B','empresa','B'),doc('pending','empresa','A','pending'),doc('failed','empresa','A','failed'),doc('user','usuario','A'),doc('different-os','empresa','A','synced',{os_id:'OTHER'}),doc('missing-provider-file','empresa','A','synced',{provider_file_id:null})];
function database(error=null){return {from(table){
 assert.equal(table,'agrodoc_cloud_files');
 const filters=[];
 const q={select(){return q;},eq(key,value){filters.push([key,value]);return q;},async limit(){return {error,data:rows.filter(r=>filters.every(([k,v])=>r[k]===v))};}};
 return q;
}};}
test('Drive operational documents include only synced files from the authorized company and OS',async()=>{
 const a=await agroVooCloudDocuments(database(),{empresaId:'A',userId:'admin-A'},'OS-QA');
 assert.deepEqual(a.map(d=>d.id),['A']);assert.equal(a[0].tipo,'mapa_aplicacao');
 const b=await agroVooCloudDocuments(database(),{empresaId:'B',userId:'admin-B'},'OS-QA');
 assert.deepEqual(b.map(d=>d.id),['B']);
 assert.equal('provider_file_id' in a[0],false);
});
test('Personal scope cannot match a company with the same identifier',async()=>{
 const docs=await agroVooCloudDocuments(database(),{empresaId:null,userId:'A'},'OS-QA');
 assert.deepEqual(docs.map(d=>d.id),['user']);
});
test('Optional absent cloud table preserves legacy reads but database failures fail closed',async()=>{
 assert.deepEqual(await agroVooCloudDocuments(database({code:'42P01'}),{empresaId:'A',userId:'x'},'OS-QA'),[]);
 await assert.rejects(agroVooCloudDocuments(database(new Error('DB unavailable')),{empresaId:'A',userId:'x'},'OS-QA'),/DB unavailable/);
});
