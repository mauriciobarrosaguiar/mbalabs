import { oauthRevocationEnabled, OAUTH_TRANSITION_MESSAGE } from "@/lib/agrodoc-oauth-transition";
import { randomUUID } from "node:crypto";
import { revokeGoogleSafely, requestGoogleRevocation } from "@/lib/agrodoc-oauth-revocation";
import { NextResponse } from "next/server";
import { cloudConnection, cloudContext, cloudDb, cloudEvent, cloudScope, CloudError, decryptCloud, driveCall, googleAccessToken, requireCloudManager, oauthFenceRpc, cloudRevocationPending } from "@/lib/agrodoc-cloud";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function failure(error: unknown) {
  const status = error instanceof CloudError ? error.status : 500;
  return NextResponse.json({ok:false,error:error instanceof Error ? error.message : "Falha na central de armazenamento."},{status});
}
export async function GET() {
  try {
    const context = await cloudContext();
    const db = cloudDb();
    let connection;
    try { connection = await cloudConnection(context); }
    catch(error) {
      const code=String((error as {code?:string})?.code||"");
      if(!["42P01","PGRST205"].includes(code))throw error;
      return NextResponse.json({
        ok:true,canManage:context.can_manage,setupRequired:true,oauthConfigured:false,
        google:{status:"disconnected",account:"",lastTestedAt:null,error:"Migração de armazenamento ainda não configurada."},
        dropbox:{status:"unavailable"},
        counts:{synced:0,pending:0,failed:0,partial:false},
        files:[],events:[]
      });
    }
    const revocationPending=await cloudRevocationPending(context);
    if (!context.can_manage) {
      // Pilotos precisam saber apenas se o Drive da empresa esta ativo.
      // A central administrativa e seu historico nunca devem listar
      // dados de OS de outros pilotos.
      return NextResponse.json({
        ok:true,canManage:false,revocationPending,
        oauthConfigured:Boolean(process.env.AGRODOC_GOOGLE_CLIENT_ID && process.env.AGRODOC_GOOGLE_CLIENT_SECRET && process.env.AGRODOC_GOOGLE_REDIRECT_URI && process.env.AGRODOC_CLOUD_ENCRYPTION_KEY),
        google:{status:connection?.status || "disconnected",account:"",lastTestedAt:null,error:null},
        dropbox:{status:"unavailable"},
        counts:{synced:0,pending:0,failed:0,partial:false},
        files:[],events:[]
      });
    }
    const revocation=await oauthFenceRpc("agrodoc_oauth_v2_revocation_status",{p_owner_type:context.owner_type,p_owner:context.owner_id});
    const {data:files,error:filesError} = await cloudScope(
      db.from("agrodoc_cloud_files").select("id,os_id,original_name,size_bytes,status,created_at,last_error,attempts"), context
    ).order("created_at",{ascending:false}).limit(100);
    if (filesError) throw filesError;
    const {data:events,error:eventsError} = await cloudScope(
      db.from("agrodoc_cloud_events").select("action,created_at,file_id,details"),context
    ).order("created_at",{ascending:false}).limit(20);
    if (eventsError) throw eventsError;
    const all = files || [];
    return NextResponse.json({
      ok:true,
      canManage:context.can_manage,
      disconnectAvailable:oauthRevocationEnabled()&&!revocationPending&&!revocation,revocationPending:Boolean(revocation)||revocationPending,revocation,
      oauthConfigured:Boolean(process.env.AGRODOC_GOOGLE_CLIENT_ID && process.env.AGRODOC_GOOGLE_CLIENT_SECRET && process.env.AGRODOC_GOOGLE_REDIRECT_URI && process.env.AGRODOC_CLOUD_ENCRYPTION_KEY),
      google:{
        status:connection?.status || "disconnected", account:connection?.account_email || "",
        lastTestedAt:connection?.last_tested_at || null, error:connection?.last_error || null
      },
      dropbox:{status:"unavailable"},
      counts:{synced:all.filter((a:any)=>a.status==="synced").length,
        pending:all.filter((a:any)=>a.status==="pending").length,
        failed:all.filter((a:any)=>a.status==="failed").length,
        partial:all.length===100},
      files:all,
      events:events || []
    });
  } catch(error) { return failure(error); }
}
// Compare the exact connection snapshot, including nullable credential fields.
type ConnectionSnapshot = NonNullable<Awaited<ReturnType<typeof cloudConnection>>>;
function sameVersionQuery(query:any, connection:ConnectionSnapshot) {
  const version=(connection as ConnectionSnapshot & {updated_at?:string}).updated_at;
  if(!version) throw new CloudError("Versão da conexão indisponível. Atualize e tente novamente.",409);
  let scoped=query.eq("id",connection.id).eq("provider","google_drive").eq("updated_at",version).eq("status",connection.status);
  for(const key of ["account_subject","access_token_encrypted","refresh_token_encrypted","root_folder_id"] as const) {
    const value=connection[key];
    scoped=value===null ? scoped.is(key,null) : scoped.eq(key,value);
  }
  return scoped;
}
async function updateConnectionVersion(context:Awaited<ReturnType<typeof cloudContext>>, connection:ConnectionSnapshot, changes:Record<string,unknown>) {
  const {data,error}=await sameVersionQuery(cloudScope(cloudDb().from("agrodoc_cloud_connections").update(changes),context),connection).select("id").maybeSingle();
  if(error)throw error;
  if(!data)throw new CloudError("A conexão mudou durante a solicitação. Atualize e tente novamente.",409);
}
export async function POST(request:Request) {
  try {
    const context = await cloudContext();
    requireCloudManager(context);
    const body = await request.json().catch(()=>({})) as {action?:string;operationId?:string;mode?:string;confirmLocalOnly?:boolean};
    if (!["test","disconnect","revocation_reconcile"].includes(body.action || "")) throw new CloudError("Ação não permitida.");
    if(body.action==="revocation_reconcile"){
      if(request.headers.get("origin")!==new URL(request.url).origin)
        throw new CloudError("Origem da solicitação inválida.",403);
      if(typeof body.operationId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.operationId)
        ||!["cancel_before_send","finish_acknowledged","quarantine_uncertain"].includes(body.mode||""))
        throw new CloudError("Operação de recuperação inválida.",400);
      if(body.mode==="quarantine_uncertain"&&body.confirmLocalOnly!==true)
        throw new CloudError("Confirme a desconexão apenas local. A revogação remota permanece incerta.",400);
      const phase=await oauthFenceRpc("agrodoc_oauth_v2_reconcile_revoke",{
        p_id:body.operationId,p_actor:context.user_id,p_owner_type:context.owner_type,p_owner:context.owner_id,p_mode:body.mode});
      if(phase==="cancelled")return NextResponse.json({ok:true,message:"Solicitação cancelada antes do envio ao Google."});
      if(phase==="remote_accepted"||phase==="local_quarantined")return NextResponse.json({
        ok:true,revocationPending:true,
        message:phase==="remote_accepted"?"Desconexão local concluída. Google aceitou a revogação; propagação ainda não comprovada."
          :"Desconexão apenas local concluída. A revogação no Google permanece incerta. Identidade reservada."
      },{status:202});
      throw new CloudError("A operação mudou ou não pertence a este cadastro. Atualize a situação.",409);
    }
    if(body.action==="disconnect" && !oauthRevocationEnabled()) throw new CloudError(OAUTH_TRANSITION_MESSAGE,503);
    const connection = await cloudConnection(context);
    if (!connection) throw new CloudError("Conta não conectada.",404);
    if (body.action==="test") {
      const {token}=await googleAccessToken(context);
      // Renewal can replace the access token and update the persisted version.
      const tested=await cloudConnection(context);
      if(!tested || tested.status!=="connected" || !tested.access_token_encrypted || decryptCloud(tested.access_token_encrypted)!==token)
        throw new CloudError("A conexão mudou durante a solicitação. Atualize e tente novamente.",409);
      await driveCall(token,"files/"+encodeURIComponent(tested.root_folder_id || "root")+"?fields=id,name,mimeType");
      const at=new Date().toISOString();
      await updateConnectionVersion(context,tested,{last_error:null,last_tested_at:at,updated_at:at});
      await cloudEvent(context,"connection_test");
      return NextResponse.json({ok:true,message:"Google Drive acessível."});
    }
    // Gate remains false until reconciliation and cutover are separately authorized.
    if(request.headers.get("origin")!==new URL(request.url).origin)
      throw new CloudError("Origem da solicitação inválida.",403);
    if(!connection.updated_at||!connection.account_subject)throw new CloudError("Conexão sem versão ou identidade.",409);
    const result=await revokeGoogleSafely({
      reserve:(id,s)=>oauthFenceRpc("agrodoc_oauth_v2_claim",{p_id:id,p_kind:"revoke",p_owner_type:s.ownerType,p_owner:s.ownerId,p_connection:s.connectionId,p_version:s.version}),
      readReservedRefreshToken:async(id,s)=>{
        const {data:reserved,error}=await cloudDb().from("agrodoc_oauth_operations").select("id")
          .eq("id",id).eq("kind","revoke").eq("phase","reserved").eq("owner_type",s.ownerType).eq("owner_id",s.ownerId).eq("connection_id",s.connectionId).eq("connection_version",s.version).maybeSingle();
        if(error)throw error;
        if(!reserved)return null;
        const row=await cloudConnection(context);
        if(!row||row.id!==s.connectionId||row.updated_at!==s.version||!row.refresh_token_encrypted)return null;
        return decryptCloud(row.refresh_token_encrypted);
      },
      markSent:id=>oauthFenceRpc("agrodoc_oauth_v2_sent",{p_id:id}),
      releaseBeforeSend:id=>oauthFenceRpc("agrodoc_oauth_v2_release",{p_id:id}),
      recordAccepted:async(id,actor)=>{
        const scope={p_id:id,p_actor:actor,p_owner_type:context.owner_type,p_owner:context.owner_id};
        // Two durable transactions: a crash after recording HTTP 200 is recoverable
        // without another Google request. Only the originating server attests HTTP 200.
        if(await oauthFenceRpc("agrodoc_oauth_v2_ack_revoke",scope)!==true)return false;
        return await oauthFenceRpc("agrodoc_oauth_v2_reconcile_revoke",{...scope,p_mode:"finish_acknowledged"})==="remote_accepted";
      }
    },{ownerType:context.owner_type,ownerId:context.owner_id,connectionId:connection.id,version:connection.updated_at,actorId:context.user_id},randomUUID(),requestGoogleRevocation);
    if(result.state==="blocked")throw new CloudError("Desconexão bloqueada por envio pendente, operação concorrente ou vínculo alterado.",409);
    return NextResponse.json({ok:false,revocationPending:true,error:result.state==="uncertain"
      ?"Revogação em verificação. Não repita a solicitação."
      :"Google aceitou a revogação; confirmação de propagação pendente. Documentos preservados."},{status:202});
  }catch(error){return failure(error);}
}
