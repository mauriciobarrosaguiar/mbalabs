import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {state,open,close,db,createSupabaseAdminClient} from './helpers/dronegestor-operational-db.mjs';
const fixture=new URL('./helpers/dronegestor-operational-db.mjs',import.meta.url).href;
const hook=registerHooks({resolve(s,c,n){
 if(['@/lib/core-data','@mba-labs/shared/supabase/server'].includes(s))return {url:fixture,shortCircuit:true};
 if(s.startsWith('@/lib/'))return {url:new URL('../src/lib/'+s.slice(6)+'.ts',import.meta.url).href,shortCircuit:true};
 if(s==='next/server')return n('next/server.js',c);return n(s,c);
}});
const routes={};for(const name of ['cadastros','planejamento','preflight','state','execucao-parcial','operacao-os','fechamento','pacote-operacao/pdf'])routes[name]=await import('../src/app/api/dronegestor/'+name+'/route.ts');
hook.deregister();
const {NextRequest}=await import('next/server.js');
const events=[];
const session=(manager=false)=>state.session={user:{id:manager?'rt-A':'pedro'},profile:{id:manager?'rt-A':'pedro',tipo:manager?'responsavel_tecnico':'usuario',status:'ativo',nome:manager?'RT QA':'Pedro QA',empresa_id:'company-A'},permissoes:[{appSlug:'dronegestor',perfil:manager?'responsavel_tecnico':'piloto',podeAcessar:true}],appsLiberados:[{slug:'dronegestor',canAccess:true}]};
async function call(name,method='GET',body,query='',expected=200){
 const response=await routes[name][method](new NextRequest('https://example.invalid/api/dronegestor/'+name+query,{method,...(body?{body:JSON.stringify(body),headers:{'content-type':'application/json'}}:{})}));
 if(response.headers.get('content-type')?.includes('application/pdf')){assert.equal(response.status,expected);return response;}
 const data=await response.json();assert.equal(response.status,expected,JSON.stringify({name,method,data}));return data;
}
async function seed(acao,detalhes){const r=await createSupabaseAdminClient().from('core_logs').insert({empresa_id:'company-A',usuario_id:'rt-A',app_slug:'dronegestor',acao,detalhes});assert.equal(r.error,null);}
async function entity(id){return (await db().query("SELECT detalhes FROM core_logs WHERE detalhes->>'entityId'=$1",[id])).rows[0].detalhes;}

test('rotas reais: persistencia das etapas e inicio bloqueado com identificacao ficticia',async()=>{
 const path=await mkdtemp(join(tmpdir(),'agrovoo-operational-'));
 const network=globalThis.fetch;globalThis.fetch=()=>{throw Error('Network forbidden in disposable test');};
 try{
 await open(path);
 await db().exec(`CREATE TABLE core_usuarios(id text PRIMARY KEY,empresa_id text,status text); INSERT INTO core_usuarios VALUES('pedro','company-A','ativo');
 CREATE TABLE core_logs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),empresa_id text,usuario_id text,app_slug text,acao text,detalhes jsonb,created_at timestamptz DEFAULT clock_timestamp());
 CREATE TABLE agrodoc_cloud_files(id text PRIMARY KEY,owner_type text,owner_id text,provider text DEFAULT 'google_drive',status text,os_id text,category text,original_name text,provider_file_id text,created_at timestamptz DEFAULT clock_timestamp());`);
 session(true);
 for(const [acao,id,data] of [
 ['cadastro_cliente','cliente-1',{nome:'HOMOLOGACAO cliente'}],
 ['cadastro_fazenda','fazenda-1',{clienteId:'cliente-1',nome:'HOMOLOGACAO fazenda',municipio:'Palmas',uf:'TO'}],
 ['cadastro_talhao','talhao-1',{fazendaId:'fazenda-1',nome:'HOMOLOGACAO talhao',areaHa:20}],
 ['cadastro_equipamento','drone-1',{nome:'HOMOLOGACAO DRONE',marca:'TESTE',modelo:'FICTICIO',registroAnac:'HOMOLOGACAO',tanqueL:40}]
 ])await seed(acao,{entityId:id,ativo:true,data});
 await seed('piloto_operacional_v1',{usuarioId:'pedro',ativo:true,permissoes:{executarOs:true,editarParametros:true,finalizarOperacao:true}});
 const created=await call('cadastros','POST',{type:'os',data:{clienteId:'cliente-1',fazendaId:'fazenda-1',talhaoId:'talhao-1',areaHa:20,cultura:'Milho',alvo:'HOMOLOGACAO alvo'}});
 const osId=created.item.entityId;events.push({stage:1,name:'OS',result:'created',status:created.item.data.status});
 await call('cadastros','PATCH',{type:'os',entityId:osId,data:{pilotoResponsavelId:'pedro',pilotoResponsavelNome:'Pedro QA'}});
 const plan={osId,expectedUpdatedAt:(await entity(osId)).updatedAt,tipoAtividade:'pulverizacao',equipamentoId:'drone-1',pontaModelo:'TESTE',volume:10,tanque:40,faixa:5,velocidadeKmh:18,alturaM:3,produtos:[{nome:'HOMOLOGACAO produto',dose:100,unidade:'mL/ha'}]};
 await call('planejamento','PATCH',plan);
 await close();await open(path);
 assert.equal((await call('planejamento','GET',null,'?osId='+osId)).os.planejamento.volume,10);
 events.push({stage:2,name:'Planejamento',result:'saved and reloaded from disk'});
 session();
 let snapshot={mission:{...(await entity(osId)).data.missaoPlanejada,ordemServicoId:osId,ordemServicoNumero:'HOMOLOGACAO-OS',area:20,cultura:'Milho',alvo:'HOMOLOGACAO alvo',clienteNome:'HOMOLOGACAO cliente',fazendaNome:'HOMOLOGACAO fazenda',talhaoNome:'HOMOLOGACAO talhao',municipio:'Palmas',uf:'TO',responsavelPropriedade:'HOMOLOGACAO proprietario',enderecoPropriedade:'HOMOLOGACAO local'},progressHa:0,tankRecords:[]};
 let revision=0;
 async function save(){const result=await call('state','PUT',{baseRevision:revision,state:snapshot});revision=result.revision;}
 await save();await close();await open(path);
 assert.deepEqual((await call('state')).state,snapshot);
 for(const [i,type] of ['sisant_certidao','receituario','sarpas_autorizacao','mapa_aplicacao'].entries())await db().query("INSERT INTO agrodoc_cloud_files(id,owner_type,owner_id,status,os_id,category,original_name,provider_file_id) VALUES($1,'empresa','company-A','synced',$2,$3,$4,$5)",['qa-doc-'+i,osId,type,'HOMOLOGACAO-SEM-VALIDADE-'+type+'.txt','qa-remote-'+i]);
 const beforeAuth=await call('preflight','POST',{osId,snapshot});
 assert.equal(beforeAuth.items.find(i=>i.id==='documents').ok,true);
 assert.equal(beforeAuth.items.find(i=>i.id==='sarpas').ok,false);
 events.push({stage:3,name:'Documentacao',result:'Drive metadata; attachment does not authorize SARPAS',response:beforeAuth});
 // Simulated reference confined to this database; no official files generated or guards replaced.
 await seed('sarpas_operacao_v1',{ordemServicoId:osId,status:'autorizado',numero:'HOMOLOGACAO-SEM-VALIDADE-OFICIAL'});
 snapshot.mission={...snapshot.mission,semAreaSensivel:true,climaCampoConfirmado:true,climaCampoMedidoEm:'2026-11-22T10:00:00Z',direcaoVentoCampo:'N',ventoCampoKmh:5,temperaturaCampo:28,umidadeCampo:65,sarpasConfirmado:true,sarpasSituacao:'autorizado',sarpasNumero:'HOMOLOGACAO-SEM-VALIDADE-OFICIAL'};
 snapshot.weather={latitude:-10.1,longitude:-48.3};snapshot.riskAccepted=true;snapshot.insightAccepted=true;
 await save();events.push({stage:4,name:'Seguranca',result:'simulated measurements saved'});
 snapshot.calibration={fluxo:true,faixa:true};snapshot.checklist={helices:true,bateria:true,documentos:true};
 await save();await close();await open(path);assert.deepEqual((await call('state')).state,snapshot);
 events.push({stage:5,name:'Equipamento e calibracao',result:'saved'});
 events.push({stage:6,name:'Preparo da calda',result:'10 L/ha; capacity 40 L; 20 ha'});
 await call('cadastros','PATCH',{type:'os',entityId:osId,data:{status:'em_preparacao'}});
 const flight=await call('preflight','POST',{osId,snapshot});
 assert.equal(flight.ready,false);assert.equal(flight.items.find(i=>i.id==='drone').ok,false);
 const before=await entity(osId);
 const denied=await call('cadastros','PATCH',{type:'os',entityId:osId,data:{status:'em_execucao'},preflightSnapshot:snapshot},'',409);
 assert.match(denied.error,/fictícios de homologação/);
 assert.deepEqual(await entity(osId),before);
 assert.equal((await db().query("SELECT count(*)::int n FROM core_logs WHERE acao='operacao_finalizada'")).rows[0].n,0);
 events.push({stage:7,name:'Aplicacao',result:'BLOCKED: placeholder identification; start returns 409 and OS unchanged'});
 const premature=await call('fechamento','POST',{osId,action:'status'});
 assert.ok(premature.missing.length>0);
 await call('pacote-operacao/pdf','GET',null,'?osId='+osId,409);
 events.push({stage:8,name:'Pos-operacao',result:'BLOCKED: no synchronized final application; PDF returns 409'});
 if(process.env.DRONE_QA_OUTPUT){await mkdir(process.env.DRONE_QA_OUTPUT,{recursive:true});await writeFile(join(process.env.DRONE_QA_OUTPUT,'operational-results.json'),JSON.stringify({source:'working-tree fix based on ce3a622',environment:'disposable on-disk PGlite; real handlers; injected session/SQL transport; no network',events},null,2));}
 }finally{globalThis.fetch=network;await close();await rm(path,{recursive:true,force:true});}
});
