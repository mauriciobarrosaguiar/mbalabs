"use client";

const MIME:Record<string,string>={
  pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",
  xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  mp4:"video/mp4",mov:"video/quicktime",zip:"application/zip",
  kml:"application/vnd.google-earth.kml+xml",kmz:"application/vnd.google-earth.kmz"
};
type UploadResult={ok:boolean;id?:string;status?:string;duplicate?:boolean;error?:string};
async function request(body:Record<string,unknown>):Promise<UploadResult>{
  let r:Response;
  try{r=await fetch("/api/dronegestor/cloud/upload",{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)
  });}catch{throw new Error("Não foi possível comunicar com o AgroVoo. Tente novamente.");}
  const p=await r.json().catch(()=>({})) as UploadResult;
  if(!r.ok||!p.ok)throw new Error(p.error||"Erro de upload.");
  return p;
}
export async function uploadAgroDocToDrive(input:{
  file:File;osId:string;category:string;onProgress?:(value:number)=>void
}, retrying=false):Promise<UploadResult>{
  const {file,osId,category,onProgress}=input;
  const mimeType=MIME[file.name.split(".").pop()?.toLowerCase()||""];
  if(!mimeType)throw new Error("Tipo inválido. Use PDF, imagens, XLSX, MP4, MOV, ZIP, KML ou KMZ.");
  const hash=file.size<=50*1024*1024
    ?Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer())))
      .map(x=>x.toString(16).padStart(2,"0")).join(""):"";
  const fingerprintData=new TextEncoder().encode(file.name+":"+file.size+":"+file.lastModified);
  const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",fingerprintData)))
    .map(x=>x.toString(16).padStart(2,"0")).join("");
  const start=await request({action:"start",osId,category,name:file.name,mimeType,size:file.size,sha256:hash,fingerprint});
  if(start.status==="synced"){onProgress?.(100);return start;}
  if(!start.id)throw new Error("Sessão de upload não disponível.");
  const documentId=start.id;
  const url="/api/dronegestor/cloud/upload";
  let position=0;
  const chunk=1024*1024;
  const delay=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
  async function transfer(range:string,body?:Blob):Promise<{position?:number;expired?:boolean}>{
    const response=await fetch(url,{method:"PUT",headers:{"Content-Range":range,"X-Agrodoc-Document-Id":documentId},body,cache:"no-store"});
    const p=await response.json().catch(()=>({}));
    if(!response.ok||!p.ok)throw new Error(p.error||"Falha de comunicação no envio (HTTP "+response.status+").");
    return p;
  }
  async function probe():Promise<number>{
    const status=await transfer("bytes */"+file.size);
    if(status.expired)return -1;
    const next=status.position;
    if(typeof next!=="number"||!Number.isSafeInteger(next)||next<0||next>file.size)throw new Error("Posição inválida.");
    return next;
  }
  async function recover():Promise<number>{
    for(let attempt=0;attempt<4;attempt++){
      if(attempt)await delay(600*2**(attempt-1));
      try{return await probe();}catch{ /* consultar novamente sem presumir bytes recebidos */ }
    }
    throw new Error("Não foi possível confirmar o envio com o Drive. Selecione o mesmo arquivo na mesma OS e categoria para retomar.");
  }
  async function restart():Promise<UploadResult>{
    // A última resposta pode ter sido perdida mesmo quando o arquivo chegou.
    try{const done=await request({action:"complete",documentId:start.id});onProgress?.(100);return done;}catch{}
    if(retrying)throw new Error("Sessão expirada. Tente novamente com o mesmo arquivo.");
    await request({action:"restart",documentId:start.id});
    onProgress?.(0);
    return uploadAgroDocToDrive(input,true);
  }
  if(start.duplicate){
    try{const done=await request({action:"complete",documentId});onProgress?.(100);return done;}catch{}
    position=await recover();
    if(position===-1)return restart();
    onProgress?.(Math.min(99,Math.round(position/file.size*100)));
  }
  let failures=0;
  while(position<file.size){
    const end=Math.min(position+chunk,file.size);
    let next:number;
    try{
      const response=await transfer("bytes "+position+"-"+(end-1)+"/"+file.size,file.slice(position,end));
      if(response.expired)return restart();
      if(typeof response.position!=="number")throw new Error("Posição não confirmada.");
      next=response.position;
    }catch{
      try{const done=await request({action:"complete",documentId});onProgress?.(100);return done;}catch{}
      await delay(600);
      next=await recover();
      if(next===-1)return restart();
    }
    if(!Number.isSafeInteger(next)||next<0||next>file.size)throw new Error("Faixa de upload inválida.");
    if(next<=position){if(++failures>=4)throw new Error("Envio sem avanço. Selecione o mesmo arquivo para retomar.");}else failures=0;
    position=next;
    onProgress?.(Math.min(99,Math.round(position/file.size*100)));
  }
  for(let n=0;n<3;n++){
    try{const p=await request({action:"complete",documentId:start.id});onProgress?.(100);return p;}
    catch(e){if(n===2)throw e;await new Promise(ok=>setTimeout(ok,800*(n+1)));}
  }

  throw new Error("Confirmação do upload não foi concluída.");
}