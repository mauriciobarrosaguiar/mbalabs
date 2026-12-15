import {z} from "zod";
import {logisticsSchema,logisticsAmounts,validLogistics} from "./corporate-logistics";
const text=(max:number)=>z.string().max(max);
const moneyCents=z.number().int().min(1).max(100000000);
const numericText=text(32).refine(s=>s.trim()===""||Number.isFinite(Number(s)),"Valor inválido");
export const quoteSnapshotSchema=z.object({
 form:z.object({plan:z.enum(["4","6","8","10"]),company:text(180).refine(s=>!!s.trim()),city:text(120),documentId:text(24),contact:text(150),email:text(180),phone:text(40),address:text(220),validity:z.string().regex(/^\d{1,2}$/).refine(s=>+s>=1&&+s<=90),observations:text(2000),caar:z.string().regex(/^\d{1,2}$/),team:z.string().regex(/^\d{1,2}$/),travel:numericText,hotel:numericText,food:numericText,logisticsDetails:logisticsSchema.optional(),entry:numericText,method:z.enum(["pix","1","3","6","12","custom"]),customN:z.string().regex(/^\d{1,2}$/),customRate:text(32),rental:numericText,caarCost:numericText,other:numericText}).refine(f=>!f.logisticsDetails||(validLogistics(f.logisticsDetails)&&Object.entries(logisticsAmounts(f.logisticsDetails)).every(([key,v])=>quoteCents(f[key as "travel"|"hotel"|"food"])===v))).refine(f=>+f.team>=1&&+f.team<=+f.plan&&+f.caar<=+f.team&&+f.customN>=1&&+f.customN<=12&&(f.method!=="custom"||(f.customRate.trim()!==""&&Number.isFinite(Number(f.customRate.replace(",",".")))&&Number(f.customRate.replace(",","."))>=0&&Number(f.customRate.replace(",","."))<100))),
 prices:z.object({packages:z.object({"4":moneyCents,"6":moneyCents,"8":moneyCents,"10":moneyCents}),caar:moneyCents}),
 rates:z.array(z.object({n:z.number().int(),bps:z.number().int().min(0).max(9999)})).length(4).refine(r=>[1,3,6,12].every(n=>r.some(o=>o.n===n))),
 referencePrice:moneyCents
});
export type QuoteSnapshot=z.infer<typeof quoteSnapshotSchema>;
export type QuoteSummary={quote_id:string;revision:number;reference:string;company:string;net_cents:number;participants:number;issued_at:string;created_at:string};
export const quoteCents=(s:string)=>Math.min(100000000,Math.max(0,Math.round((Number(s)||0)*100)));
export function quoteReference(id:string,revision:number,issuedAt:string){return "MBA-"+new Date(issuedAt).toISOString().slice(0,10).replace(/-/g,"")+"-"+id.replace(/-/g,"").slice(0,12).toUpperCase()+"-R"+String(revision).padStart(2,"0");}
export function quoteNet(s:QuoteSnapshot){const f=s.form;return s.prices.packages[f.plan]+Number(f.caar)*s.prices.caar+quoteCents(f.travel)+quoteCents(f.hotel)+quoteCents(f.food);}
