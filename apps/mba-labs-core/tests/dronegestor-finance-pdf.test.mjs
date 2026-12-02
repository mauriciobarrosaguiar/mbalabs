import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {PDFDocument} from 'pdf-lib';
const hook=registerHooks({resolve(s,c,n){if(s==='./agrovoo-finance')return {url:new URL('../src/lib/agrovoo-finance.ts',import.meta.url).href,shortCircuit:true};return n(s,c);}});
const {financePdf}=await import('../src/lib/agrovoo-finance-pdf.ts');
hook.deregister();
const options={start:'2026-11-01',end:'2026-11-30',basis:'caixa',group:'category',demo:true};
test('Finance PDF produces a readable empty report',async()=>{
 const bytes=await financePdf([],options);
 const pdf=await PDFDocument.load(bytes);
 assert.equal(pdf.getPageCount(),1);
 assert.match(pdf.getTitle(),/AgroVoo/);
});
test('Finance PDF paginates long descriptions and accepts user Unicode',async()=>{
 const entries=Array.from({length:80},(_,i)=>({id:String(i),kind:i%2?'receita':'despesa',description:'Teste agrícola 中文 🌱 '+('longo'.repeat(80)),category:'Serviços',amount_cents:12345,due_date:'2026-11-30',competence_date:'2026-11-30',status:'liquidado',settled_date:'2026-11-30'}));
 const pdf=await PDFDocument.load(await financePdf(entries,options));
 assert.ok(pdf.getPageCount()>3);
 assert.ok(pdf.getPages().every(p=>p.getWidth()>500&&p.getHeight()>800));
});
