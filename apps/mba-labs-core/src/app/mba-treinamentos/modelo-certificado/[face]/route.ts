import "server-only";
import {createClient} from "@supabase/supabase-js";
import {PDFDocument,PDFName,PDFDict,PDFRawStream} from "pdf-lib";
import {unstable_cache} from "next/cache";
import {getCanvaTemplate} from "../../admin/canva-template";
import {curriculumTopics} from "../../curriculum";

export const runtime="nodejs";
const xmlEntities:Record<string,string>={"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"};
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>xmlEntities[c]??c);
// The approved 24h matrix embeds one full-page JPEG per face. Decode only
// that artwork, never a student's issued certificate or its personal fields.
function ascii85(bytes:Uint8Array){
 const raw=Buffer.from(bytes).toString("ascii").replace(/\s/g,"").replace(/^<~/,"").replace(/~>$/,"");
 const out:number[]= [];let group:number[]=[];
 function flush(last=false){const n=group.length;if(n===0)return;if(last&&n===1)throw Error("ASCII85 inválido");
  while(group.length<5)group.push(84);let v=0;for(const x of group)v=v*85+x;
  if(v>0xffffffff)throw Error("ASCII85 inválido");
  for(let i=0;i<(last?n-1:4);i++)out.push(Math.floor(v/Math.pow(256,3-i))%256);group=[];
 }
 for(const c of raw){if(c==="z"&&!group.length){out.push(0,0,0,0);continue;}const v=c.charCodeAt(0)-33;if(v<0||v>84)throw Error("ASCII85 inválido");group.push(v);if(group.length===5)flush();}
 flush(true);return Buffer.from(out);
}
function artwork(doc:PDFDocument,i:number){
 const resources=doc.getPage(i).node.Resources();
 if(!resources)throw Error("Arte indisponível");
 const objects=resources.lookup(PDFName.of("XObject"),PDFDict);
 const candidates=objects.entries().map(([,ref])=>doc.context.lookup(ref)).filter((obj):obj is PDFRawStream=>obj instanceof PDFRawStream&&obj.dict.get(PDFName.of("Subtype"))?.toString()==="/Image");
 const image=candidates.find(obj=>Number(obj.dict.get(PDFName.of("Width"))?.toString())>=1000&&Number(obj.dict.get(PDFName.of("Height"))?.toString())>=700);
 if(!image)throw Error("Arte indisponível");
 const filter=image.dict.get(PDFName.of("Filter"))?.toString()??"";
 if(!filter.includes("DCTDecode")||filter.includes("FlateDecode"))throw Error("Formato inesperado");
 const jpeg=filter.includes("ASCII85Decode")?ascii85(image.getContents()):Buffer.from(image.getContents());
 if(jpeg[0]!==255||jpeg[1]!==216||jpeg.length>1200000)throw Error("JPEG inválido");
 return jpeg.toString("base64");
}
const makeSample=unstable_cache(async(face:string)=>{
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)throw Error("Configuração indisponível");
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const bytes=await getCanvaTemplate(db,24);if(!bytes)throw Error("Matriz indisponível");
 const doc=await PDFDocument.load(bytes,{updateMetadata:false});
 const front=face==="frente",image=artwork(doc,front?0:1);
 const t=(value:string,x:number,y:number,size:number,strong=false,center=false)=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" font-weight="'+(strong?700:400)+'" text-anchor="'+(center?"middle":"start")+'">'+esc(value)+'</text>';
 const brandX=front?276:450,brandY=front?97:89,brandWidth=front?192:177;
 const brand='<rect x="'+(brandX-brandWidth/2)+'" y="'+(brandY-8)+'" width=""+brandWidth+"" height="10" fill="#fdedd5"/>'+t("AGRO DRONES",brandX,brandY,9,true,true);
 let overlay=brand;
 if(front){
  overlay+=t("Certifico que",276,229,15,false,true)+t("NOME DO ALUNO",276,262,26,true,true)+t("concluiu com aproveitamento o curso de",276,282,13,false,true);
  overlay+=t("DD/MM/AAAA a DD/MM/AAAA",204,460,13)+t("Município/UF",204,480,13)+t("Modelo da aeronave",204,500,13)+t("REGISTRO ILUSTRATIVO",204,519,11)+t("Não divulgado",204,539,13);
  overlay+='<rect x="482" y="465" width="80" height="78" rx="3" fill="#fffaf0" stroke="#b08a3c"/>'+t("QR CODE",522,497,11,true,true)+t("ILUSTRATIVO",522,512,9,true,true);
 }else{
  overlay+=t("Aluno: NOME DO ALUNO",52,161,14,true)+t("CPF: não divulgado | Nascimento: não divulgado",52,181,12)+t("Curso: Piloto de Drone Agrícola | RA: — | RM: —",52,201,12)+t("Período: datas do treinamento | Carga horária: 24h",52,221,12);
  curriculumTopics.forEach((topic,i)=>{const col=i<13?0:1,row=i<13?i:i-13,x=72+col*410,y=282+row*14.2;
    if(i===23){overlay+=t("• NR-31 — Segurança e saúde no trabalho na agricultura,",x,y,10.7)+t("pecuária, silvicultura, exploração florestal e aquicultura.",x+8,y+12,10.7);}
    else overlay+=t("• "+topic,x,y,11.2);
  });
  overlay+=t("Frequência: — | Média: — | Resultado: ilustrativo",450,558,12,true,true)+t("Registro: exemplo | Emissão: exemplo",450,594,11,false,true);
 }
 const watermark='<g transform="translate('+(front?665:450)+' '+(front?570:576)+') rotate(-10)"><rect x="-120" y="-17" width="240" height="29" rx="4" fill="#842820"/><text x="0" y="3" fill="#ffffff" font-size="15" font-weight="700" text-anchor="middle">MODELO • SEM VALIDADE</text></g>';
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 637" role="img" aria-label="Modelo ilustrativo de certificado sem validade"><image href="data:image/jpeg;base64,'+image+'" width="900" height="637"/><g fill="#173e32" font-family="Arial,Helvetica,sans-serif">'+overlay+watermark+'</g></svg>';
},["mba-agro-drones-public-model-v1"],{revalidate:3600});
export async function GET(_request:Request,{params}:{params:Promise<{face:string}>}){
 const {face}=await params;if(face!=="frente"&&face!=="verso")return new Response("Modelo não encontrado",{status:404});
 try{return new Response(await makeSample(face),{headers:{"Content-Type":"image/svg+xml; charset=utf-8","Cache-Control":"public, max-age=3600, s-maxage=3600","Content-Security-Policy":"default-src 'none'; img-src data:; style-src 'none'; sandbox","X-Content-Type-Options":"nosniff"}});}
 catch{return new Response("Modelo temporariamente indisponível",{status:503,headers:{"Cache-Control":"no-store"}});}
}
