'use client';
import {useRef,useState} from 'react';
import {negativeCases} from '@/lib/agrovoo-qa-negative-cases';
type Result={id:string;method:string;path:string;status:number;expected:number[];pass:boolean;response:string};
export function NegativeApiRunner({company,role,email}:{company:string;role:string;email:string}){
  const [results,setResults]=useState<Result[]>([]),[running,setRunning]=useState(false),[done,setDone]=useState(false);
  const busy=useRef(false);
  async function run(onlyCreations=false){
    if(busy.current)return;busy.current=true;setRunning(true);setDone(false);setResults([]);
    const rows:Result[]=[];
    try{
      for(const item of negativeCases(company,role).filter(c=>!onlyCreations||["cross-create-farm","cross-create-os"].includes(c.id))){
        const headers:Record<string,string>={...item.headers};let body:BodyInit;
        if(item.form){const form=new FormData();for(const [k,v] of Object.entries(item.body as Record<string,string>))form.set(k,v);form.set('arquivo',new Blob(['%PDF-1.4\n% QA FICTICIA\n'],{type:'application/pdf'}),'HOMOLOGACAO-NEGATIVA.pdf');body=form;}
        else if(item.raw!==undefined)body=item.raw;
        else{headers['Content-Type']='application/json';body=JSON.stringify(item.body);}
        const response=await fetch(item.path,{method:item.method,headers,body,credentials:'same-origin',redirect:'error',cache:'no-store'});
        const text=(await response.text()).slice(0,1200);
        rows.push({id:item.id,method:item.method,path:item.path,status:response.status,expected:item.expected,pass:item.expected.includes(response.status),response:text});
        setResults([...rows]);
        // Never continue after an unexpectedly accepted mutation.
        if(response.status<400)break;
      }
    }catch(e){rows.push({id:'runner-error',method:'',path:'',status:0,expected:[],pass:false,response:String(e)});setResults([...rows]);}
    finally{setRunning(false);setDone(true);busy.current=false;}
  }
  return <main className="p-5"><h1>Homologação HTTP negativa — somente Preview</h1><p>{email} | {role} | {company}</p><p>Somente fixtures P63/P64. Interrompe se uma mutação for aceita. Sem OAuth.</p><button type="button" disabled={running} onClick={()=>void run()}>Executar matriz negativa</button><button type="button" disabled={running} onClick={()=>void run(true)}>Retestar criações externas</button><p role="status">{running?'Executando':done?'Concluído':'Aguardando'} — {results.filter(r=>r.pass).length}/{results.length}</p><pre aria-label="Resultados HTTP">{JSON.stringify({email,role,company,done,results},null,2)}</pre></main>;
}
