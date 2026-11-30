"use client";

const MIME:Record<string,string>={
  pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",
  xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  mp4:"video/mp4",mov:"video/quicktime",zip:"application/zip",
  kml:"application/vnd.google-earth.kml+xml",kmz:"application/vnd.google-earth.kmz"
};
type UploadResult={ok:boolean;id?:string;status?:string;sessionUrl?:string;duplicate?:boolean;error?:string};
async function request(body:Record<string,unknown>):Promise<UploadResult>{
  const r=await fetch("/api/dronegestor/cloud/upload",{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)
  });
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
  if(!start.sessionUrl||!start.id)throw new Error("Sessão de upload não disponível.");
  const url=start.sessionUrl;
  let position=0;
  const chunk=4*1024*1024;
  const transient=(status:number)=>[408,429,500,502,503,504].includes(status);
  const delay=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
  async function probe():Promise<number>{
    const status=await fetch(url,{method:"PUT",headers:{"Content-Range":"bytes */"+file.size}});
    if(status.status===308){
      const range=status.headers.get("range");
      if(!range)return 0;
      const match=/^bytes=0-(\d+)$/.exec(range);
      if(!match)throw new Error("Faixa inválida.");
      const next=Number(match[1])+1;
      if(!Number.isSafeInteger(next)||next>file.size)throw new Error("Faixa inválida.");
      return next;
    }
    if(status.ok)return file.size;
    if([404,410].includes(status.status))return -1;
    throw new Error("Não foi possível consultar a sessão (HTTP "+status.status+").");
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
    position=await recover();
    if(position===-1)return restart();
    onProgress?.(Math.min(99,Math.round(position/file.size*100)));
  }
  let failures=0;
  while(position<file.size){
    const end=Math.min(position+chunk,file.size);
    let response:Response|null=null;
    try{
      response=await fetch(url,{
        method:"PUT",
        headers:{"Content-Range":"bytes "+position+"-"+(end-1)+"/"+file.size},
        body:file.slice(position,end)
      });
    }catch{ /* resposta perdida: consultar o Drive antes de reenviar */ }
    if(response&&[404,410].includes(response.status))return restart();
    let next:number;
    if(!response||transient(response.status)){
      // A sessão pode já ter sido concluída mesmo sem resposta no navegador.
      try{const done=await request({action:"complete",documentId:start.id});onProgress?.(100);return done;}catch{}
      await delay(600);
      next=await recover();
      if(next===-1)return restart();
    }else if(response.status===308){
      const range=response.headers.get("range");
      const match=range&&/^bytes=0-(\d+)$/.exec(range);
      next=match?Number(match[1])+1:await recover();
      if(next===-1)return restart();
    }else if(response.ok){
      if(end!==file.size)throw new Error("Drive confirmou um envio incompleto.");
      next=file.size;
    }else throw new Error("Drive recusou envio HTTP "+response.status);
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