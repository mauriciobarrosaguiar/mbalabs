import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { getSessionProfile } from "@/lib/core-data";
import { canManageDroneGestor } from "@/lib/dronegestor-role";
import { createSupabaseAdminClient } from "@mba-labs/shared/supabase/server";

export type CloudContext = {
  owner_type: "empresa" | "usuario";
  owner_id: string;
  user_id: string;
  can_manage: boolean;
};
export type CloudConnection = {
  id: string; owner_type: string; owner_id: string; provider: string; updated_at?: string;
  account_email: string | null; account_subject: string | null;
  access_token_encrypted: string | null; refresh_token_encrypted: string | null;
  token_expires_at: string | null; root_folder_id: string | null;
  status: string; last_error: string | null; last_tested_at: string | null;
};
export const cloudDb = () => createSupabaseAdminClient() as any;

export class CloudError extends Error {
  status: number; constructor(message: string, status = 400) { super(message); this.status = status; }
}
export async function cloudContext(): Promise<CloudContext> {
  const session = await getSessionProfile();
  if (!session.user || !session.profile) throw new CloudError("Autenticação necessária.", 401);
  if (session.profile.status !== "ativo") throw new CloudError("Conta inativa: acesso bloqueado.", 403);
  const type = String(session.profile.tipo || "").toLowerCase();
  const master = ["super_admin", "admin_master"].includes(type);
  const allowed = (session.appsLiberados || []).some((a) => a.slug === "dronegestor" && a.canAccess);
  if (!master && !allowed) throw new CloudError("Acesso ao AgroDoc não liberado.", 403);
  return {
    owner_type: session.profile.empresa_id ? "empresa" : "usuario",
    owner_id: session.profile.empresa_id || session.profile.id,
    user_id: session.profile.id,
    can_manage: !session.profile.empresa_id || canManageDroneGestor({ tipo: session.profile.tipo, isAdminMaster: master, permissoes: session.permissoes })
  };
}
export function requireCloudManager(context: CloudContext) {
  if (!context.can_manage && context.owner_type !== "usuario") throw new CloudError("Somente a gestão pode alterar a conexão da empresa.", 403);
}
export function cloudScope(query: any, context: CloudContext) {
  return query.eq("owner_type", context.owner_type).eq("owner_id", context.owner_id);
}
export async function cloudConnection(context: CloudContext): Promise<CloudConnection | null> {
  const query = cloudScope(cloudDb().from("agrodoc_cloud_connections").select("*"), context);
  const { data, error } = await query.eq("provider", "google_drive").maybeSingle();
  if (error) throw error;
  return data as CloudConnection | null;
}
function secretKey() {
  const secret = process.env.AGRODOC_CLOUD_ENCRYPTION_KEY;
  if (!secret || secret.length < 32) throw new CloudError("Chave AGRODOC_CLOUD_ENCRYPTION_KEY não configurada.", 503);
  return createHash("sha256").update(secret).digest();
}
export function encryptCloud(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const payload = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), payload].map((part) => part.toString("base64url")).join(".");
}
export function decryptCloud(value: string) {
  const [iv, tag, payload] = value.split(".");
  if (!iv || !tag || !payload) throw new CloudError("Credencial inválida.", 500);
  const cipher = createDecipheriv("aes-256-gcm", secretKey(), Buffer.from(iv, "base64url"));
  cipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([cipher.update(Buffer.from(payload, "base64url")), cipher.final()]).toString("utf8");
}
type GoogleProject = {projectKey:string;projectNumber:string;clientId:string};
type GoogleSettings = GoogleProject & {clientSecret:string;redirectUri:string};
// Project assignment is trusted server-side metadata; never take it from a URL,
// request body, login_hint, or an unverified identity token.
export async function googleSettings(context:CloudContext):Promise<GoogleSettings> {
  const project=await oauthFenceRpc("agrodoc_oauth_v2_project",{p_owner_type:context.owner_type,p_owner:context.owner_id}) as GoogleProject|null;
  if(!project||typeof project.projectKey!=="string"||!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(project.projectKey)
      ||typeof project.projectNumber!=="string"||!/^\d+$/.test(project.projectNumber)||typeof project.clientId!=="string"||!project.clientId)
    throw new CloudError("Projeto Google exclusivo ainda não provisionado para este cadastro. Contate o suporte.",503);
  let clientId:string|undefined,clientSecret:string|undefined;
  if(project.projectKey==="legacy"){
    clientId=process.env.AGRODOC_GOOGLE_CLIENT_ID;
    clientSecret=process.env.AGRODOC_GOOGLE_CLIENT_SECRET;
  }else{
    let registry:Record<string,unknown>;
    try{
      registry=JSON.parse(process.env.AGRODOC_GOOGLE_PROJECTS_JSON||"{}");
      if(!registry||typeof registry!=="object"||Array.isArray(registry))throw new Error();
    }catch{throw new CloudError("Configuração de projetos Google indisponível.",503);}
    const entry=Object.hasOwn(registry,project.projectKey)?registry[project.projectKey]:null;
    if(!entry||typeof entry!=="object"||Array.isArray(entry))throw new CloudError("Projeto Google ainda não configurado para este cadastro.",503);
    const config=entry as Partial<GoogleSettings>;
    if(config.projectNumber!==project.projectNumber)throw new CloudError("Metadados do projeto Google não conferem.",503);
    clientId=config.clientId;clientSecret=config.clientSecret;
  }
  const redirectUri=process.env.AGRODOC_GOOGLE_REDIRECT_URI;
  if(typeof clientId!=="string"||!clientId||clientId!==project.clientId||typeof clientSecret!=="string"||!clientSecret
      ||!redirectUri||!redirectUri.startsWith("https://")||!process.env.AGRODOC_CLOUD_ENCRYPTION_KEY)
    throw new CloudError("Credenciais do projeto Google não configuradas ou incompatíveis.",503);
  return {...project,clientId,clientSecret,redirectUri};
}
export async function googleProjectConfigured(context:CloudContext):Promise<boolean> {
  try{await googleSettings(context);return true;}catch{return false;}
}
class GoogleTokenRejected extends CloudError {}
async function googleTokens(config:GoogleSettings,values: Record<string,string>) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...values, client_id: config.clientId, client_secret: config.clientSecret })
  });
  const result = await response.json().catch(() => ({})) as Record<string,any>;
  if (!response.ok || !result.access_token) {
    if (response.status === 400 && values.grant_type === "refresh_token" && result.error === "invalid_grant")
      throw new GoogleTokenRejected("A autorização Google expirou ou foi revogada. Reconecte a conta original para renovar a permissão.", 401);
    if ([400,401].includes(response.status) && ["invalid_grant","invalid_client","invalid_request","unauthorized_client","unsupported_grant_type","invalid_scope"].includes(String(result.error)))
      throw new GoogleTokenRejected("Autorização Google recusada. Revise consentimento e credenciais.", 401);
    throw new CloudError("Autorização Google não concluída. Revise consentimento e credenciais.", 502);
  }
  return result;
}
// No fallback to an unfenced token writer when the proposal schema is missing.
export async function oauthFenceRpc(name:string,args:Record<string,unknown>={}) {
  const {data,error}=await cloudDb().rpc(name,args);
  if(error)throw new CloudError("Controle de segurança OAuth indisponível. Tente novamente ou contate o suporte.",503);
  return data;
}
export async function oauthConsentEpoch(context:CloudContext,projectKey:string):Promise<string> {
  const epoch=await oauthFenceRpc("agrodoc_oauth_v2_epoch",{p_owner_type:context.owner_type,p_owner:context.owner_id,p_project:projectKey});
  if(typeof epoch!=="string"||!/^[0-9]+$/.test(epoch))throw new CloudError("Nova autorização temporariamente indisponível. As conexões existentes de outras contas continuam utilizáveis.",409);
  return epoch;
}
export async function cloudRevocationPending(context:CloudContext):Promise<boolean> {
  const {data,error}=await cloudScope(cloudDb().from("agrodoc_oauth_operations").select("id"),context).eq("kind","revoke").limit(1);
  if(error)throw new CloudError("Controle de segurança OAuth indisponível.",503);
  return Boolean(data?.length);
}
export async function assertCloudUsable(context:CloudContext) {
  if(await cloudRevocationPending(context))throw new CloudError("Desconexão Google em verificação. Nenhum novo acesso será iniciado.",409);
}
export async function googleTokenOperation<T>(context:CloudContext,
  kind:"exchange"|"refresh", guard:{epoch?:string;projectKey?:string;connection?:CloudConnection},
  values:Record<string,string>, consume:(tokens:Record<string,any>,operation:string)=>Promise<T>):Promise<T> {
  const config=await googleSettings(context); // Validate trusted project and config before remote work.
  if(kind==="exchange"&&guard.projectKey!==config.projectKey)throw new CloudError("Sessão OAuth antiga ou projeto incompatível. Inicie novamente a autorização.",409);
  const id=randomUUID();
  const connection=guard.connection;
  if(kind==="exchange"&&(typeof guard.epoch!=="string"||!/^[0-9]+$/.test(guard.epoch)))
    throw new CloudError("Sessão OAuth antiga. Inicie novamente a autorização.",409);
  if(kind==="refresh"&&(!connection?.updated_at||!connection.account_subject))throw new CloudError("Versão da conexão indisponível.",409);
  if(await oauthFenceRpc("agrodoc_oauth_v2_claim",{p_id:id,p_kind:kind,p_owner_type:context.owner_type,p_owner:context.owner_id,
    p_project:config.projectKey,p_epoch:guard.epoch??null,p_connection:connection?.id??null,p_version:connection?.updated_at??null})!==true)
    throw new CloudError("Operação OAuth concorrente ou sessão antiga. Atualize e tente novamente.",409);
  let observed=false,committed=false;
  try {
    if(await oauthFenceRpc("agrodoc_oauth_v2_sent",{p_id:id})!==true)throw new CloudError("Reserva OAuth alterada.",409);
    let tokens:Record<string,any>;
    try {tokens=await googleTokens(config,values);}
    catch(error){
      if(error instanceof GoogleTokenRejected){
        observed=await oauthFenceRpc("agrodoc_oauth_v2_observed",{p_id:id})===true;
      }
      throw error;
    }
    observed=await oauthFenceRpc("agrodoc_oauth_v2_observed",{p_id:id})===true;
    if(!observed)throw new CloudError("Resposta OAuth não registrada. Operação reservada.",503);
    const result=await consume(tokens,id);
    committed=true;
    return result;
  } finally {
    // Unknown outcome must remain reserved. A late guarded DB write cannot
    // commit after a successful release; both serialize on the epoch row.
    if(observed&&!committed) {
      try {await oauthFenceRpc("agrodoc_oauth_v2_release",{p_id:id});}
      catch { /* Reservation persists for reconciliation; do not retry remote. */ }
    }
  }
}
export async function googleAccessToken(context: CloudContext) {
  await assertCloudUsable(context);
  const connection = await cloudConnection(context);
  if (!connection || connection.status !== "connected") throw new CloudError("Google Drive da empresa não conectado.", 409);
  const expires = new Date(connection.token_expires_at || 0).getTime();
  if (connection.access_token_encrypted && expires > Date.now() + 90000)
    return { token: decryptCloud(connection.access_token_encrypted), connection };
  if (!connection.refresh_token_encrypted) throw new CloudError("Reconecte a conta Google para renovar a permissão.", 401);
  return googleTokenOperation(context,"refresh",{connection},
    {grant_type:"refresh_token",refresh_token:decryptCloud(connection.refresh_token_encrypted)},
    async(refreshed,operation)=>{
      const saved=await oauthFenceRpc("agrodoc_oauth_v2_refresh",{
        p_id:operation,p_access:encryptCloud(String(refreshed.access_token)),
        p_refresh:typeof refreshed.refresh_token==="string"&&refreshed.refresh_token.trim()?encryptCloud(refreshed.refresh_token):null,
        p_expires:new Date(Date.now()+Number(refreshed.expires_in||3600)*1000).toISOString()
      });
      if(saved!==true)throw new CloudError("A conexão mudou durante a renovação. Atualize e tente novamente.",409);
      return {token:String(refreshed.access_token),connection};
    });
}
export async function driveCall(token: string, path: string, init: RequestInit = {}, allowedStatuses: number[] = []) {
  const headers = new Headers(init.headers);
  headers.set("Authorization", "Bearer " + token);
  const response = await fetch("https://www.googleapis.com/drive/v3/" + path, {
    ...init, headers, cache: "no-store"
  });
  if (!response.ok && !allowedStatuses.includes(response.status)) throw new CloudError("Google Drive respondeu com erro HTTP " + response.status + ".", response.status === 401 ? 401 : 502);
  return response;
}
function encodeDriveQuery(value: string) { return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'"); }
export function safeCloudName(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9._ -]/g, "-").trim().slice(0, 120) || "Sem nome";
}
export async function ensureDriveFolder(context: CloudContext, token: string, key: string, name: string, parentId?: string, accountSubject = "") {
  if(!accountSubject)throw new CloudError("Identidade da conta Google ausente. Reconecte a conta.",409);
  const scopeTag=createHash("sha256").update(context.owner_type+":"+context.owner_id).digest("hex").slice(0,24);
  const rootFolder=key==="root";
  if(rootFolder)name="AgroVoo - "+scopeTag;
  key = "account:" + accountSubject + ":scope:" + scopeTag + ":" + key;
  const q = cloudScope(cloudDb().from("agrodoc_cloud_folders").select("provider_folder_id"), context);
  const { data, error } = await q.eq("provider", "google_drive").eq("folder_key", key).maybeSingle();
  if (error) throw error;
  if (data?.provider_folder_id) {
    const id=String(data.provider_folder_id);
    const res=await driveCall(token,"files/"+encodeURIComponent(id)+"?fields=id,trashed,parents,mimeType,appProperties");
    const folder=await res.json() as {trashed?:boolean;parents?:string[];mimeType?:string;appProperties?:Record<string,string>};
    if(!folder.trashed&&folder.mimeType==="application/vnd.google-apps.folder"&&folder.appProperties?.agrovoo_scope===scopeTag&&(!parentId||folder.parents?.includes(parentId)))return id;
    throw new CloudError("Pasta vinculada foi movida ou não pertence a este cadastro. Revise a conexão.",409);
  }
  const query = "name = '" + encodeDriveQuery(name) + "' and mimeType = 'application/vnd.google-apps.folder' and trashed = false" +
    (parentId ? " and '" + encodeDriveQuery(parentId) + "' in parents" : " and 'root' in parents") + " and appProperties has { key=\'agrovoo_scope\' and value=\'"+scopeTag+"\' }";
  const list = await driveCall(token, "files?fields=files(id,name),nextPageToken&pageSize=100&q=" + encodeURIComponent(query));
  const listBody = await list.json() as { files?: Array<{id:string}> };
  let id = listBody.files?.[0]?.id;
  if (!id) {
    const created = await driveCall(token, "files?fields=id", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, appProperties:{agrovoo_scope:scopeTag}, mimeType: "application/vnd.google-apps.folder", ...(parentId ? {parents:[parentId]} : {}) })
    });
    id = (await created.json() as {id:string}).id;
  }
  const { error: writeError } = await cloudDb().from("agrodoc_cloud_folders").upsert({
    owner_type: context.owner_type, owner_id: context.owner_id, provider:"google_drive",
    folder_key:key, provider_folder_id:id
  }, {onConflict:"owner_type,owner_id,provider,folder_key"});
  if (writeError) throw writeError;
  return id!;
}
export async function driveOperationFolder(context: CloudContext, token: string, osId: string, propertyId: string, propertyName: string, category: string, accountSubject = "") {
  const root = await ensureDriveFolder(context, token, "root", "MBA AgroDoc", undefined, accountSubject);
  const year = String(new Date().getFullYear());
  const yearId = await ensureDriveFolder(context, token, "year:" + year, year, root, accountSubject);
  const propertyKey = propertyId || "nao-informada";
  const propertyFolder = await ensureDriveFolder(context, token, "year:"+year+":property:"+propertyKey,
    safeCloudName(propertyName || "Propriedade") + " (" + safeCloudName(propertyKey).slice(0, 20) + ")", yearId, accountSubject);
  const os = await ensureDriveFolder(context, token, "year:"+year+":os:"+osId,
    "OS-" + safeCloudName(osId), propertyFolder, accountSubject);
  return ensureDriveFolder(context, token, "year:"+year+":os:"+osId+":category:"+category, category, os, accountSubject);
}
export async function cloudEvent(context:CloudContext, action:string, fileId?:string, details?:Record<string,unknown>) {
  await cloudDb().from("agrodoc_cloud_events").insert({
    owner_type:context.owner_type, owner_id:context.owner_id, actor_id:context.user_id,
    file_id:fileId || null, action, details:details || {}
  });
}
