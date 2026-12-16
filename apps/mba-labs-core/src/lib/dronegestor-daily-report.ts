import { createHash } from "node:crypto";
import { applicationDate, dailyIssue, effectiveHours, type ApplicationRecord } from "./dronegestor-daily.ts";

type Row={id:string;created_at?:string;usuario_id?:string;detalhes:any};
function text(v:unknown){return typeof v==="string"?v.trim():"";}
function obj(v:unknown):Record<string,any>{return v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,any>:{}}
function list(v:unknown):any[]{return Array.isArray(v)?v:[];}
const idFor=(osId:string,recordId:string)=>"dia-"+createHash("sha256").update(JSON.stringify([osId,recordId])).digest("hex");
export function reportApplicationMonth(event:Row){
 const s=obj(event.detalhes?.summary);
 return (text(s.dataAplicacao)||applicationDate(text(s.finalizadaEm)||text(event.detalhes?.finalizedAt)||text(event.created_at))).slice(0,7);
}
function dailySummary(snapshot:any,record:ApplicationRecord,pilot:string){
 const m=obj(snapshot.mission),d=record.daily!;
 return {ordemServicoId:text(m.ordemServicoId),ordemServicoNumero:text(m.ordemServicoNumero),clienteNome:text(m.clienteNome),fazendaNome:text(m.fazendaNome),talhaoNome:text(m.talhaoNome),
 municipio:text(m.municipio),uf:text(m.uf),cultura:text(m.cultura),tipoAtividade:text(m.tipoAtividade),drone:text(m.drone),registroAnac:text(m.registroAnac)||text(m.identificacaoAnac),pontaModelo:text(m.pontaModelo)||text(m.pontaPulverizacao),
 piloto:pilot,areaHa:record.areaHa,areaConcluidaHa:record.areaHa,totalCaldaRealL:record.volumeL,volumeLHa:record.volumeL/record.areaHa,produtos:d.products,dataAplicacao:d.date,iniciadaEm:d.startedAt,finalizadaEm:d.endedAt,horasEfetivas:effectiveHours(d.effectiveMinutes),
 climaCampoConfirmado:m.climaCampoConfirmado===true,sarpasConfirmado:m.sarpasConfirmado===true,climaCampo:{ventoKmh:m.ventoCampoKmh??null,direcaoVento:m.direcaoVentoCampo??"",temperaturaC:m.temperaturaCampo??null,umidadePct:m.umidadeCampo??null},registroDiario:true};
}
/**
 * Daily IDs remain the same before and after the OS closes. Cumulative checkpoints
 * repeat entries; take their first committed snapshot and never sum the final aggregate
 * on top of them. Untouched legacy finalizations retain their IDs and historical review.
 */
export function projectDroneReportEvents(finals:Row[],orders:Row[]):Row[]{
 const daily=new Map<string,Row>(),seen=new Map<string,string>(),dailyOs=new Set<string>();
 const oldLoads=new Map<string,{osId:string;record:any;snapshot:any;pilot:string;createdAt?:string}>();
 function add(snapshot:any,pilot:string,createdAt?:string){
   const osId=text(snapshot?.mission?.ordemServicoId);
   for(const r of list(snapshot?.tankRecords) as ApplicationRecord[]){
     if(!r?.daily){if(osId&&r?.id&&Number.isFinite(Date.parse(r.at))&&!oldLoads.has(idFor(osId,r.id)))oldLoads.set(idFor(osId,r.id),{osId,record:r,snapshot,pilot,createdAt});continue;}
     if(!osId||dailyIssue(r))throw new Error("Registro diário inválido. Revise a OS antes do relatório.");
     const id=idFor(osId,r.id),canonical=JSON.stringify(r);
     if(seen.has(id)){if(seen.get(id)!==canonical)throw new Error("Registro diário divergente entre checkpoints. Revise a OS.");continue;}
     seen.set(id,canonical);dailyOs.add(osId);
     daily.set(id,{id,created_at:createdAt,detalhes:{summary:dailySummary(snapshot,r,pilot),finalizedAt:r.daily.endedAt}});
   }
 }
 for(const row of orders){
   const d=obj(row.detalhes?.data);
   for(const checkpoint of list(d.execucoesParciais)){
     if(checkpoint?.snapshot?.mission?.ordemServicoId!==row.detalhes?.entityId)continue;
     add(checkpoint.snapshot,text(checkpoint.pilotoNome)||text(d.pilotoResponsavelNome)||text(d.pilotoNome),checkpoint.at);
   }
 }
 for(const row of finals){
   const d=obj(row.detalhes),s=obj(d.summary);
   add(d.state,text(s.piloto),row.created_at);
 }
 const legacy=finals.filter(row=>!dailyOs.has(text(row.detalhes?.summary?.ordemServicoId)||text(row.detalhes?.state?.mission?.ordemServicoId)));
 const groups=new Map<string,{osId:string;records:any[];snapshot:any;pilot:string;createdAt?:string}>();
 for(const entry of oldLoads.values()){
    if(!dailyOs.has(entry.osId))continue;
    const month=applicationDate(entry.record.at).slice(0,7),key=idFor(entry.osId,"legacy-"+month);
    const g=groups.get(key)||{osId:entry.osId,records:[],snapshot:entry.snapshot,pilot:entry.pilot,createdAt:entry.createdAt};
    g.records.push(entry.record);groups.set(key,g);
 }
 for(const [id,g] of groups){
   const records=g.records,area=records.reduce((s,r)=>s+Number(r.areaHa||0),0),volume=records.reduce((s,r)=>s+Number(r.volumeL||0),0),dates=records.map(r=>r.at).sort((a,b)=>Date.parse(a)-Date.parse(b));
   const m=obj(g.snapshot.mission),end=dates.at(-1),start=text(g.snapshot.startedAt);
   // Historical load timestamps are not effective flight hours. Manager supplies them.
   const summary={...dailySummary(g.snapshot,{id,at:end,areaHa:area,volumeL:volume,daily:{date:applicationDate(end),startedAt:start,endedAt:end,effectiveMinutes:0,products:list(m.produtos)}} as ApplicationRecord,g.pilot),
    registroDiario:false,registroLegado:true,horasEfetivas:"",tanques:records};
   daily.set(id,{id,created_at:g.createdAt,detalhes:{summary,finalizedAt:end}});
 }
 return [...legacy,...daily.values()];
}
export async function readDroneReportOrders(admin:any,scope:(q:any)=>any){
 const rows:Row[]=[];
 for(let offset=0;offset<5000;offset+=500){
   const {data,error}=await scope(admin.from("core_logs").select("id,detalhes,created_at,usuario_id").eq("app_slug","dronegestor").eq("acao","ordem_servico").order("id",{ascending:true}).range(offset,offset+499));
   if(error)throw error;
   rows.push(...(data||[]));if((data||[]).length<500)return rows;
 }
 throw new Error("Histórico de OS acima do limite seguro. Solicite paginação.");
}
export async function readDroneReportFinals(admin:any,scope:(q:any)=>any){
 const rows:Row[]=[];
 for(let offset=0;offset<5000;offset+=500){
   const {data,error}=await scope(admin.from("core_logs").select("id,detalhes,created_at,usuario_id").eq("app_slug","dronegestor").eq("acao","operacao_finalizada").order("id",{ascending:true}).range(offset,offset+499));
   if(error)throw error;
   rows.push(...(data||[]));if((data||[]).length<500)return rows;
 }
 throw new Error("Histórico de aplicações acima do limite seguro. Solicite paginação.");
}
export function realApplicationRate(summary:any){
 const area=Number(summary?.areaConcluidaHa??summary?.areaHa);
 const total=Number(summary?.totalCaldaRealL);
 return area>0&&Number.isFinite(total)&&total>0?total/area:Number(summary?.volumeLHa)||0;
}
