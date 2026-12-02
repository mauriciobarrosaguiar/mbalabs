import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {state,open,close,db,createSupabaseAdminClient} from './helpers/dronegestor-operational-db.mjs';
const fixture=new URL('./helpers/dronegestor-operational-db.mjs',import.meta.url).href;
const hook=registerHooks({resolve(s,c,n){
 if(['@/lib/core-data','@mba-labs/shared/supabase/server'].includes(s))return {url:fixture,shortCircuit:true};
 if(s.startsWith('@/lib/'))return {url:new URL('../src/lib/'+s.slice(6)+'.ts',import.meta.url).href,shortCircuit:true};
 if(s==='next/server')return n('next/server.js',c);return n(s,c);
}});
const closure=await import('../src/app/api/dronegestor/fechamento/route.ts');
const pdf=await import('../src/app/api/dronegestor/pacote-operacao/pdf/route.ts');
hook.deregister();
const {NextRequest}=await import('next/server.js');
const {PDFDocument,PDFArray,decodePDFRawStream}=await import('pdf-lib');
const osId='qa-field-archive', osNum='QA-SEM-VALIDADE-NAO-ENVIAR';
function session(role='rt',company='company-A'){
 const id=role==='rt'?'rt-A':'pedro';
 state.session={user:{id},profile:{id,tipo:role==='rt'?'responsavel_tecnico':'usuario',status:'ativo',nome:'QA SEM VALIDADE',empresa_id:company},permissoes:[{appSlug:'dronegestor',perfil:role==='rt'?'responsavel_tecnico':'piloto',podeAcessar:true}],appsLiberados:[{slug:'dronegestor',canAccess:true}]};
}
async function seed(acao,detalhes,empresa_id='company-A'){
 const r=await createSupabaseAdminClient().from('core_logs').insert({empresa_id,usuario_id:'pedro',app_slug:'dronegestor',acao,detalhes});assert.equal(r.error,null);
}
const closeReq=action=>new NextRequest('https://example.invalid/api/dronegestor/fechamento',{method:'POST',body:JSON.stringify({osId,action}),headers:{'content-type':'application/json'}});
const pdfReq=()=>new NextRequest('https://example.invalid/api/dronegestor/pacote-operacao/pdf?osId='+osId);
test('arquivo de campo preexistente em SQL descartavel: mapa Drive, PDF e fechamento bloqueado',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'agrovoo-pacote-'));
 const fetch=globalThis.fetch;globalThis.fetch=()=>{throw Error('NETWORK_FORBIDDEN');};
 try{
 await open(dir);
 await db().exec(`CREATE TABLE core_logs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),empresa_id text,usuario_id text,app_slug text,acao text,detalhes jsonb,created_at timestamptz DEFAULT clock_timestamp());
 CREATE TABLE agrodoc_cloud_files(id text PRIMARY KEY,owner_type text,owner_id text,provider text DEFAULT 'google_drive',status text,os_id text,category text,original_name text,provider_file_id text,created_at timestamptz DEFAULT clock_timestamp());`);
 session();
 // Independent archived-field fixture only. No flight started and no regulatory authorization fabricated.
 await seed('ordem_servico',{entityId:osId,ativo:true,data:{numero:osNum,status:'campo_concluido',pilotoResponsavelId:'pedro',pilotoResponsavelNome:'QA SEM VALIDADE'}});
 let res=await pdf.GET(pdfReq());assert.equal(res.status,409);
 const snapshot={mission:{ordemServicoId:osId,ordemServicoNumero:osNum,clienteNome:'QA CLIENTE',fazendaNome:'QA FAZENDA',talhaoNome:'QA TALHAO',municipio:'Palmas',uf:'TO',responsavelPropriedade:'QA FICTICIO',enderecoPropriedade:'QA SEM LOCAL REAL',cultura:'Milho',alvo:'SIMULACAO',area:20,drone:'QA SEM VALIDADE',registroAnac:'HOMOLOGACAO-SEM-VALIDADE',pontaModelo:'QA',tipoAtividade:'pulverizacao',volume:10,produtos:[{nome:'QA PRODUTO',dose:100,unidade:'mL/ha'}],sarpasSituacao:'pendente'},progressHa:20,tankRecords:Array.from({length:5},()=>({volumeL:40})),calibration:{fluxo:true},checklist:{helices:true},riskAccepted:true,weather:{latitude:-10.1,longitude:-48.3}};
 await seed('operacao_finalizada',{summary:{ordemServicoId:osId,areaConcluidaHa:20,totalCaldaRealL:200},state:snapshot,finalizedAt:'2026-12-02T12:00:00Z'});
 await seed('documento_operacao_v1',{ordemServicoId:osId,tipo:'outro',nome:'QA_LEGADO_SEM_VALIDADE.pdf'});
 for(const [id,owner,status,category,name,remote] of [['map','company-A','synced','mapa_aplicacao','QA_MAPA_DRIVE_SEM_VALIDADE.kmz','remote'],['pending','company-A','pending','outro','QA_PENDING_NAO_INCLUIR.pdf','remote2'],['foreign','company-B','synced','outro','QA_OUTRA_EMPRESA_NAO_INCLUIR.pdf','remote3'],['empty','company-A','synced','outro','QA_SEM_OBJETO_NAO_INCLUIR.pdf',null]])await db().query("INSERT INTO agrodoc_cloud_files(id,owner_type,owner_id,status,os_id,category,original_name,provider_file_id) VALUES($1,'empresa',$2,$3,$4,$5,$6,$7)",[id,owner,status,osId,category,name,remote]);
 res=await closure.POST(closeReq('status'));assert.equal(res.status,200);const status=await res.json();
 assert.ok(!status.missing.some(x=>x.includes('Mapa/evid')));
 assert.ok(status.missing.some(x=>x.includes('SARPAS')));
 session('piloto');res=await closure.POST(closeReq('finalize'));assert.equal(res.status,403);
 session('rt','company-B');res=await pdf.GET(pdfReq());assert.equal(res.status,404);
 session();res=await closure.POST(closeReq('finalize'));assert.equal(res.status,409);
 const denied=await res.json();assert.ok(denied.missing.some(x=>x.includes('SARPAS')));
 const row=(await db().query("SELECT detalhes FROM core_logs WHERE acao='ordem_servico'")).rows[0];assert.equal(row.detalhes.data.status,'campo_concluido');
 await close();await open(dir);
 res=await pdf.GET(pdfReq());assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'private, no-store');
 const bytes=new Uint8Array(await res.arrayBuffer());const doc=await PDFDocument.load(bytes);assert.ok(doc.getPageCount()>0);
 const chunks=[];
 for(const page of doc.getPages()){
  const contents=page.node.Contents();
  const refs=contents instanceof PDFArray?contents.asArray():[contents];
  for(const ref of refs){
   const stream=doc.context.lookup(ref);
   const raw=Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1');
   for(const m of raw.matchAll(/<([a-f0-9]+)>\s*Tj/gi))chunks.push(Buffer.from(m[1],'hex').toString('latin1'));
  }
 }
 const extracted=chunks.join(' ');
 assert.match(extracted,/Mapa \/ evidência:\s*Vinculado/);
 assert.match(extracted,/Documentos vinculados:\s*2/);
 assert.match(extracted,/QA_MAPA_DRIVE_SEM_VALIDADE.kmz/);
 assert.match(extracted,/QA_LEGADO_SEM_VALIDADE.pdf/);
 assert.doesNotMatch(extracted,/QA_PENDING_NAO_INCLUIR|QA_OUTRA_EMPRESA_NAO_INCLUIR|QA_SEM_OBJETO_NAO_INCLUIR|DroneGestor/);
 assert.match(extracted,/AgroVoo/);
 assert.match(res.headers.get('content-disposition'),/AgroVoo-Pacote-/);
 if(process.env.AGROVOO_QA_PDF_PATH)await writeFile(process.env.AGROVOO_QA_PDF_PATH,bytes);
 console.log(JSON.stringify({closure_blocked:true,pilot_denied:true,cross_tenant_denied:true,pdf_before_sync:409,map_drive_recognized_by_closure:true,missing:denied.missing,pages:doc.getPageCount(),bytes:bytes.length,filename:res.headers.get('content-disposition')}));
 }finally{globalThis.fetch=fetch;await close();await rm(dir,{recursive:true,force:true});}
});
