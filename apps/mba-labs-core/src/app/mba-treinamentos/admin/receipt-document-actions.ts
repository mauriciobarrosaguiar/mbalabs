"use server";
import {requireOperator} from "./access";
import {importSigned} from "./contract-pdf";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
export async function archiveReceiptProof(form:FormData){
 const {db,userId,finance}=await requireOperator();
 let status="comprovante-erro";
 try{
  const receipt=String(form.get("receipt")??"");
  if(!finance||!/^[-a-f0-9]{36}$/i.test(receipt))throw Error("denied");
  const check=await db.from("mba_training_receipts").select("id").eq("id",receipt).single();
  if(check.error||!check.data)throw Error("missing");
  const files=form.getAll("proof").filter((f):f is File=>f instanceof File&&f.size>0);
  const bytes=await importSigned(files);if(bytes.length>4*1024*1024)throw Error("too_large");
  const result=await db.from("mba_training_receipt_documents").insert({receipt_id:receipt,pdf_base64:bytes.toString("base64"),created_by:userId});
  if(result.error)throw Error("storage");
  status="comprovante-ok";
 }catch{}
 revalidatePath("/mba-treinamentos/admin");
 redirect("/mba-treinamentos/admin?tab=caixa&status="+status);
}
