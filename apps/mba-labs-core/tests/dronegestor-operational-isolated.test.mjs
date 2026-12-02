// LABORATORIO OFFLINE: estados historicos simulados, nunca autorizacao de voo.
// Somente rotas reais com sessao e banco descartavel injetados; sem credenciais.
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {mkdtemp,rm,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PDFDocument} from 'pdf-lib';
import {state,open,close,db,createSupabaseAdminClient} from './helpers/dronegestor-operational-db.mjs';
import {validateDronePlan} from '../src/lib/dronegestor-planning.ts';
import {validatePartialExecution} from '../src/lib/dronegestor-partial.ts';

const fixture=new URL('./helpers/dronegestor-operational-db.mjs',import.meta.url).href;
const hook=registerHooks({resolve(s,c,n){
  if(['@/lib/core-data','@mba-labs/shared/supabase/server'].includes(s))return {url:fixture,shortCircuit:true};
  if(s.startsWith('@/lib/'))return {url:new URL('../src/lib/'+s.slice(6)+'.ts',import.meta.url).href,shortCircuit:true};
  if(s==='next/server')return n('next/server.js',c);
  return n(s,c);
}});
const routes={};
for(const name of ['cadastros','preflight','state','execucao-parcial','operacao-os','fechamento','pacote-operacao/pdf'])
  routes[name]=await import('../src/app/api/dronegestor/'+name+'/route.ts');
hook.deregister();
const {NextRequest}=await import('next/server.js');
const OS='QA-SEM-VALIDADE-OS';
const START='2026-11-22T10:00:00Z';
const END='2026-11-22T12:00:00Z';
const COMPANY='qa-company-A';
const PILOT='qa-pilot';
const RT='qa-rt';
const REFERENCE='HOMOLOGACAO-SEM-VALIDADE-OFICIAL';
const reason='Outro', justification='SIMULACAO OFFLINE - NAO HOUVE VOO';
const equipment={nome:'HOMOLOGACAO DRONE',marca:'TESTE',modelo:'FICTICIO',registroAnac:'HOMOLOGACAO',tanqueL:40};
const plan=validateDronePlan({tipoAtividade:'pulverizacao',equipamentoId:'qa-equipment',pontaModelo:'SIMULACAO',volume:10,tanque:40,faixa:5,velocidadeKmh:18,alturaM:3,produtos:[{nome:'HOMOLOGACAO SEM PRODUTO REAL',dose:100,unidade:'mL/ha'}]},equipment);
const events=[];
function session(manager=false,company=COMPANY){
  const id=manager?RT:PILOT;
  state.session={user:{id},profile:{id,tipo:manager?'responsavel_tecnico':'usuario',status:'ativo',nome:manager?'RT QA SEM VALIDADE':'PILOTO QA SEM VALIDADE',empresa_id:company},permissoes:[{appSlug:'dronegestor',perfil:manager?'responsavel_tecnico':'piloto',podeAcessar:true}],appsLiberados:[{slug:'dronegestor',canAccess:true}]};
}
async function call(name,method='GET',body,query='',expected=200){
  const res=await routes[name][method](new NextRequest('https://example.invalid/api/dronegestor/'+name+query,{method,...(body?{body:JSON.stringify(body),headers:{'content-type':'application/json'}}:{})}));
  if(res.headers.get('content-type')?.includes('application/pdf')){
    assert.equal(res.status,expected);
    return res;
  }
  const data=await res.json();
  assert.equal(res.status,expected,JSON.stringify({name,method,data}));
  return data;
}
async function seed(acao,detalhes,usuario_id=RT){
  const r=await createSupabaseAdminClient().from('core_logs').insert({empresa_id:COMPANY,usuario_id,app_slug:'dronegestor',acao,detalhes});
  assert.equal(r.error,null);
}
async function os(){
  const q=await db().query("SELECT detalhes FROM core_logs WHERE acao='ordem_servico' AND detalhes->>'entityId'=$1",[OS]);
  assert.equal(q.rows.length,1);
  return q.rows[0].detalhes;
}
async function finalizedCount(){
  return (await db().query("SELECT count(*)::int n FROM core_logs WHERE acao='operacao_finalizada'")).rows[0].n;
}
function snapshot(n,complete=false,metadata=false){
  return {
    mission:{...structuredClone(plan),ordemServicoId:OS,ordemServicoNumero:OS,area:20,cultura:'SIMULACAO',alvo:'HOMOLOGACAO SEM APLICACAO',
      clienteId:'qa-client',clienteNome:'HOMOLOGACAO CLIENTE SEM VALIDADE',fazendaId:'qa-farm',fazendaNome:'HOMOLOGACAO PROPRIEDADE',talhaoId:'qa-field',talhaoNome:'HOMOLOGACAO TALHAO',
      municipio:'Palmas',uf:'TO',responsavelPropriedade:'HOMOLOGACAO SEM VALIDADE',enderecoPropriedade:'HOMOLOGACAO LOCAL FICTICIO',
      semAreaSensivel:true,climaCampoConfirmado:true,climaCampoMedidoEm:START,direcaoVentoCampo:'N',ventoCampoKmh:5,temperaturaCampo:28,umidadeCampo:65,
      sarpasConfirmado:metadata,sarpasSituacao:metadata?'autorizado':'nao_solicitado',sarpasNumero:metadata?REFERENCE:''},
    weather:{latitude:-10.1,longitude:-48.3,capturedAt:START},
    riskAccepted:true,insightAccepted:true,calibration:{fluxo:true,faixa:true},checklist:{helices:true,bateria:true,documentos:true},
    operationStarted:true,startedAt:START,progressHa:n*4,
    tankRecords:Array.from({length:n},(_,i)=>({id:'qa-load-'+(i+1),areaHa:4,volumeL:40,at:new Date(Date.parse(START)+(i+1)*600000).toISOString()})),
    occurrences:[],concluida:complete,...(complete?{endedAt:END,concluidaNoDispositivoEm:END}:{}),
  };
}
function partialCheckpoint(metadata){
  const s=snapshot(2,false,metadata);
  return {...validatePartialExecution(s,20,reason,justification),volumeAplicadoL:80,continuacao:null,
    requestId:'qa-historical-partial',at:'2026-11-22T10:30:00Z',usuarioId:PILOT,snapshot:s};
}
// Each scenario starts in a NEW database. A denied transition is never advanced
// by changing its persisted status. Historical fixture setup is not a route call.
async function scenario({resumed=false,metadata=false},fn){
  const path=await mkdtemp(join(tmpdir(),'agrovoo-qa-offline-'));
  const realFetch=globalThis.fetch;
  globalThis.fetch=()=>{throw Error('Network forbidden in isolated QA');};
  let opened=false;
  async function reopen(){await close();opened=false;await open(path);opened=true;}
  try{
    await open(path);opened=true;
    await db().exec("CREATE TABLE core_usuarios(id text PRIMARY KEY,empresa_id text,status text);"+
      "CREATE TABLE core_logs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),empresa_id text,usuario_id text,app_slug text,acao text,detalhes jsonb,created_at timestamptz DEFAULT clock_timestamp());"+
      "CREATE TABLE agrodoc_cloud_files(id text PRIMARY KEY,owner_type text,owner_id text,provider text DEFAULT 'google_drive',status text,os_id text,category text,original_name text,provider_file_id text,created_at timestamptz DEFAULT clock_timestamp());");
    await db().query("INSERT INTO core_usuarios VALUES($1,$2,'ativo')",[PILOT,COMPANY]);
    session(true);
    for(const [acao,id,data] of [
      ['cadastro_cliente','qa-client',{nome:'HOMOLOGACAO CLIENTE SEM VALIDADE'}],
      ['cadastro_fazenda','qa-farm',{clienteId:'qa-client',nome:'HOMOLOGACAO PROPRIEDADE',municipio:'Palmas',uf:'TO'}],
      ['cadastro_talhao','qa-field',{fazendaId:'qa-farm',nome:'HOMOLOGACAO TALHAO',areaHa:20}],
      ['cadastro_equipamento','qa-equipment',equipment]
    ])await seed(acao,{entityId:id,ativo:true,data});
    await seed('piloto_operacional_v1',{usuarioId:PILOT,ativo:true,permissoes:{executarOs:true,editarParametros:false,finalizarOperacao:true}});
    // This is an artificial historical initial condition, not approval of start.
    await seed('ordem_servico',{entityId:OS,ativo:true,updatedAt:START,type:'os',data:{
      numero:OS,status:'em_execucao',clienteId:'qa-client',fazendaId:'qa-farm',talhaoId:'qa-field',areaHa:20,
      cultura:'SIMULACAO',alvo:'HOMOLOGACAO SEM APLICACAO',pilotoResponsavelId:PILOT,pilotoResponsavelNome:'PILOTO QA SEM VALIDADE',
      iniciadaEm:START,missaoPlanejada:plan,execucaoParcialAtiva:false,execucoesParciais:resumed?[partialCheckpoint(metadata)]:[]
    }});
    if(metadata){
      // Metadata-only mock of a previously verified historical dossier. No files,
      // real IDs, portal requests, uploads or actual authorization exist.
      await seed('sarpas_operacao_v1',{ordemServicoId:OS,status:'autorizado',numero:REFERENCE});
      for(const [i,category] of ['sisant_certidao','receituario','sarpas_autorizacao','mapa_aplicacao'].entries())
        await db().query("INSERT INTO agrodoc_cloud_files(id,owner_type,owner_id,status,os_id,category,original_name,provider_file_id) VALUES($1,'empresa',$2,'synced',$3,$4,$5,$6)",['qa-doc-'+i,COMPANY,OS,category,'HOMOLOGACAO-SEM-VALIDADE-'+category+'.txt','qa-synthetic-metadata-'+i]);
    }
    session();
    await fn(reopen);
  } finally {
    state.session=null;globalThis.fetch=realFetch;
    if(opened)await close();
    await rm(path,{recursive:true,force:true});
  }
}

test('offline: parcial 8/20, recuperacao, idempotencia e retomada ficticia bloqueada',async()=>{
  await scenario({},async reopen=>{
    const s=snapshot(2);
    const saved=await call('state','PUT',{baseRevision:0,state:s});
    await reopen();
    const loaded=await call('state');
    assert.equal(loaded.revision,saved.revision);
    assert.deepEqual(loaded.state,s);
    const stale=await call('state','PUT',{baseRevision:0,state:{...s,progressHa:12}},'',409);
    assert.equal(stale.conflict,true);
    const body={osId:OS,requestId:'qa-partial-0001',state:s,reason,justification};
    const first=await call('execucao-parcial','POST',body);
    assert.equal(first.execution.areaAplicadaHa,8);
    assert.equal(first.execution.areaRestanteHa,12);
    assert.equal(first.execution.volumeAplicadoL,80);
    await reopen();
    const before=await os();
    assert.equal(before.data.status,'suspensa');
    assert.equal(before.data.execucaoParcialAtiva,true);
    assert.equal(before.data.execucoesParciais.length,1);
    const repeat=await call('execucao-parcial','POST',body);
    assert.equal(repeat.duplicate,true);
    await call('execucao-parcial','POST',{...body,justification:'QA tentativa de alterar checkpoint'},'',409);
    assert.deepEqual(await os(),before);
    await call('state','POST',{operationId:'qa-completion-blocked',state:snapshot(5,true)},'',409);
    const flight=await call('preflight','POST',{osId:OS,snapshot:s});
    assert.equal(flight.ready,false);
    assert.equal(flight.items.find(i=>i.id==='drone').ok,false);
    const denied=await call('cadastros','PATCH',{type:'os',entityId:OS,data:{status:'em_execucao'},preflightSnapshot:s},'',409);
    assert.match(denied.error,/fictícios de homologação/);
    assert.deepEqual(await os(),before);
    assert.equal(await finalizedCount(),0);
    await call('pacote-operacao/pdf','GET',null,'?osId='+OS,409);
    events.push({scenario:'parcial',appliedHa:8,remainingHa:12,loads:2,litres:80,recovered:true,staleWriteRejected:true,duplicateAcknowledged:true,changedDuplicateRejected:true,resumeDenied:409,finalizationDenied:409});
  });
});

test('offline: complemento adulterado e falta de autorizacao documental sao recusados',async()=>{
  await scenario({resumed:true},async reopen=>{
    const before=await os();
    const valid=snapshot(5,true);
    const changed=structuredClone(valid);changed.tankRecords[0].id='qa-replaced-load';
    await call('state','POST',{operationId:'qa-bad-completion',state:changed},'',409);
    const refused=await call('state','POST',{operationId:'qa-no-docs',state:valid},'',400);
    assert.match(refused.error,/SARPAS/);
    await reopen();
    assert.deepEqual(await os(),before);
    assert.equal(await finalizedCount(),0);
    events.push({scenario:'complemento_sem_documentos',alteredLoadDenied:409,missingAuthorizationDenied:400,unchanged:true});
  });
});

test('offline: historico simulado retomado, conclusao cumulativa, conferencia RT e PDF em memoria',async()=>{
  await scenario({resumed:true,metadata:true},async reopen=>{
    const start=snapshot(2,false,true);
    const complete=snapshot(5,true,true);
    const checkpoint=(await os()).data.execucoesParciais[0];
    assert.deepEqual(checkpoint.snapshot.tankRecords,start.tankRecords);
    const saved=await call('state','PUT',{baseRevision:0,state:start});
    await call('state','PUT',{baseRevision:saved.revision,state:complete});
    await reopen();
    const loaded=await call('state');
    assert.deepEqual(loaded.state,complete);
    const body={operationId:'qa-finalization-0001',state:complete};
    const result=await call('state','POST',body);
    assert.equal(result.osCampoConcluido,true);
    assert.equal(result.osEncerrada,false);
    await reopen();
    assert.equal((await os()).data.status,'campo_concluido');
    assert.equal(await finalizedCount(),1);
    assert.equal((await call('state','POST',body)).duplicate,true);
    const modified=structuredClone(complete);modified.occurrences=[{id:'qa-altered'}];
    await call('state','POST',{...body,state:modified},'',409);
    assert.equal(await finalizedCount(),1);
    const record=(await db().query("SELECT detalhes FROM core_logs WHERE acao='operacao_finalizada'")).rows[0].detalhes;
    assert.equal(record.summary.areaConcluidaHa,20);
    assert.equal(record.summary.totalCaldaRealL,200);
    assert.deepEqual(record.state.tankRecords,complete.tankRecords);
    assert.equal(record.state.startedAt,START);
    const operation=await call('operacao-os','GET',null,'?osId='+OS);
    assert.equal(operation.source,'finalized');
    assert.equal(operation.state.progressHa,20);
    await call('fechamento','POST',{osId:OS,action:'finalize'},'',403);
    session(true);
    const status=await call('fechamento','POST',{osId:OS,action:'status'});
    assert.deepEqual(status.missing,[]);
    const closed=await call('fechamento','POST',{osId:OS,action:'finalize'});
    assert.equal(closed.closed,true);
    await reopen();
    assert.equal((await os()).data.status,'concluida');
    assert.equal(await finalizedCount(),1);
    const pdf=await call('pacote-operacao/pdf','GET',null,'?osId='+OS);
    assert.equal(pdf.headers.get('cache-control'),'private, no-store');
    const bytes=await pdf.arrayBuffer();
    const parsed=await PDFDocument.load(bytes);
    assert.ok(parsed.getPageCount()>0);
    // Never persist/export the PDF: it contains artificial historical metadata.
    session(true,'qa-company-B');
    await call('operacao-os','GET',null,'?osId='+OS,404);
    await call('pacote-operacao/pdf','GET',null,'?osId='+OS,404);
    events.push({scenario:'historico_sintetico_retomado',initialState:'seeded independently, not a start authorization',initialHa:8,addedHa:12,totalHa:20,loads:5,litres:200,fieldCompleted:true,duplicateFinalizationRejected:true,rtClosure:true,pdfInMemory:{bytes:bytes.byteLength,pages:parsed.getPageCount()},foreignCompanyDenied:true,officialValidity:false});
  });
});

test.after(async()=>{
  if(process.env.DRONE_QA_OUTPUT){
    await mkdir(process.env.DRONE_QA_OUTPUT,{recursive:true});
    await writeFile(join(process.env.DRONE_QA_OUTPUT,'operacional-isolado.json'),JSON.stringify({environment:'disposable PGlite, offline, real handlers, injected session and SQL transport',officialValidity:false,continuousStartApproved:false,scenarios:events},null,2));
  }
});
