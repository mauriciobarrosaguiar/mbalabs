"use client";

// SHA-256 incremental: reads at most one MiB of file data at a time.
// WebCrypto's digest API does not support streaming; this fallback keeps large uploads bounded.
const SHA256_K = new Uint32Array([
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
]);
const rotate=(x:number,n:number)=>(x>>>n)|(x<<(32-n));
export async function sha256File(file:Blob, chunkBytes=1024*1024):Promise<string>{
  if(!Number.isSafeInteger(chunkBytes)||chunkBytes<64||chunkBytes%64!==0)throw new Error("Bloco SHA-256 inválido.");
  const state=new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
  const w=new Uint32Array(64);
  function block(view:DataView,offset:number){
    for(let i=0;i<16;i++)w[i]=view.getUint32(offset+i*4);
    for(let i=16;i<64;i++){
      const x=w[i-15],y=w[i-2];
      w[i]=(w[i-16]+(rotate(x,7)^rotate(x,18)^(x>>>3))+w[i-7]+(rotate(y,17)^rotate(y,19)^(y>>>10)))>>>0;
    }
    let [a,b,c,d,e,f,g,h]=state;
    for(let i=0;i<64;i++){
      const t1=(h+(rotate(e,6)^rotate(e,11)^rotate(e,25))+((e&f)^(~e&g))+SHA256_K[i]+w[i])>>>0;
      const t2=((rotate(a,2)^rotate(a,13)^rotate(a,22))+((a&b)^(a&c)^(b&c)))>>>0;
      h=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;
    }
    state[0]+=a;state[1]+=b;state[2]+=c;state[3]+=d;
    state[4]+=e;state[5]+=f;state[6]+=g;state[7]+=h;
  }
  let tail=new Uint8Array(0);
  for(let offset=0;offset<file.size;offset+=chunkBytes){
    const bytes=new Uint8Array(await file.slice(offset,offset+chunkBytes).arrayBuffer());
    const full=bytes.length-bytes.length%64,view=new DataView(bytes.buffer);
    for(let i=0;i<full;i+=64)block(view,i);
    tail=bytes.slice(full);
  }
  const padded=new Uint8Array(tail.length<56?64:128);
  padded.set(tail);padded[tail.length]=0x80;
  const last=new DataView(padded.buffer),bits=file.size*8;
  last.setUint32(padded.length-8,Math.floor(bits/0x100000000));last.setUint32(padded.length-4,bits>>>0);
  for(let i=0;i<padded.length;i+=64)block(last,i);
  return Array.from(state,x=>x.toString(16).padStart(8,"0")).join("");
}

const MIME:Record<string,string>={
  pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",
  xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  mp4:"video/mp4",mov:"video/quicktime",zip:"application/zip",
  kml:"application/vnd.google-earth.kml+xml",kmz:"application/vnd.google-earth.kmz"
};
type UploadResult={ok:boolean;id?:string;status?:string;duplicate?:boolean;error?:string};
class UploadHttpError extends Error {
  readonly status:number;
  constructor(message:string,status:number){super(message);this.status=status;}
}
function stopRetry(error:unknown){
  // A new login, permission or file is required; repeating the same request cannot repair it.
  if(error instanceof UploadHttpError && error.status>=400 && error.status<500 &&
    ![408,409,429].includes(error.status))throw error;
}
async function request(body:Record<string,unknown>):Promise<UploadResult>{
  let r:Response;
  try{r=await fetch("/api/dronegestor/cloud/upload",{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)
  });}catch{throw new Error("Não foi possível comunicar com o AgroVoo. Tente novamente.");}
  const p=await r.json().catch(()=>({})) as UploadResult;
  if(!r.ok||!p.ok)throw new UploadHttpError(p.error||"Erro de upload.",r.status);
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
      .map(x=>x.toString(16).padStart(2,"0")).join(""):await sha256File(file);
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
    if(!response.ok||!p.ok)throw new UploadHttpError(p.error||"Falha de comunicação no envio (HTTP "+response.status+").",response.status);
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
      try{return await probe();}catch(error){stopRetry(error); /* consultar novamente sem presumir bytes recebidos */ }
    }
    throw new Error("Não foi possível confirmar o envio com o Drive. Selecione o mesmo arquivo na mesma OS e categoria para retomar.");
  }
  async function restart():Promise<UploadResult>{
    // A última resposta pode ter sido perdida mesmo quando o arquivo chegou.
    try{const done=await request({action:"complete",documentId:start.id});onProgress?.(100);return done;}catch(error){stopRetry(error);}
    if(retrying)throw new Error("Sessão expirada. Tente novamente com o mesmo arquivo.");
    await request({action:"restart",documentId:start.id});
    onProgress?.(0);
    return uploadAgroDocToDrive(input,true);
  }
  if(start.duplicate){
    try{const done=await request({action:"complete",documentId});onProgress?.(100);return done;}catch(error){stopRetry(error);}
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
    }catch(error){
      stopRetry(error);
      try{const done=await request({action:"complete",documentId});onProgress?.(100);return done;}catch(error){stopRetry(error);}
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
    catch(e){stopRetry(e);if(n===2)throw e;await new Promise(ok=>setTimeout(ok,800*(n+1)));}
  }

  throw new Error("Confirmação do upload não foi concluída.");
}