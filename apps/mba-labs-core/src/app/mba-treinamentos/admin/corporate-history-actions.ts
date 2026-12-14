"use server";
import {requireTrainingAdmin} from "./access";
import {quoteSnapshotSchema,quoteNet,quoteReference,type QuoteSnapshot,type QuoteSummary} from "./corporate-history-model";
import {z} from "zod";
const table="mba_training_quote_revisions";
const fields="quote_id,revision,reference,company,net_cents,participants,issued_at,created_at";
const pageSize=20;
const validId=z.string().uuid();
const validRevision=z.number().int().min(1).max(100000);

export async function listCorporateQuotes(page=0,search=""){
 const {db,userId}=await requireTrainingAdmin();
 const offset=Math.max(0,Math.min(100000,Math.floor(Number(page)||0)))*pageSize;
 let q=db.from(table).select(fields).eq("owner_id",userId);
 const term=String(search).trim().slice(0,180).replace(/[\\%_]/g,"");
 if(term)q=q.ilike("company","%"+term+"%");
 const {data,error}=await q.order("created_at",{ascending:false}).order("quote_id").order("revision",{ascending:false}).range(offset,offset+pageSize);
 if(error)throw Error("Não foi possível carregar os orçamentos.");
 return {items:(data??[]).slice(0,pageSize) as QuoteSummary[],hasMore:(data??[]).length>pageSize};
}
export async function readCorporateQuote(id:string,revision:number){
 const {db,userId}=await requireTrainingAdmin();
 if(!validId.safeParse(id).success||!validRevision.safeParse(revision).success)throw Error("Referência inválida.");
 const {data,error}=await db.from(table).select(`${fields},snapshot` as const).eq("owner_id",userId).eq("quote_id",id).eq("revision",revision).maybeSingle();
 if(error||!data)throw Error("Orçamento não encontrado.");
 const {snapshot,...summary}=data;
 return {summary:summary as QuoteSummary,snapshot:quoteSnapshotSchema.parse(snapshot)};
}
export async function readCorporateQuotePdf(id:string,revision:number){
 const {db,userId}=await requireTrainingAdmin();
 if(!validId.safeParse(id).success||!validRevision.safeParse(revision).success)throw Error("Referência inválida.");
 const {data,error}=await db.from(table).select("reference,pdf_base64").eq("owner_id",userId).eq("quote_id",id).eq("revision",revision).maybeSingle();
 if(error||!data)throw Error("PDF não encontrado.");
 return {reference:data.reference as string,base64:data.pdf_base64 as string};
}
export async function saveCorporateQuote(input:{id:string;previous:number;issuedAt:string;snapshot:QuoteSnapshot;pdf:string}){
 const {db,userId}=await requireTrainingAdmin();
 const parsed=quoteSnapshotSchema.safeParse(input.snapshot);
 if(!parsed.success||!validId.safeParse(input.id).success||!Number.isInteger(input.previous)||input.previous<0||input.previous>=100000||typeof input.pdf!=="string"||input.pdf.length>600000||input.pdf.length<100||!/^JVBERi0[A-Za-z0-9+/]*={0,2}$/.test(input.pdf)||!Number.isFinite(Date.parse(input.issuedAt)))return {ok:false as const,message:"Revise os dados do orçamento ou o tamanho do PDF."};
 const s=parsed.data,revision=input.previous+1;
 const {data:latest,error:readError}=await db.from(table).select("revision").eq("owner_id",userId).eq("quote_id",input.id).order("revision",{ascending:false}).limit(1).maybeSingle();
 if(readError)return {ok:false as const,message:"Não foi possível consultar o histórico."};
 if((latest?.revision??0)!==input.previous)return {ok:false as const,message:"Este orçamento já possui uma versão mais recente. Abra a última versão no histórico antes de editar."};
 const ref=quoteReference(input.id,revision,input.issuedAt);
 const {data,error}=await db.from(table).insert({owner_id:userId,quote_id:input.id,revision,reference:ref,company:s.form.company.trim(),net_cents:quoteNet(s),participants:Number(s.form.team),issued_at:input.issuedAt,snapshot:s,pdf_base64:input.pdf}).select(fields).single();
 if(error||!data)return {ok:false as const,message:error?.code==="23505"?"Outra versão foi salva. Atualize o histórico.":"Não foi possível salvar o orçamento. Tente novamente."};
 return {ok:true as const,summary:data as QuoteSummary};
}
