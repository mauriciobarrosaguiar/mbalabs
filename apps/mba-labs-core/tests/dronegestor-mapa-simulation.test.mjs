import test,{beforeEach} from 'node:test';
import {projectDroneReportEvents} from '../src/lib/dronegestor-daily-report.ts';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import ExcelJS from 'exceljs';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
import {qa} from './helpers/dronegestor-mapa-simulation-fixture.mjs';
const fixture=new URL('./helpers/dronegestor-mapa-simulation-fixture.mjs',import.meta.url).href;
const hooks=registerHooks({resolve(s,c,n){if(['@/lib/core-data','@mba-labs/shared/supabase/server'].includes(s))return{url:fixture,shortCircuit:true};if(s==='@/lib/dronegestor-role')return{url:new URL('../src/lib/dronegestor-role.ts',import.meta.url).href,shortCircuit:true};if(s==='@/lib/dronegestor-report-date')return{url:new URL('../src/lib/dronegestor-report-date.ts',import.meta.url).href,shortCircuit:true};if(s==='@/lib/dronegestor-mapa-archive')return{url:new URL('../src/lib/dronegestor-mapa-archive.ts',import.meta.url).href,shortCircuit:true};if(s==='next/server')return n('next/server.js',c);return n(s,c);}});
const{GET}=await import('../src/app/api/dronegestor/relatorio-mensal/xlsx/route.ts');hooks.deregister();
const req=(month='2026-11')=>({nextUrl:new URL('https://example.invalid/api/dronegestor/relatorio-mensal/xlsx?month='+month)});
const months=['JAN','FEV','MAR','ABR','MAI','JUN','JUL','AGO','SET','OUT','NOV','DEZ'];
const headers=['UF','MUNICÍPIO','TIPO AERONAVE','PREFIXO AERONAVE','HORAS APLICAÇÃO','CULTURA','TIPO DE SERVIÇO','CLASSE AGROTÓXICOS','CLASSE BIOINSUMO','ÁREA (ha)','AGROTÓXICO','BIOINSUMO','FERTILIZANTES/ADJUVANTES/OUTROS','SEMEADURA','COMBATE A INCÊNDIO (HORAS)','VOLUME (l/ha)','DOSAGEM','Unidade'];
const action=(acao,detalhes,id=acao)=>({id,acao,detalhes,empresa_id:'QA',usuario_id:'QA-RT',app_slug:'dronegestor',created_at:'2026-11-22T12:00:00Z'});
async function workbookFixture(){const b=new ExcelJS.Workbook();b.creator='HOMOLOGAÇÃO - MODELO SINTÉTICO';for(const m of months){const w=b.addWorksheet(m);w.getRow(5).values=headers;w.headerFooter.oddHeader='&CSIMULAÇÃO - SEM VALIDADE OFICIAL - NÃO ENVIAR';w.getCell('T1').value='HOMOLOGAÇÃO - MODELO SINTÉTICO, NÃO É O ARQUIVO OFICIAL';}b.addWorksheet('TOTAL').getCell('A1').value={formula:'SUM(NOV!J6:J1000)',result:0};for(const name of ['UF_MUN','Outras Listas','Plan2'])b.addWorksheet(name);return Buffer.from(await b.xlsx.writeBuffer());}
beforeEach(async()=>{qa.cloudFiles=[];qa.template=await workbookFixture();qa.session={user:{id:'QA-AUTH'},profile:{id:'QA-RT',tipo:'usuario',nome:'RT HOMOLOGAÇÃO',empresa_id:'QA'},appsLiberados:[{slug:'dronegestor',canAccess:true}],permissoes:[{appSlug:'dronegestor',perfil:'responsavel_tecnico'}]};qa.rows=[action('modelo_relatorio_mapa_2026_v1',{storagePath:'TEST-ONLY.xlsx',fileName:'SIMULACAO-NAO-OFICIAL.xlsx'}),action('perfil_operacional_v1',{profile:{operadorNome:'HOMOLOGAÇÃO - OPERADOR FICTÍCIO',registroMapa:'TESTE-SEM-REGISTRO',email:'qa@example.invalid'}}),action('operacao_finalizada',{summary:{ordemServicoId:'OS-QA',ordemServicoNumero:'HOMOLOGACAO-OS',finalizadaEm:'2026-11-22T11:30:00Z',areaConcluidaHa:1.5,areaHa:1.5,municipio:'Palmas',uf:'TO',registroAnac:'TESTE-SEM-ANAC',cultura:'Milho',volumeLHa:10,produtos:[{nome:'HOMOLOGAÇÃO - PRODUTO FICTÍCIO',dose:100,unidade:'mL/ha'}]}},'EVENT-QA'),action('operacao_revisao_mapa_2026_v1',{operationEventId:'EVENT-QA',status:'aprovado',category:'outros',tipoServico:'OUTROS',horasAplicacao:'00:24'})];});
async function readError(r){return r.status===200?'':JSON.stringify(await r.clone().json());}
test('gerador real preenche cenário isolado e preserva abas e fórmula',async()=>{const r=await GET(req());assert.equal(r.status,200,await readError(r));const bytes=Buffer.from(await r.arrayBuffer());const b=new ExcelJS.Workbook();await b.xlsx.load(bytes);assert.equal(b.getWorksheet('JAN').getCell('C1').value,'HOMOLOGAÇÃO - OPERADOR FICTÍCIO');const w=b.getWorksheet('NOV');assert.equal(w.getCell('J6').value,1.5);assert.equal(w.getCell('E6').value,24);assert.equal(w.getCell('P6').value,10);assert.equal(w.getCell('Q6').value,100);assert.equal(w.getCell('M6').value,'HOMOLOGAÇÃO - PRODUTO FICTÍCIO');assert.equal(w.getCell('J7').value,null);assert.equal(b.getWorksheet('TOTAL').getCell('A1').formula,'SUM(NOV!J6:J1000)');assert.match(w.headerFooter.oddHeader,/SIMULAÇÃO/);assert.match(w.getCell('T1').value,/NÃO É O ARQUIVO OFICIAL/);if(process.env.DRONE_QA_OUTPUT){await mkdir(process.env.DRONE_QA_OUTPUT,{recursive:true});await writeFile(process.env.DRONE_QA_OUTPUT+'/HOMOLOGACAO_MAPA_GERADOR_REAL_MODELO_SINTETICO.xlsx',bytes);}});
test('não exporta sem modelo',async()=>{qa.rows=qa.rows.filter(r=>r.acao!=='modelo_relatorio_mapa_2026_v1');assert.equal((await GET(req())).status,422);});
test('não exporta sem conferência aprovada',async()=>{qa.rows=qa.rows.filter(r=>r.acao!=='operacao_revisao_mapa_2026_v1');const r=await GET(req());assert.equal(r.status,422);assert.match((await r.json()).error,/aprovação/);});
test('não exporta sem perfil operacional',async()=>{qa.rows=qa.rows.filter(r=>r.acao!=='perfil_operacional_v1');assert.equal((await GET(req())).status,422);});
test('não mistura outra empresa ou competência',async()=>{const row=structuredClone(qa.rows.find(r=>r.id==='EVENT-QA'));row.empresa_id='OTHER';row.id='OTHER-EVENT';qa.rows.push(row);const old=structuredClone(row);old.empresa_id='QA';old.id='OLD-EVENT';old.detalhes.summary.finalizadaEm='2026-10-20T12:00:00Z';qa.rows.push(old);const r=await GET(req());assert.equal(r.status,200);const b=new ExcelJS.Workbook();await b.xlsx.load(Buffer.from(await r.arrayBuffer()));assert.equal(b.getWorksheet('NOV').getCell('J7').value,null);});
test('piloto não exporta e anônimo recebe401',async()=>{qa.session.permissoes=[{appSlug:'dronegestor',perfil:'piloto'}];assert.equal((await GET(req())).status,403);qa.session=null;assert.equal((await GET(req())).status,401);});
test('rejeita ano incompatível e duração ausente',async()=>{assert.equal((await GET(req('2027-01'))).status,422);qa.rows.find(r=>r.acao==='operacao_revisao_mapa_2026_v1').detalhes.horasAplicacao='';assert.equal((await GET(req())).status,422);});
test('pacote PDF real exporta aplicação fictícia sem criar evento no banco',async()=>{
 const h=registerHooks({load(url,c,n){if(url.endsWith('/pacote-operacao/pdf/route.ts'))return{format:'module',source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ES2022,target:ts.ScriptTarget.ES2022}}).outputText,shortCircuit:true};return n(url,c);},resolve(s,c,n){if(['@/lib/core-data','@mba-labs/shared/supabase/server','@/lib/dronegestor-os-access'].includes(s))return{url:fixture,shortCircuit:true};if(s==='@/lib/dronegestor-role')return{url:new URL('../src/lib/dronegestor-role.ts',import.meta.url).href,shortCircuit:true};if(s==='@/lib/dronegestor-report-date')return{url:new URL('../src/lib/dronegestor-report-date.ts',import.meta.url).href,shortCircuit:true};if(s==='@/lib/dronegestor-mapa-archive')return{url:new URL('../src/lib/dronegestor-mapa-archive.ts',import.meta.url).href,shortCircuit:true};if(s==='next/server')return n('next/server.js',c);return n(s,c);}});
 let pdfGet;try{pdfGet=(await import('../src/app/api/dronegestor/pacote-operacao/pdf/route.ts')).GET;}finally{h.deregister();}
 const event=qa.rows.find(r=>r.id==='EVENT-QA');const m={...event.detalhes.summary,area:1.5,ordemServicoId:'OS-QA',ordemServicoNumero:'HOMOLOGACAO-OS-QA',fazendaNome:'HOMOLOGAÇÃO - FAZENDA',talhaoNome:'HOMOLOGAÇÃO - TALHÃO',drone:'HOMOLOGAÇÃO - DRONE',tipoAtividade:'pulverizacao',volume:10,tanque:20,faixa:5,velocidadeKmh:18,alturaM:3,alvo:'HOMOLOGAÇÃO - ALVO',clienteNome:'HOMOLOGAÇÃO - CLIENTE',responsavelPropriedade:'HOMOLOGAÇÃO - PROPRIETÁRIO',enderecoPropriedade:'HOMOLOGAÇÃO - LOCAL SEM ENDEREÇO REAL',pontaModelo:'HOMOLOGAÇÃO - ATOMIZADOR',ventoCampoKmh:6,direcaoVentoCampo:'Leste (SIMULAÇÃO)',temperaturaCampo:27,umidadeCampo:68,climaCampoMedidoEm:'2026-11-22T10:55:00Z',sarpasSituacao:'nao_solicitado'};
 event.detalhes.state={mission:m,startedAt:'2026-11-22T11:00:00Z',progressHa:1.5,tankRecords:[{volumeL:7.5,areaHa:0.75},{volumeL:7.5,areaHa:0.75}],occurrences:[{tipo:'HOMOLOGAÇÃO',observacao:'Parada fictícia de6min'}],weather:{},calibration:{},checklist:{}};event.detalhes.summary.totalCaldaRealL=15;event.detalhes.summary.piloto='HOMOLOGAÇÃO - PEDRO';
 for(const tipo of ['sisant_certidao','sarpas_autorizacao','avaliacao_risco','receituario','mapa_aplicacao','exame_piloto_anac','seguro','registro_mapa','relatorio_mapa'])qa.rows.push(action('documento_operacao_v1',{ordemServicoId:'OS-QA',tipo,nome:'HOMOLOGAÇÃO-'+tipo+'-'+('X'.repeat(150))+'.pdf'},'DOC-'+tipo));
 qa.cloudFiles=[
  {id:'cloud-good',owner_type:'empresa',owner_id:'QA',os_id:'OS-QA',status:'synced',category:'outros',original_name:'DRIVE-QA-SYNCED.png'},
  {id:'cloud-other',owner_type:'empresa',owner_id:'OTHER',os_id:'OS-QA',status:'synced',category:'outros',original_name:'DRIVE-OTHER-TENANT.png'},
  {id:'cloud-other-os',owner_type:'empresa',owner_id:'QA',os_id:'OTHER-OS',status:'synced',category:'outros',original_name:'DRIVE-OTHER-OS.png'},
  {id:'cloud-pending',owner_type:'empresa',owner_id:'QA',os_id:'OS-QA',status:'pending',category:'outros',original_name:'DRIVE-PENDING.png'}
 ];
 const before=structuredClone(qa.rows);const r=await pdfGet({nextUrl:new URL('https://example.invalid/api/dronegestor/pacote-operacao/pdf?osId=OS-QA')});assert.equal(r.status,200,await readError(r));assert.match(r.headers.get('Content-Type'),/pdf/);assert.match(r.headers.get('Content-Disposition'),/Agrovoo-Pacote-/);
 const {PDFDocument,StandardFonts,rgb,PDFArray,decodePDFRawStream}=await import('pdf-lib');const doc=await PDFDocument.load(await r.arrayBuffer());assert.ok(doc.getPageCount()>0);
 const streams=doc.getPages().flatMap(page=>{const contents=page.node.Contents();return (contents instanceof PDFArray?contents.asArray():[contents]).map(ref=>Buffer.from(decodePDFRawStream(doc.context.lookup(ref)).decode()).toString('ascii'));}).join('');
 const encoded=name=>Buffer.from(name,'latin1').toString('hex').toUpperCase();
 assert.ok(streams.includes(encoded('DRIVE-QA-SYNCED.png')));
 for(const name of ['DRIVE-OTHER-TENANT.png','DRIVE-OTHER-OS.png','DRIVE-PENDING.png'])assert.ok(!streams.includes(encoded(name)));const font=await doc.embedFont(StandardFonts.HelveticaBold);for(const page of doc.getPages()){page.drawText('SIMULACAO - SEM VALIDADE OFICIAL - NAO ENVIAR',{x:30,y:page.getHeight()-20,size:10,font,color:rgb(.7,.1,.1)});}assert.deepEqual(qa.rows,before);
 if(process.env.DRONE_QA_OUTPUT)await writeFile(process.env.DRONE_QA_OUTPUT+'/HOMOLOGACAO_PACOTE_GERADOR_REAL.pdf',await doc.save());
 // A daily OS without attachments must not create a nearly empty page for the footer.
 qa.rows=qa.rows.filter(row=>row.acao!=='documento_operacao_v1');qa.cloudFiles=[];
 Object.assign(m,{climaCampoMedidoEm:'',ventoCampoKmh:0,temperaturaCampo:0,umidadeCampo:0,direcaoVentoCampo:''});
 event.detalhes.state.tankRecords=[{id:'test-daily-pdf',at:'2026-11-22T11:30:00Z',volumeL:15,areaHa:1.5,daily:{date:'2026-11-22',startedAt:'2026-11-22T11:00:00Z',endedAt:'2026-11-22T11:30:00Z',effectiveMinutes:24,products:m.produtos}}];
 event.detalhes.state.occurrences=[{tipo:'HOMOLOGACAO',observacao:'REGISTRO FICTICIO - SEM APLICACAO REAL - NAO ENVIAR AO MAPA'}];
 const daily=await pdfGet({nextUrl:new URL('https://example.invalid/api/dronegestor/pacote-operacao/pdf?osId=OS-QA')});assert.equal(daily.status,200,await readError(daily));
 const dailyBytes=await daily.arrayBuffer(),dailyDoc=await PDFDocument.load(dailyBytes);
 assert.equal(dailyDoc.getPageCount(),1,'single daily record should fit on one page');
 assert.equal(dailyDoc.getCreator(),'Agrovoo');
 if(process.env.DRONE_QA_OUTPUT)await writeFile(process.env.DRONE_QA_OUTPUT+'/HOMOLOGACAO_PACOTE_DIARIO.pdf',new Uint8Array(dailyBytes));
});

test('XLSX real inclui dia parcial na competência correta e não repete ao finalizar a OS',async()=>{
 const mission={ordemServicoId:'OS-DIA',ordemServicoNumero:'OS-DIA',municipio:'Palmas',uf:'TO',cultura:'Milho',drone:'QA',registroAnac:'QA'};
 const make=(id,date,area,volume)=>({id,at:date+'T20:00:00Z',areaHa:area,volumeL:volume,daily:{date,startedAt:date+'T09:00:00-03:00',endedAt:date+'T10:00:00-03:00',effectiveMinutes:45,products:[{nome:'Produto fictício diário',dose:1,unidade:'L/ha'}]}});
 const a=make('daily-test-1','2026-11-30',35,350),b=make('daily-test-2','2026-12-01',25,300);
 const os=action('ordem_servico',{entityId:'OS-DIA',data:{execucoesParciais:[{snapshot:{mission,tankRecords:[a]},pilotoNome:'QA',at:'2026-12-01T10:00:00Z'}]}},'OS-ROW');
 qa.rows.push(os);
 const day1=projectDroneReportEvents([],[os])[0];
 qa.rows.push(action('operacao_revisao_mapa_2026_v1',{operationEventId:day1.id,status:'aprovado',category:'outros',tipoServico:'OUTROS',horasAplicacao:'00:45'},'review-day1'));
 const partial=await GET(req('2026-11'));assert.equal(partial.status,200,await readError(partial));
 const final=action('operacao_finalizada',{summary:{ordemServicoId:'OS-DIA',piloto:'QA',areaConcluidaHa:60,finalizadaEm:'2026-12-01T20:00:00Z'},state:{mission,tankRecords:[a,b]}},'final-daily');
 qa.rows.push(final);
 const day2=projectDroneReportEvents([final],[os]).find(e=>e.id!==day1.id);
 qa.rows.push(action('operacao_revisao_mapa_2026_v1',{operationEventId:day2.id,status:'aprovado',category:'outros',tipoServico:'OUTROS',horasAplicacao:'00:45'},'review-day2'));
 const nov=await GET(req('2026-11')),dec=await GET(req('2026-12'));assert.equal(nov.status,200,await readError(nov));assert.equal(dec.status,200,await readError(dec));
 const n=new ExcelJS.Workbook(),d=new ExcelJS.Workbook();await n.xlsx.load(Buffer.from(await nov.arrayBuffer()));await d.xlsx.load(Buffer.from(await dec.arrayBuffer()));
 const novAreas=[n.getWorksheet('NOV').getCell('J6').value,n.getWorksheet('NOV').getCell('J7').value].sort((x,y)=>x-y);assert.deepEqual(novAreas,[1.5,35]);assert.equal(n.getWorksheet('NOV').getCell('J8').value,null);
 assert.equal(d.getWorksheet('DEZ').getCell('J6').value,25);assert.equal(d.getWorksheet('DEZ').getCell('P6').value,12);assert.equal(d.getWorksheet('DEZ').getCell('J7').value,null);
});
