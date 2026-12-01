// Real Chromium rendering of real components, with read-only HTTP fixtures.
// Single execution, two reused browser contexts, six widths; never accesses Supabase.
import {createRequire} from 'node:module';
import {readFile,writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
const require=createRequire(import.meta.url);
const {chromium,expect}=require('@playwright/test');
const postcss=require('postcss'),tailwind=require('@tailwindcss/postcss');
const esbuild=await import(process.env.AGROVOO_ESBUILD_MODULE||'esbuild');
const root=resolve(new URL('../../../',import.meta.url).pathname);
const output=resolve(process.env.DRONE_QA_OUTPUT||join(root,'test-results/responsive'));
const temp=await mkdtemp(join(tmpdir(),'agrovoo-responsive-'));
const widths=[360,390,768,1024,1366,1920];
const result={baseCommit:'347d5ee',environment:'local Chromium; real components/CSS; navigation and API fixtures; no real authentication',widths,contexts:2,checks:[],errors:[],writes:[],limitations:['No authenticated Preview session supplied','Offline hard reload/PWA caching not represented by component fixture','401 is simulated HTTP expiry, not real token expiration','No real operation, OAuth, finance or security suite executed']};
let browser,server;
const clientName='HOMOLOGACAO - Cliente com nome longo para responsividade e leitura';
const clients=Array.from({length:18},(_,i)=>({id:'qa-client-'+i,entityId:'qa-client-'+i,data:{nome:clientName+' '+i,cpfCnpj:'SEM DOCUMENTO OFICIAL',telefone:'(00) 00000-0000',email:'homologacao-responsividade@example.invalid'}}));
const orders=[{id:'qa-os',entityId:'qa-os',data:{numero:'HOMOLOGACAO-OS-SEM-OPERACAO',clienteNome:clientName,fazendaNome:'HOMOLOGACAO propriedade extensa',talhaoNome:'HOMOLOGACAO talhao',cultura:'Milho',status:'aberta',areaHa:20,pilotoResponsavelId:'pedro',missaoPlanejada:{drone:'HOMOLOGACAO drone',registroAnac:'HOMOLOGACAO',produtos:[{nome:'HOMOLOGACAO produto extenso',dose:100,unidade:'mL/ha'}]}}}];
async function geometry(page,label){
 const data=await page.evaluate(()=>({viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,body:document.body.scrollWidth,scrollHeight:document.documentElement.scrollHeight, pilotLabelRight:document.querySelector('header a small')?.getBoundingClientRect().right??null, onlineLabelLeft:document.querySelector('header [role=status]')?.getBoundingClientRect().left??null}));
 result.checks.push({role:page.qaRole,width:page.viewportSize().width,scene:label,...data});
 expect(data.scrollWidth,label+' root overflow').toBeLessThanOrEqual(data.viewport+2);
 expect(data.body,label+' body overflow').toBeLessThanOrEqual(data.viewport+2);
 if(data.pilotLabelRight!==null&&data.onlineLabelLeft!==null)expect(data.pilotLabelRight,label+' pilot header labels overlap').toBeLessThanOrEqual(data.onlineLabelLeft-2);
}
async function reachable(locator,width){await expect(locator).toBeVisible();await locator.scrollIntoViewIfNeeded();const b=await locator.boundingBox();expect(b.x).toBeGreaterThanOrEqual(-2);expect(b.x+b.width).toBeLessThanOrEqual(width+2);}
try{
 await mkdir(output,{recursive:true});
 const stub=join(root,'tests/visual/responsive/next-fixture.tsx');
 await esbuild.build({entryPoints:[join(root,'tests/visual/responsive/entry.tsx')],outfile:join(temp,'app.js'),bundle:true,format:'iife',jsx:'automatic',alias:{'@':join(root,'src'),'next/link':stub,'next/navigation':stub},define:{'process.env.NODE_ENV':'"production"'}});
 const css=await readFile(join(root,'src/app/globals.css'),'utf8');
 const built=await postcss([tailwind({base:root})]).process(css,{from:join(root,'src/app/globals.css')});
 await writeFile(join(temp,'style.css'),built.css+'\n'+await readFile(join(root,'src/app/apps/dronegestor/agrodoc.css'),'utf8'));
 server=createServer(async(req,res)=>{try{const file=req.url==='/app.js'?'app.js':req.url==='/style.css'?'style.css':null;res.setHeader('Content-Type',file?.endsWith('.js')?'text/javascript':file?.endsWith('.css')?'text/css':'text/html');res.end(file?await readFile(join(temp,file)):'<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"><body><div id="root"></div><script src="/app.js"></script></body></html>');}catch{res.statusCode=500;res.end('fixture error');}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const portable=process.env.AGROVOO_CHROMIUM_MODULE?(await import(process.env.AGROVOO_CHROMIUM_MODULE)).default:null;
 browser=await chromium.launch({executablePath:portable?await portable.executablePath():process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||chromium.executablePath(),headless:true,args:portable?portable.args.filter(a=>a!=='--single-process'):['--no-sandbox']});
 result.chromium=browser.version();
 for(const role of ['admin','pilot']){
  const context=await browser.newContext();let expired=false;
  await context.route('**/api/**',async route=>{
   const request=route.request();if(request.method()!=='GET'){result.writes.push({role,method:request.method(),path:new URL(request.url()).pathname});return route.abort('blockedbyclient');}
   const url=new URL(request.url());const body=expired?{error:'Sessão expirada. Entre novamente.'}:url.pathname.endsWith('/state')?{ok:true,items:[],hasMore:false}:{ok:true,canManage:role==='admin',items:url.searchParams.get('type')==='os'?orders:clients};
   await route.fulfill({status:expired?401:200,contentType:'application/json',body:JSON.stringify(body)});
  });
  const page=await context.newPage();page.setDefaultTimeout(6000);page.qaRole=role;
  page.on('pageerror',e=>result.errors.push({role,error:e.message}));
  for(const width of widths){
   try{
    await page.setViewportSize({width,height:width<768?844:900});
    await page.goto(base+'/?role='+role);await expect(page.getByRole('heading',{name:role==='admin'?'Clientes':'AgroVoo Piloto',exact:true})).toHaveCount(1);
    await expect(role==='admin'?page.getByRole('button',{name:'Novo cliente',exact:true}):page.locator('#pilot-reference-order option')).toHaveCount(role==='admin'?1:2);
    await geometry(page,'base');
    const opener=page.getByRole('button',{name:role==='admin'?'Abrir menu AgroVoo':'Abrir menu do piloto',exact:true});
    if(width<1024){await opener.click();await expect(opener).toHaveAttribute('aria-expanded','true');await geometry(page,'menu');
     const navScroll=await page.locator('aside nav').first().evaluate(e=>{e.scrollTop=e.scrollHeight;return {scrollTop:e.scrollTop,height:e.clientHeight,content:e.scrollHeight};});
     if(navScroll.content>navScroll.height+2)expect(navScroll.scrollTop).toBeGreaterThan(0);
     result.checks.push({role,width,scene:'menu-scroll',...navScroll});await page.keyboard.press('Escape');await expect(opener).toHaveAttribute('aria-expanded','false');}
    if(role==='admin'){
     await page.getByRole('button',{name:'Novo cliente',exact:true}).click();
     const name=page.getByLabel(/Nome \/ razão social/);await name.fill('RASCUNHO LOCAL SEM ENVIO');
     await reachable(page.locator('form').filter({has:name}).getByRole('button',{name:/Salvar/}),width);await geometry(page,'form');
     await reachable(page.getByRole('button',{name:'Fechar formulário'}),width);
     await page.getByRole('button',{name:'Fechar formulário'}).click();
     const inactive=page.getByRole('button',{name:'Inativar',exact:true}).filter({visible:true}).first();await inactive.click();
     const modal=page.getByRole('dialog');await expect(modal).toBeVisible();await geometry(page,'modal');await reachable(modal.getByRole('button',{name:'Cancelar',exact:true}),width);
     await page.screenshot({path:join(output,role+'-'+width+'-modal.png')});await page.keyboard.press('Escape');await expect(modal).not.toBeVisible();
     const table=page.getByRole('region',{name:'Tabela de Clientes'});
     if(width>=768){await expect(table).toBeVisible();await table.evaluate(e=>e.scrollLeft=e.scrollWidth);await geometry(page,'table-scroll');}
     await reachable(page.getByRole('button',{name:'Próxima página'}),width);
     await context.setOffline(true);await geometry(page,'offline-retained-view');await context.setOffline(false);
    }else{
     await page.locator('#pilot-reference-order').selectOption('qa-os');
     await page.getByRole('button',{name:'Aplicações',exact:true}).click();await geometry(page,'tabs');
     await page.getByRole('button',{name:'Histórico',exact:true}).click();await geometry(page,'history');
     await page.evaluate(()=>localStorage.setItem('dronegestor:mission:v2',JSON.stringify({qa:'retomada-sem-operacao'})));
     await context.setOffline(true);await expect(page.getByRole('button',{name:'Atualizar ordens e aplicações'})).toBeDisabled();
     await geometry(page,'offline');await context.setOffline(false);await expect(page.getByRole('button',{name:'Atualizar ordens e aplicações'})).toBeEnabled();
    }
    await page.reload();
    if(role==='pilot'){await expect(page.locator('#pilot-reference-order option')).toHaveCount(2);expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('dronegestor:mission:v2')).qa)).toBe('retomada-sem-operacao');}
    else await expect(page.getByRole('button',{name:'Novo cliente',exact:true})).toBeEnabled();
    await geometry(page,'reload');await page.screenshot({path:join(output,role+'-'+width+'.png'),fullPage:false});
   }catch(error){await page.screenshot({path:join(output,role+'-'+width+'-failure.png')}).catch(()=>{});result.errors.push({role,width,error:error.message});}
  }
  expired=true;await page.reload();await expect(page.getByText(/Sessão expirada/).first()).toBeVisible();
  if(role==='admin')await expect(page.getByRole('button',{name:'Novo cliente',exact:true})).toBeDisabled();
  else await expect(page.locator('#pilot-reference-order option')).toHaveCount(1);
  result.checks.push({role,scene:'simulated-401',result:'expired data unavailable'});
  expired=false;await page.reload();
  if(role==='admin')await expect(page.getByRole('button',{name:'Novo cliente',exact:true})).toBeEnabled();
  else await expect(page.locator('#pilot-reference-order option')).toHaveCount(2);
  result.checks.push({role,scene:'recovery',result:'data returned after reconnect/reload'});
  await context.close();
 }
 expect(result.writes).toHaveLength(0);
} catch(error){result.errors.push({fatal:error.message});}
finally{
 if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await rm(temp,{recursive:true,force:true});
 await writeFile(join(output,'results.json'),JSON.stringify(result,null,2));
 console.log(JSON.stringify({widths,checks:result.checks.length,errors:result.errors,writes:result.writes.length}));
 if(result.errors.length)process.exitCode=1;
}
