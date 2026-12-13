import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { requireTrainingAdmin } from "../../access";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const fail=(message:string,status:number)=>new Response(message,{status,headers:{"Cache-Control":"private, no-store","Content-Type":"text/plain; charset=utf-8"}});
const fmt=(d:string)=>d.split("-").reverse().join("/");
const day=(d:string,offset:number)=>{const v=new Date(d+"T12:00:00Z");v.setUTCDate(v.getUTCDate()+offset);return v.toISOString().slice(0,10);};
const clean=(s:string)=>s.replace(/[\u0000-\u001f\u007f]/g," ").trim();
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
 const {db}=await requireTrainingAdmin();
 const {id}=await params;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return fail("Turma inválida.",400);
 const kind=new URL(request.url).searchParams.get("tipo");
 if(kind!=="presenca"&&kind!=="materiais")return fail("Tipo de lista inválido.",400);
 const [sr,er]=await Promise.all([db.from("mba_training_sessions").select("id,title,city,starts_on,ends_on,total_hours,curriculum_version").eq("id",id).maybeSingle(),db.from("mba_training_enrollments").select("student_id").eq("session_id",id).limit(1000)]);
 if(sr.error||er.error)return fail("Consulta indisponível.",503);
 const s=sr.data;
 if(!s)return fail("Turma não localizada.",404);
 const ids=[...new Set((er.data??[]).map(e=>e.student_id))];
 let names:string[]=[];
 if(ids.length){for(let i=0;i<ids.length;i+=100){const a=await db.from("mba_training_students").select("id,full_name").in("id",ids.slice(i,i+100));if(a.error||!a.data)return fail("Consulta de alunos indisponível.",503);names.push(...a.data.map(x=>clean(x.full_name)));}if(names.length!==ids.length)return fail("Há matrículas sem cadastro correspondente.",409);}
 names.sort((a,b)=>a.localeCompare(b,"pt-BR"));
 try{
 const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 const green=rgb(.08,.24,.19),gold=rgb(.66,.53,.26),ink=rgb(.15,.23,.20),pale=rgb(.91,.95,.91),line=rgb(.77,.81,.77),white=rgb(1,1,1);
 const w=595.28,h=841.89,left=38,width=w-76;
 const blocks=kind==="materiais"?[{title:"Recebimento de materiais",date:"____/____/________",split:false}]:[{title:"Módulo 01 - teoria ("+(s.curriculum_version===3?8:4)+"h)",date:"____/____/________",split:s.curriculum_version===3},{title:"Módulo 02 - prática técnica (8h)",date:"____/____/________",split:true},...(s.curriculum_version===3?[{title:"Prática operacional / voo (8h)",date:"____/____/________",split:true}]:s.curriculum_version===2?[8,8,8,4].map((n,i)=>({title:"Prática operacional / voo "+(i+1)+" ("+n+"h)",date:"____/____/________",split:n===8})): [{title:"Módulo 03 - prática operacional (8h)",date:"____/____/________",split:true},...(s.total_hours===40?[{title:"Módulo 04 - estudo dirigido (20h)",date:"____/____/________",split:false}]:[])])];
 const chunkCount=Math.max(1,Math.ceil(names.length/22));
 for(const block of blocks){for(let chunk=0;chunk<chunkCount;chunk++){
 const p=pdf.addPage([w,h]);
 function draw(str:string,x:number,y:number,size=10,strong=false,color=ink,max?:number){const f=strong?bold:font;const fit=max?Math.min(size,size*max/Math.max(1,f.widthOfTextAtSize(str,size))):size;if(fit<5)throw Error("Texto muito longo");p.drawText(str,{x,y,size:fit,font:f,color});}
 draw("MBA TREINAMENTOS EM DRONES AGRÍCOLAS",left,h-47,17,true,green,width);
 draw("Maurício Barros de Aguiar - Instrutor",left,h-66,11,false,ink);
 p.drawLine({start:{x:left,y:h-78},end:{x:w-left,y:h-78},thickness:1,color:gold});
 draw(kind==="materiais"?"LISTA DE RECEBIMENTO DE MATERIAIS":"LISTA DE PRESENÇA",left,h-107,19,true,green,width);
 draw(clean(s.title),left,h-129,11,true,ink,width);
 draw(clean(s.city)+" | Data: "+block.date+" | "+block.title,left,h-149,10,false,ink,width);
 draw("Período da turma: "+fmt(s.starts_on)+" a "+fmt(s.ends_on)+" | Local: ___________________",left,h-170,10,false,ink,width);
 if(kind==="materiais")draw("Materiais entregues: _______________________________________________",left,h-190,10);
 const cols=block.split?[30,219,134,width-383]:[30,280,width-310],headers=block.split?["Nº","Nome do aluno","Manhã / assinatura","Tarde / assinatura"]:["Nº","Nome do aluno","Assinatura"];
 let y=h-217;p.drawRectangle({x:left,y:y-23,width,height:23,color:green});
 let x=left;headers.forEach((label,i)=>{draw(label,x+5,y-15,9,true,white,cols[i]-10);x+=cols[i];});y-=23;
 for(let i=0;i<22;i++){const index=chunk*22+i;const n=names[index]??"";p.drawRectangle({x:left,y:y-21,width,height:21,color:i%2?pale:white,borderColor:line,borderWidth:.5});let xx=left;for(const col of cols.slice(0,-1)){xx+=col;p.drawLine({start:{x:xx,y},end:{x:xx,y:y-21},thickness:.5,color:line});}draw(String(index+1),left+7,y-14,9);draw(n,left+35,y-14,10,false,ink,cols[1]-10);y-=21;}
 draw("Conferência do instrutor: __________________________________________",left,y-19,9);
 draw("Observações / carga efetiva: ________________________________________",left,y-36,9);
 if(block.title.startsWith("Prática operacional"))draw("Anexar registro individual de voo, duração e atividades supervisionadas.",left,y-53,8,false,ink,width);
 if(block.title.startsWith("Módulo 04"))draw("Anexar registro de exercícios, datas e comprovação da carga complementar individual.",left,y-53,8,false,ink,width);
 draw("Folha "+(chunk+1)+"/"+chunkCount+" | Uso interno - não contém CPF ou contato.",left,35,8,false,ink);
 }}
 const bytes=await pdf.save();
 return new Response(Buffer.from(bytes),{headers:{"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=\"mba-"+kind+"-"+id+".pdf\"","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
 }catch{return fail("Não foi possível gerar a lista. Confira os nomes e dados da turma.",422);}
}
