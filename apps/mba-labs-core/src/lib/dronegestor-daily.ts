export type DailyProduct = {nome:string;dose:number;unidade:string};
export type DailyApplication = {date:string;startedAt:string;endedAt:string;effectiveMinutes:number;products:DailyProduct[]};
export type ApplicationRecord = {id:string;at:string;areaHa:number;volumeL:number;daily?:DailyApplication;note?:string};
export function applicationDate(iso:string){
  const date=new Date(iso);if(!Number.isFinite(date.getTime()))return "";
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Araguaina",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date);
  return ["year","month","day"].map(type=>parts.find(p=>p.type===type)?.value).join("-");
}
export function effectiveHours(minutes:number){
  return Number.isInteger(minutes)&&minutes>0 ? Math.floor(minutes/60)+":"+String(minutes%60).padStart(2,"0") : "";
}
export function effectiveMinutes(value:string){
  const match=/^(\d{1,2}):([0-5]\d)$/.exec(value.trim());
  return match ? Number(match[1])*60+Number(match[2]) : 0;
}
export function dailyTimingIssue(d:Omit<DailyApplication,"products">,now=Date.now()):string|null{
  if(!/^20\d{2}-\d{2}-\d{2}$/.test(d.date)||applicationDate(d.startedAt)!==d.date||applicationDate(d.endedAt)!==d.date)return "Informe a data e horários reais da aplicação no mesmo dia (horário de Brasília).";
  const start=Date.parse(d.startedAt),end=Date.parse(d.endedAt);
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end>now+60000)return "Confira o início e término reais, sem horário futuro.";
  if(!Number.isInteger(d.effectiveMinutes)||d.effectiveMinutes<=0||d.effectiveMinutes>(end-start)/60000)return "Informe as horas efetivas, excluindo pausas, dentro do intervalo informado.";
  return null;
}
export function dailyIssue(record:ApplicationRecord,now=Date.now()):string|null{
  const d=record.daily;if(!d)return null;
  if(!/^[a-zA-Z0-9-]{8,64}$/.test(record.id))return "Registro diário sem identificação válida.";
  const timing=dailyTimingIssue(d,now);if(timing)return timing;
  if(!Array.isArray(d.products)||!d.products.length||d.products.length>50||d.products.some(p=>!p||typeof p.nome!=="string"||!p.nome.trim()||p.nome.length>180||!Number.isFinite(p.dose)||p.dose<=0||!["mL/ha","L/ha","g/ha","kg/ha","mL/100L","g/100L"].includes(p.unidade)))return "Informe os produtos realmente utilizados com dose e unidade válidas.";
  if(!Number.isFinite(record.areaHa)||record.areaHa<=0||!Number.isFinite(record.volumeL)||record.volumeL<=0)return "Informe área e volume reais positivos.";
  return null;
}
export function validateDailyRecords(records:unknown,progress:number){
  if(!Array.isArray(records)||!records.some(r=>r?.daily))return;
  const ids=new Set<string>();let area=0;const intervals:Array<[number,number]>=[];let seenDaily=false;
  for(const r of records){
    if(!r||typeof r.id!=="string"||!r.id||ids.has(r.id)||!Number.isFinite(r.areaHa)||r.areaHa<=0||!Number.isFinite(r.volumeL)||r.volumeL<=0||!Number.isFinite(Date.parse(r.at)))throw new Error("Registro diário/carga inválido ou duplicado.");
    ids.add(r.id);area+=r.areaHa;
    const issue=dailyIssue(r);if(issue)throw new Error(issue);
    if(!r.daily&&seenDaily)throw new Error("Não é possível incluir cargas antigas após um registro diário.");
    if(r.daily){seenDaily=true;const a=Date.parse(r.daily.startedAt),b=Date.parse(r.daily.endedAt);if(intervals.some(([start,end])=>a<end&&b>start))throw new Error("Horários de registros diários sobrepostos.");intervals.push([a,b]);}
  }
  if(!Number.isFinite(progress)||Math.abs(area-progress)>0.001)throw new Error("A soma dos registros reais diverge da área executada.");
}
