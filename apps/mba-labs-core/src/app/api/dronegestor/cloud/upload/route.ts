import { NextRequest, NextResponse } from "next/server";
import { validateMapEvidenceFile } from "@/lib/agrovoo-map-evidence";
import { createHash } from "node:crypto";
import { cloudConnection, cloudContext, cloudDb, cloudEvent, cloudScope, CloudError, decryptCloud, driveCall, driveOperationFolder, encryptCloud, googleAccessToken, safeCloudName } from "@/lib/agrodoc-cloud";
import { requireDroneOsWriteAccess, droneOsErrorResponse } from "@/lib/dronegestor-os-access";

export const dynamic="force-dynamic";
export const runtime="nodejs";

const MIME: Record<string,string> = {
  "application/pdf":".pdf","image/jpeg":".jpg","image/png":".png","image/webp":".webp",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":".xlsx",
  "video/mp4":".mp4","video/quicktime":".mov","application/zip":".zip",
  "application/vnd.google-earth.kml+xml":".kml","application/vnd.google-earth.kmz":".kmz"
};
const TYPES: Record<string,string> = {
  outro:"Outros",receituario:"Receituários",mapa_aplicacao:"Mapas",
  sarpas_autorizacao:"Autorizações",sisant_certidao:"Autorizações",
  avaliacao_risco:"Outros",seguro:"Autorizações",exame_piloto_anac:"Autorizações",
  registro_mapa:"Autorizações",relatorio_mapa:"Relatórios MAPA",
  foto:"Fotos",video:"Vídeos",historico_voo:"Histórico de voo",
  relatorio_operacional:"Relatórios operacionais"
};
type Input={action?:string;osId?:string;documentId?:string;category?:string;name?:string;mimeType?:string;size?:number;sha256?:string;fingerprint?:string};
function responseError(error:unknown) {
  const osError=droneOsErrorResponse(error);
  return NextResponse.json({ok:false,error:osError?.message||(error instanceof CloudError ? error.message:"Não foi possível concluir o envio. Tente novamente.")},
    {status:osError?.status||(error instanceof CloudError?error.status:500)});
}
async function checkOs(context:Awaited<ReturnType<typeof cloudContext>>,osId:string) {
  return requireDroneOsWriteAccess(cloudDb(),{
    userId:context.user_id,empresaId:context.owner_type==="empresa"?context.owner_id:null,
    canManage:context.can_manage
  },osId);
}
async function checkUploadPermission(context:Awaited<ReturnType<typeof cloudContext>>) {
  if(context.can_manage || context.owner_type==="usuario")return;
  const {data,error}=await cloudDb().from("core_logs").select("detalhes")
    .eq("app_slug","dronegestor").eq("acao","piloto_operacional_v1")
    .eq("empresa_id",context.owner_id)
    .contains("detalhes",{usuarioId:context.user_id,ativo:true}).limit(1).maybeSingle();
  if(error)throw error;
  if(!data || data.detalhes?.permissoes?.anexarEvidencias===false)
    throw new CloudError("Este piloto não tem permissão para anexar evidências.",403);
}
async function fetchRecord(context:Awaited<ReturnType<typeof cloudContext>>,documentId:string) {
  const {data,error}=await cloudScope(cloudDb().from("agrodoc_cloud_files").select("*"),context).eq("id",documentId).maybeSingle();
  if(error)throw error;
  if(!data)throw new CloudError("Envio não encontrado nesta empresa.",404);
  return data as Record<string,any>;
}
export async function GET(request:NextRequest){
  try{
    const c=await cloudContext();
    const osId=String(request.nextUrl.searchParams.get("osId")||"").slice(0,120);
    if(!osId)throw new CloudError("Informe a OS.");
    await checkOs(c,osId);
    await checkUploadPermission(c);
    const {data,error}=await cloudScope(cloudDb().from("agrodoc_cloud_files")
      .select("id,os_id,original_name,size_bytes,mime_type,sha256,status,created_at"),c)
      .eq("os_id",osId).eq("status","pending").order("created_at",{ascending:false}).limit(20);
    if(error)throw error;
    return NextResponse.json({ok:true,pending:(data||[]).map((item:any)=>({
      id:item.id,osId:item.os_id,name:item.original_name,size:item.size_bytes,
      mimeType:item.mime_type,sha256:item.sha256,createdAt:item.created_at
    }))});
  }catch(error){return responseError(error);}
}
export async function POST(request:NextRequest) {
  try {
    const c=await cloudContext();
    await checkUploadPermission(c);
    const body=await request.json().catch(()=>({})) as Input;
    if(body.action==="restart"){
      const doc=await fetchRecord(c,String(body.documentId||""));
      await checkOs(c,doc.os_id);
      if(doc.status!=="pending")throw new CloudError("Esta tentativa não está pendente.",409);
      const {data:restarted,error}=await cloudScope(cloudDb().from("agrodoc_cloud_files").update({
        status:"failed",upload_session_encrypted:null,
        last_error:"Sessão de envio expirada; substituída por nova tentativa.",
        updated_at:new Date().toISOString()
      }),c).eq("id",doc.id).eq("status","pending").select("id").maybeSingle();
      if(error)throw error;
      if(!restarted)throw new CloudError("O estado do envio mudou. Consulte novamente.",409);
      await cloudEvent(c,"upload_session_restarted",doc.id);
      return NextResponse.json({ok:true,restarted:true});
    }
    if(body.action==="complete"){
      const doc=await fetchRecord(c,String(body.documentId||""));
      await checkOs(c,doc.os_id);
      if(doc.status==="synced")return NextResponse.json({ok:true,id:doc.id,status:"synced",duplicate:true});
      if(doc.status!=="pending")throw new CloudError("Somente envios pendentes podem ser confirmados.",409);
      if(!/^[a-f0-9]{64}$/i.test(String(doc.sha256||"")))throw new CloudError("Envio antigo sem SHA-256. Reinicie com o arquivo original.",409);
      const {token}=await googleAccessToken(c);
      const expectedId=doc.id;
      // Busca por appProperties para impedir que um ID de arquivo de outro usuário seja confirmado.
      const q="appProperties has { key='agrodocUploadId' and value='"+expectedId+"' } and trashed=false";
      const r=await driveCall(token,"files?fields=files(id,name,size,parents,md5Checksum,sha256Checksum,appProperties)&q="+encodeURIComponent(q));
      const data=await r.json() as {files?:Array<Record<string,any>>};
      const file=(data.files||[]).find((f)=>f.appProperties?.agrodocOwnerId===c.owner_id &&
        f.appProperties?.agrodocOsId===doc.os_id &&
        String(f.size)===String(doc.size_bytes)&&f.parents?.includes(doc.provider_folder_id));
      if(!file)throw new CloudError("Arquivo ainda não foi confirmado no Drive, ou seus metadados não conferem.",409);
      if(doc.sha256 && String(file.sha256Checksum||"").toLowerCase()!==String(doc.sha256).toLowerCase())
        throw new CloudError("O conteúdo recebido no Drive não confere com o SHA-256 do arquivo original.",409);
      const geometry=/\.(kml|kmz)$/i.test(String(doc.original_name)) || ["application/vnd.google-earth.kml+xml","application/vnd.google-earth.kmz"].includes(doc.mime_type);
      if(geometry){
        if(doc.category!=="mapa_aplicacao"||Number(doc.size_bytes)>10*1024*1024)throw new CloudError("Mapa KML/KMZ inválido.",422);
        const response=await driveCall(token,"files/"+encodeURIComponent(file.id)+"?alt=media");
        const bytes=Buffer.from(await response.arrayBuffer());
        if(bytes.length!==Number(doc.size_bytes)||createHash("sha256").update(bytes).digest("hex")!==String(doc.sha256).toLowerCase())
          throw new CloudError("Conteúdo do mapa divergente.",409);
        const valid=await validateMapEvidenceFile(String(doc.original_name),bytes).catch(()=>null);
        if(!valid)throw new CloudError("Geometria KML/KMZ inválida.",422);
      }
      const {data:confirmed,error}=await cloudScope(cloudDb().from("agrodoc_cloud_files").update({
        provider_file_id:file.id,provider_md5:file.md5Checksum||null,status:"synced",
        upload_session_encrypted:null,last_error:null,completed_at:new Date().toISOString(),updated_at:new Date().toISOString()
      }),c).eq("id",doc.id).eq("status","pending").select("id").maybeSingle();
      if(error)throw error;
      if(!confirmed)throw new CloudError("O estado do envio mudou. Consulte novamente.",409);
      await cloudEvent(c,"upload_complete",doc.id,{providerFileId:file.id,bytes:doc.size_bytes});
      return NextResponse.json({ok:true,id:doc.id,status:"synced"});
    }
    if(body.action!=="start")throw new CloudError("Ação de upload inválida.");
    const osId=String(body.osId||"").trim().slice(0,120);
    const category=String(body.category||"");
    const name=String(body.name||"");
    const mimeType=String(body.mimeType||"");
    const size=Number(body.size);
    const sha=String(body.sha256||"").toLowerCase();
    const fingerprint=String(body.fingerprint||"").toLowerCase();
    if(!osId||!TYPES[category]||!name||name.length>240||!MIME[mimeType])throw new CloudError("OS, categoria ou formato de arquivo inválido.");
    if(!Number.isSafeInteger(size)||size<1||size>2*1024*1024*1024)throw new CloudError("Arquivo excede o limite de 2 GB por envio.");
    if(!/^[a-f0-9]{64}$/.test(sha))throw new CloudError("Hash SHA-256 obrigatório e inválido.");
    const geometry=/\.(kml|kmz)$/i.test(name)||["application/vnd.google-earth.kml+xml","application/vnd.google-earth.kmz"].includes(mimeType);
    if(geometry && (category!=="mapa_aplicacao"||size>10*1024*1024))throw new CloudError("KML/KMZ exige categoria Mapa e arquivo de até 10 MB.");
    if(fingerprint && !/^[a-f0-9]{64}$/.test(fingerprint))throw new CloudError("Identificador de tentativa inválido.");
    const os=await checkOs(c,osId);
    const db=cloudDb();
    // A mesma OS, categoria e hash não deve criar duplicatas por repetição de envio.
    if(sha){
      const {data:duplicates,error:e}=await cloudScope(db.from("agrodoc_cloud_files").select("id,status"),c)
                .eq("os_id",osId).eq("category",category)
        .eq("sha256",sha)
        .in("status",["pending","synced"]).limit(1);
      if(e)throw e;
      if(duplicates?.length)return NextResponse.json({
        ok:true,duplicate:true,id:duplicates[0].id,status:duplicates[0].status
      });
    }
    const {token,connection}=await googleAccessToken(c);
    const propertyId=String(os.data.fazendaId||os.data.propriedadeId||"nao-informada").slice(0,120);
    const propertyName=String(os.data.fazendaNome||os.data.propriedadeNome||"Propriedade").slice(0,120);
    const folderId=await driveOperationFolder(c,token,osId,propertyId,propertyName,TYPES[category],connection.account_subject||"");
    const docId=crypto.randomUUID();
    const now=new Date().toISOString();
    const {error:insertionError}=await db.from("agrodoc_cloud_files").insert({
      id:docId,owner_type:c.owner_type,owner_id:c.owner_id,provider:"google_drive",
      os_id:osId,property_id:propertyId,category,original_name:name,mime_type:mimeType,
      size_bytes:size,sha256:sha||null,client_fingerprint:fingerprint||null,provider_folder_id:folderId,uploaded_by:c.user_id,
      status:"pending",attempts:1,created_at:now,updated_at:now
    });
    if(insertionError) {
      if(insertionError.code==="23505")throw new CloudError("Arquivo com o mesmo conteúdo já está em envio nesta OS.",409);
      throw insertionError;
    }
    try{
      const initiate=await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,md5Checksum,parents,appProperties",{
        method:"POST",cache:"no-store",
        headers:{
          "Authorization":"Bearer "+token,"Content-Type":"application/json; charset=UTF-8",
          "X-Upload-Content-Type":mimeType,"X-Upload-Content-Length":String(size)
        },
        body:JSON.stringify({
          name:safeCloudName(name),mimeType,parents:[folderId],
          appProperties:{agrodocUploadId:docId,agrodocOwnerId:c.owner_id,agrodocOsId:osId}
        })
      });
      const sessionUrl=initiate.headers.get("location");
      if(!initiate.ok||!sessionUrl||!sessionUrl.startsWith("https://www.googleapis.com/"))
        throw new CloudError("Drive não iniciou sessão retomável ("+initiate.status+").",502);
      const {error:saveError}=await cloudScope(db.from("agrodoc_cloud_files").update({
        upload_session_encrypted:encryptCloud(sessionUrl),updated_at:new Date().toISOString()
      }),c).eq("id",docId);
      if(saveError)throw saveError;
      await cloudEvent(c,"upload_started",docId,{category,bytes:size});
      return NextResponse.json({ok:true,id:docId,status:"pending"});
    }catch(error){
      await cloudScope(db.from("agrodoc_cloud_files").update({
        status:"failed",last_error:"Falha ao iniciar upload resumable",updated_at:new Date().toISOString()
      }),c).eq("id",docId);
      throw error;
    }
  }catch(error){return responseError(error);}
}

// Relay bounded binary chunks through the authenticated same-origin endpoint.
// Google resumable URLs never need to be handled by the new browser client.
export async function PUT(request:NextRequest) {
  try {
    const c=await cloudContext();
    await checkUploadPermission(c);
    const documentId=String(request.headers.get("x-agrodoc-document-id")||"");
    if(!/^[0-9a-f-]{36}$/i.test(documentId))throw new CloudError("Identificador de envio inválido.");
    const doc=await fetchRecord(c,documentId);
    await checkOs(c,doc.os_id);
    const total=Number(doc.size_bytes);
    if(!Number.isSafeInteger(total)||total<1)throw new CloudError("Tamanho do documento inválido.");
    if(doc.status==="synced")return NextResponse.json({ok:true,position:total});
    if(doc.status!=="pending"||!doc.upload_session_encrypted)return NextResponse.json({ok:true,expired:true});
    const connection=await cloudConnection(c);
    if(connection?.status!=="connected"||!connection.account_subject)throw new CloudError("Google Drive desconectado. Reconecte a conta original.",409);
    const url=new URL(decryptCloud(doc.upload_session_encrypted));
    if(url.origin!=="https://www.googleapis.com"||!url.pathname.startsWith("/upload/drive/"))throw new CloudError("Sessão Drive inválida.",409);
    const range=request.headers.get("content-range")||"";
    let bytes:ArrayBuffer|undefined;
    if(range!=="bytes */"+total){
      const m=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(range);
      if(!m)throw new CloudError("Faixa de envio inválida.");
      const start=Number(m[1]),end=Number(m[2]),length=end-start+1;
      if(![start,end].every(Number.isSafeInteger)||start<0||end>=total||Number(m[3])!==total||length<1||length>1024*1024||(end+1<total&&length%(256*1024)!==0))throw new CloudError("Bloco de envio inválido.");
      const declared=request.headers.get("content-length");
      if(declared!==null&&Number(declared)!==length)throw new CloudError("Tamanho do bloco inválido.");
      bytes=await request.arrayBuffer();
      if(bytes.byteLength!==length)throw new CloudError("Tamanho do bloco não confere.");
    }else if(request.headers.get("content-length") && request.headers.get("content-length")!=="0"){
      throw new CloudError("Consulta de posição não aceita conteúdo.");
    }
    const upstream=await fetch(url,{
      method:"PUT",redirect:"manual",cache:"no-store",
      headers:{"Content-Range":range,"Content-Length":String(bytes?.byteLength||0),...(bytes?{"Content-Type":"application/octet-stream"}:{})},
      body:bytes,signal:AbortSignal.timeout(25000)
    });
    if(upstream.status===308){
      const received=upstream.headers.get("range");
      const m=received&&/^bytes=0-(\d+)$/.exec(received);
      if(received&&!m)throw new CloudError("Faixa retornada pelo Drive inválida.",502);
      const position=m?Number(m[1])+1:0;
      if(!Number.isSafeInteger(position)||position>total)throw new CloudError("Posição retornada pelo Drive inválida.",502);
      return NextResponse.json({ok:true,position});
    }
    if(upstream.ok)return NextResponse.json({ok:true,position:total});
    if([404,410].includes(upstream.status))return NextResponse.json({ok:true,expired:true});
    return NextResponse.json({ok:false,error:"Drive retornou HTTP "+upstream.status},{status:[408,429,500,502,503,504].includes(upstream.status)?503:422});
  } catch(error) { return responseError(error); }
}
