import { hasNonPlaceholderAnacId, isExplicitHomologationPlaceholder } from "@/lib/dronegestor-document-checks";
import { agrovooSafetyChecklistReady } from "@/lib/agrovoo-preflight-rules";
import { hasDroneCoordinates } from "@/lib/dronegestor-coordinates";
import { NextRequest, NextResponse } from "next/server";
import { dronePilotPlanningIssue } from "@/lib/dronegestor-planning";
import { partialExecutionSummary } from "@/lib/dronegestor-partial";
import { getSessionProfile } from "@/lib/core-data";
import { canManageDroneGestor, droneGestorRole } from "@/lib/dronegestor-role";
import { createSupabaseAdminClient } from "@mba-labs/shared/supabase/server";

export const dynamic = "force-dynamic";

const ACTIONS = { cliente: "cadastro_cliente", fazenda: "cadastro_fazenda", talhao: "cadastro_talhao", os: "ordem_servico" } as const;
const OS_EVENT_ACTION = "ordem_servico_evento";
const PILOT_ACTION = "piloto_operacional_v1";
const EQUIPMENT_ACTION = "cadastro_equipamento";
const SARPAS_ACTION = "sarpas_operacao_v1";
const CONFIG_ACTION = "configuracao_empresa_v1";
type ResourceType = keyof typeof ACTIONS;
type ApiContext = { usuarioId: string; usuarioNome: string; usuarioTipo: string; empresaId: string | null; canManage: boolean };
const OS_STATUSES = ["aberta", "em_preparacao", "em_execucao", "suspensa", "campo_concluido", "concluida", "cancelada"] as const;

function normalizeType(value: string) { return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replaceAll(" ", "_"); }
function isResourceType(value: string | null): value is ResourceType { return value === "cliente" || value === "fazenda" || value === "talhao" || value === "os"; }
function cleanText(value: unknown, max = 180) { return typeof value === "string" ? value.trim().slice(0, max) : ""; }
function cleanNumber(value: unknown) { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : 0; }
function objectValue(value: unknown): Record<string, any> { return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {}; }
function allTrue(value: unknown) { const values = Object.values(objectValue(value)); return values.length > 0 && values.every((item) => item === true); }
function normalizeOsStatus(value: unknown) { const raw = cleanText(value, 30); return raw === "preparacao" ? "em_preparacao" : raw; }
function uiOsStatus(value: unknown) { const status = normalizeOsStatus(value); return status === "em_preparacao" ? "preparacao" : status; }

function cleanData(type: ResourceType, value: unknown) {
  const s = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  if (type === "cliente") return { nome: cleanText(s.nome), cpfCnpj: cleanText(s.cpfCnpj, 30), telefone: cleanText(s.telefone, 40), email: cleanText(s.email, 120), observacoes: cleanText(s.observacoes, 500) };
  if (type === "fazenda") return { clienteId: cleanText(s.clienteId, 80), nome: cleanText(s.nome), municipio: cleanText(s.municipio, 120), uf: cleanText(s.uf, 2).toUpperCase(), endereco: cleanText(s.endereco, 240), latitude: cleanNumber(s.latitude), longitude: cleanNumber(s.longitude), observacoes: cleanText(s.observacoes, 500) };
  if (type === "talhao") return { fazendaId: cleanText(s.fazendaId, 80), nome: cleanText(s.nome), areaHa: cleanNumber(s.areaHa), culturaPadrao: cleanText(s.culturaPadrao, 120), latitude: cleanNumber(s.latitude), longitude: cleanNumber(s.longitude), observacoes: cleanText(s.observacoes, 500) };
  const status = normalizeOsStatus(s.status);
  return { numero: cleanText(s.numero, 60), clienteId: cleanText(s.clienteId, 80), fazendaId: cleanText(s.fazendaId, 80), talhaoId: cleanText(s.talhaoId, 80), cultura: cleanText(s.cultura, 120), alvo: cleanText(s.alvo, 160), areaHa: cleanNumber(s.areaHa), dataPrevista: cleanText(s.dataPrevista, 30), status: OS_STATUSES.includes(status as any) ? status : "aberta", observacoes: cleanText(s.observacoes, 800), motivoCancelamento: cleanText(s.motivoCancelamento, 800), pilotoResponsavelId: cleanText(s.pilotoResponsavelId, 80), pilotoResponsavelNome: cleanText(s.pilotoResponsavelNome, 180), preparadaEm: cleanText(s.preparadaEm, 40), iniciadaEm: cleanText(s.iniciadaEm, 40), suspensaEm: cleanText(s.suspensaEm, 40), finalizadaEm: cleanText(s.finalizadaEm, 40) };
}
function validateRequired(type: ResourceType, data: Record<string, unknown>) {
  if (type === "cliente" && !data.nome) throw new Error("Informe o nome do cliente.");
  if (type === "fazenda" && (!data.clienteId || !data.nome || !data.municipio || !data.uf)) throw new Error("Informe cliente, fazenda, município e UF.");
  if (type === "talhao" && (!data.fazendaId || !data.nome || cleanNumber(data.areaHa) <= 0)) throw new Error("Informe fazenda, nome do talhão e área maior que zero.");
  if (type === "os" && (!data.clienteId || !data.fazendaId || !data.talhaoId || cleanNumber(data.areaHa) <= 0)) throw new Error("Informe cliente, fazenda, talhão e área da ordem de serviço.");
}
async function getContext(): Promise<{ current: ApiContext | null; response: NextResponse | null }> {
  const context = await getSessionProfile();
  if (!context.user || !context.profile) return { current: null, response: NextResponse.json({ ok: false, error: "Autenticação necessária." }, { status: 401 }) };
  if (context.profile.status !== "ativo") return { current: null, response: NextResponse.json({ ok: false, error: "Conta inativa: acesso bloqueado." }, { status: 403 }) };
  const admin = ["super_admin", "admin_master"].includes(normalizeType(context.profile.tipo));
  const allowed = (context.appsLiberados ?? []).some((app) => app.slug === "dronegestor" && app.canAccess);
  if (!admin && !allowed) return { current: null, response: NextResponse.json({ ok: false, error: "Acesso ao DroneGestor não liberado." }, { status: 403 }) };
  const roleInput = { tipo: context.profile.tipo, isAdminMaster: admin, permissoes: context.permissoes };
  return { current: { usuarioId: context.profile.id, usuarioNome: context.profile.nome || "Piloto", usuarioTipo: droneGestorRole(roleInput), empresaId: context.profile.empresa_id, canManage: canManageDroneGestor(roleInput) }, response: null };
}
function scopeQuery(query: any, current: ApiContext) { return current.empresaId ? query.eq("empresa_id", current.empresaId) : query.eq("usuario_id", current.usuarioId); }
async function findEntity(admin: any, current: ApiContext, type: ResourceType, entityId: string) { let query = admin.from("core_logs").select("id,detalhes,created_at").eq("app_slug", "dronegestor").eq("acao", ACTIONS[type]).contains("detalhes", { entityId }).limit(1); query = scopeQuery(query, current); const { data, error } = await query.maybeSingle(); if (error) throw error; if (!data || data.detalhes?.ativo === false) return null; return data; }
class RegistryRelationNotFound extends Error {}
async function requireRelations(admin: any, current: ApiContext, type: ResourceType, data: Record<string, unknown>) { if (type === "fazenda") { if (!await findEntity(admin, current, "cliente", cleanText(data.clienteId, 80))) throw new RegistryRelationNotFound("O cliente selecionado não existe ou está inativo."); return; } if (type === "talhao") { if (!await findEntity(admin, current, "fazenda", cleanText(data.fazendaId, 80))) throw new RegistryRelationNotFound("A fazenda selecionada não existe ou está inativa."); return; } if (type === "os") { const cliente = await findEntity(admin, current, "cliente", cleanText(data.clienteId, 80)); const fazenda = await findEntity(admin, current, "fazenda", cleanText(data.fazendaId, 80)); const talhao = await findEntity(admin, current, "talhao", cleanText(data.talhaoId, 80)); if (!cliente || !fazenda || !talhao) throw new RegistryRelationNotFound("Cliente, fazenda e talhão precisam estar ativos."); if (fazenda.detalhes?.data?.clienteId !== data.clienteId) throw new Error("A fazenda não pertence ao cliente informado."); if (talhao.detalhes?.data?.fazendaId !== data.fazendaId) throw new Error("O talhão não pertence à fazenda informada."); } }
async function hasDependency(admin: any, current: ApiContext, action: string, dataPatch: Record<string, unknown>) { let query = admin.from("core_logs").select("id,detalhes").eq("app_slug", "dronegestor").eq("acao", action).contains("detalhes", { ativo: true, data: dataPatch }).limit(1); query = scopeQuery(query, current); const { data, error } = await query.maybeSingle(); if (error) throw error; return Boolean(data); }
async function hasActiveOsForTalhao(admin: any, current: ApiContext, talhaoId: string) { let query = admin.from("core_logs").select("id,detalhes").eq("app_slug", "dronegestor").eq("acao", ACTIONS.os).contains("detalhes", { ativo: true, data: { talhaoId } }).limit(500); query = scopeQuery(query, current); const { data, error } = await query; if (error) throw error; return (data ?? []).some((row: any) => ["aberta", "em_preparacao", "preparacao", "em_execucao", "suspensa", "campo_concluido"].includes(row.detalhes?.data?.status || "aberta")); }
async function logOsEvent(admin: any, current: ApiContext, osId: string, evento: string, extra: Record<string, unknown> = {}) { await admin.from("core_logs").insert({ empresa_id: current.empresaId, usuario_id: current.usuarioId, app_slug: "dronegestor", acao: OS_EVENT_ACTION, detalhes: { osId, evento, at: new Date().toISOString(), usuarioId: current.usuarioId, usuarioNome: current.usuarioNome, ...extra } }); }
function transitionAllowed(current: string, next: string, canManage: boolean) { if (current === next) return true; if (current === "aberta") return next === "em_preparacao" || (canManage && next === "cancelada"); if (current === "em_preparacao") return next === "em_execucao" || (canManage && (next === "aberta" || next === "cancelada")); if (current === "em_execucao") return next === "suspensa"; if (current === "suspensa") return next === "em_execucao" || (canManage && next === "cancelada"); return false; }
function pilotSafeData(type: ResourceType, data: Record<string, unknown>) { if (type === "cliente") return { nome: data.nome }; if (type === "fazenda") return { clienteId: data.clienteId, nome: data.nome, municipio: data.municipio, uf: data.uf }; if (type === "talhao") return { fazendaId: data.fazendaId, nome: data.nome, areaHa: data.areaHa, culturaPadrao: data.culturaPadrao }; return { missaoPlanejada: data.missaoPlanejada, planejamentoAtualizadoEm: data.planejamentoAtualizadoEm, numero: data.numero, clienteId: data.clienteId, fazendaId: data.fazendaId, talhaoId: data.talhaoId, cultura: data.cultura, alvo: data.alvo, areaHa: data.areaHa, dataPrevista: data.dataPrevista, status: uiOsStatus(data.status), pilotoResponsavelId: data.pilotoResponsavelId, pilotoResponsavelNome: data.pilotoResponsavelNome, preparadaEm: data.preparadaEm, iniciadaEm: data.iniciadaEm, suspensaEm: data.suspensaEm, finalizadaEm: data.finalizadaEm }; }
async function loadEntityMap(admin: any, current: ApiContext, type: "cliente" | "fazenda" | "talhao") { let query = admin.from("core_logs").select("detalhes").eq("app_slug", "dronegestor").eq("acao", ACTIONS[type]).limit(500); query = scopeQuery(query, current); const { data, error } = await query; if (error) throw error; return new Map((data ?? []).filter((row: any) => row.detalhes?.ativo !== false).map((row: any) => [String(row.detalhes?.entityId || ""), row.detalhes?.data ?? {}])); }
async function pilotPermissions(admin: any, current: ApiContext) { if (current.canManage) return null; let query = admin.from("core_logs").select("detalhes").eq("app_slug", "dronegestor").eq("acao", PILOT_ACTION).contains("detalhes", { usuarioId: current.usuarioId, ativo: true }).limit(1); query = scopeQuery(query, current); const { data, error } = await query.maybeSingle(); if (error) throw error; return data?.detalhes?.permissoes ?? null; }
async function requireAssignablePilot(admin: any, current: ApiContext, pilotId: string) {
  if (!pilotId) return;
  if (!current.empresaId) {
    if (pilotId !== current.usuarioId) throw new Error("Vincule a operação ao usuário responsável.");
    return;
  }
  const { data, error } = await admin.from("core_usuarios").select("id,status,empresa_id").eq("id", pilotId).eq("empresa_id", current.empresaId).eq("status", "ativo").limit(1).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("O piloto selecionado não possui usuário ativo nesta empresa.");
  // Solo: allow an already authorized manager to assign their own active user,
  // not another person. Company membership was verified above.
  if (current.canManage && pilotId === current.usuarioId && ["admin_empresa","gestor_operacional"].includes(current.usuarioTipo)) {
    let profileQuery = admin.from("core_logs").select("detalhes").eq("app_slug","dronegestor").eq("acao","perfil_operacional_v1").order("created_at",{ascending:false}).limit(1);
    profileQuery=scopeQuery(profileQuery,current);
    const profile=await profileQuery.maybeSingle();
    if(profile.error) throw profile.error;
    if(profile.data?.detalhes?.profile?.modoOperacao==="solo") return;
  }
  let pilotQuery = admin.from("core_logs").select("id,detalhes").eq("app_slug", "dronegestor").eq("acao", PILOT_ACTION).contains("detalhes", { usuarioId: pilotId, ativo: true }).limit(1);
  pilotQuery = scopeQuery(pilotQuery, current);
  const pilot = await pilotQuery.maybeSingle();
  if (pilot.error) throw pilot.error;
  if (!pilot.data||pilot.data.detalhes?.permissoes?.executarOs!==true) throw new Error("Cadastre, vincule e autorize este piloto para executar OS antes de atribuir.");
}

class StartPreflightRejected extends Error {}

async function requireStartPreflight(admin: any, current: ApiContext, osId: string, osData: Record<string, unknown>, source: unknown) {
  const snapshot = objectValue(source);
  const mission = objectValue(snapshot.mission);
  if (!Object.keys(snapshot).length) throw new Error("Confira os 7 indicadores antes de iniciar a operação.");
  if (cleanText(mission.ordemServicoId, 120) !== osId) throw new Error("Os dados preparados não pertencem a esta OS. Abra a OS novamente.");
  const assigned = cleanText(osData.pilotoResponsavelId, 80);
  if (!assigned) throw new Error("Defina o piloto responsável antes de iniciar.");
  if (assigned !== current.usuarioId) throw new Error(`Esta OS está atribuída a ${cleanText(osData.pilotoResponsavelNome) || "outro piloto"}.`);

  const products = Array.isArray(mission.produtos) ? mission.produtos : [];
  if (!cleanText(mission.tipoAtividade) || !cleanText(mission.cultura) || !cleanText(mission.alvo) || cleanNumber(mission.area) <= 0)
    throw new Error("Complete atividade, cultura, alvo e área da missão.");
  if (cleanNumber(osData.areaHa) > 0 && Math.abs(cleanNumber(osData.areaHa) - cleanNumber(mission.area)) > 0.01)
    throw new Error("A área preparada não corresponde à área desta OS. Abra a OS novamente.");
  if (![mission.volume, mission.tanque, mission.faixa, mission.velocidadeKmh, mission.alturaM].every((value) => cleanNumber(value) > 0))
    throw new Error("Complete volume, tanque, faixa, velocidade e altura.");
  if (!cleanText(mission.pontaModelo || mission.pontaPulverizacao)) throw new Error("Informe o bico ou atomizador usado.");
  if (!products.length || !products.every((item) => cleanText(objectValue(item).nome) && cleanNumber(objectValue(item).dose) > 0 && cleanText(objectValue(item).unidade)))
    throw new Error("Complete produto, dose e unidade antes de iniciar.");

  const equipmentId = cleanText(mission.equipamentoId, 120);
  if (!equipmentId) throw new Error("Selecione um drone cadastrado.");
  let equipmentQuery = admin.from("core_logs").select("detalhes").eq("app_slug", "dronegestor").eq("acao", EQUIPMENT_ACTION).contains("detalhes", { entityId: equipmentId }).limit(1);
  equipmentQuery = scopeQuery(equipmentQuery, current);
  const equipmentResult = await equipmentQuery.maybeSingle();
  if (equipmentResult.error) throw equipmentResult.error;
  const equipment = objectValue(equipmentResult.data?.detalhes);
  const equipmentData = objectValue(equipment.data);
  if (!equipmentResult.data || equipment.ativo === false) throw new Error("O drone selecionado não está ativo nesta empresa.");
  if (!cleanText(mission.drone) || isExplicitHomologationPlaceholder(mission.drone) ||
      !hasNonPlaceholderAnacId(mission.registroAnac || mission.identificacaoAnac) ||
      !hasNonPlaceholderAnacId(equipmentData.registroAnac))
    throw new StartPreflightRejected("Selecione um drone cadastrado e informe sua identificação ANAC real. Dados fictícios de homologação não liberam o pré-voo.");
  if (cleanText(mission.registroAnac || mission.identificacaoAnac) !== cleanText(equipmentData.registroAnac))
    throw new Error("A identificação ANAC não corresponde ao drone selecionado. Selecione o drone novamente.");
  if (cleanNumber(mission.tanque) > cleanNumber(equipmentData.tanqueL) + 0.01)
    throw new Error(`O tanque informado ultrapassa a capacidade cadastrada de ${cleanNumber(equipmentData.tanqueL)} L.`);

  let configQuery = admin.from("core_logs").select("detalhes").eq("app_slug", "dronegestor").eq("acao", CONFIG_ACTION).order("created_at", { ascending: false }).limit(1);
  configQuery = scopeQuery(configQuery, current);
  const configResult = await configQuery.maybeSingle();
  if (configResult.error) throw configResult.error;
  const settings = objectValue(configResult.data?.detalhes?.settings);
  const margin = cleanNumber(settings.margemPreventiva) || 90;
  if (mission.semAreaSensivel !== true && cleanNumber(mission.distanciaSensivel) <= 0) throw new Error("Informe a distância da área sensível ou confirme que não há área sensível identificada.");
  if (settings.bloquearMargemPreventiva !== false && mission.semAreaSensivel !== true && cleanNumber(mission.distanciaSensivel) < margin)
    throw new Error(`A distância informada está dentro da margem preventiva interna de ${margin} m.`);
  if (!mission.climaCampoConfirmado || !cleanText(mission.climaCampoMedidoEm) || !cleanText(mission.direcaoVentoCampo) || !Number.isFinite(Number(mission.ventoCampoKmh)) || !Number.isFinite(Number(mission.temperaturaCampo)) || cleanNumber(mission.umidadeCampo) <= 0 || cleanNumber(mission.umidadeCampo) > 100)
    throw new Error("Registre vento, direção, temperatura e umidade medidos no local.");
  if (settings.exigirConfirmacao !== false && snapshot.riskAccepted !== true) throw new Error("Confirme a análise de risco antes de iniciar.");
  if (settings.insightsObrigatorios !== false && snapshot.insightAccepted !== true) throw new Error("Leia e confirme o insight obrigatório de segurança.");
  if (!allTrue(snapshot.calibration)) throw new Error("Conclua a calibração antes de iniciar.");
  if (!agrovooSafetyChecklistReady(snapshot.checklist)) throw new Error("Conclua o checklist pré-voo antes de iniciar.");
  const weather = objectValue(snapshot.weather);
  if (!hasDroneCoordinates(weather)) throw new Error("Capture o GPS no local da operação.");

  // Anexos documentais são acompanhados separadamente; a autorização oficial permanece exigida.
  let sarpasQuery = admin.from("core_logs").select("detalhes").eq("app_slug", "dronegestor").eq("acao", SARPAS_ACTION).contains("detalhes", { ordemServicoId: osId }).order("created_at", { ascending: false }).limit(1);
  sarpasQuery = scopeQuery(sarpasQuery, current);
  const sarpasResult = await sarpasQuery.maybeSingle();
  if (sarpasResult.error) throw sarpasResult.error;
  const sarpas = objectValue(sarpasResult.data?.detalhes);
  if (cleanText(sarpas.status) !== "autorizado") throw new Error("SARPAS ainda não autorizado. Abra Documentos e SARPAS.");
  if (!cleanText(sarpas.numero)) throw new Error("Informe a referência da autorização SARPAS.");
}

export async function GET(request: NextRequest) { try { const access = await getContext(); if (access.response) return access.response; const current = access.current!, type = request.nextUrl.searchParams.get("type"); if (!isResourceType(type)) return NextResponse.json({ ok: false, error: "Tipo de cadastro inválido." }, { status: 400 }); const admin = createSupabaseAdminClient() as any; let query = admin.from("core_logs").select("id,detalhes,created_at").eq("app_slug", "dronegestor").eq("acao", ACTIONS[type]).order("created_at", { ascending: false }).limit(500); query = scopeQuery(query, current); const { data, error } = await query; if (error) throw error; let allowedEntityIds: Set<string> | null = null;
  if (!current.canManage && type !== "os") {
    let assignedQuery = admin.from("core_logs").select("detalhes").eq("app_slug", "dronegestor").eq("acao", ACTIONS.os).order("created_at", { ascending: false }).limit(500);
    assignedQuery = scopeQuery(assignedQuery, current);
    const assignedResult = await assignedQuery;
    if (assignedResult.error) throw assignedResult.error;
    const relationKey = type === "cliente" ? "clienteId" : type === "fazenda" ? "fazendaId" : "talhaoId";
    allowedEntityIds = new Set<string>((assignedResult.data ?? [])
      .filter((row: any) => row.detalhes?.ativo !== false && row.detalhes?.data?.pilotoResponsavelId === current.usuarioId)
      .map((row: any) => cleanText(row.detalhes?.data?.[relationKey], 80)).filter(Boolean));
  }
  let items = (data ?? []).map((row: any) => { const details = row.detalhes ?? {}, rawData = details.data ?? {}; const visibleData = current.canManage ? { ...rawData, status: type === "os" ? uiOsStatus(rawData.status) : rawData.status } : pilotSafeData(type, rawData); return { id: row.id, dbCreatedAt: row.created_at, ...details, data: type === "os" ? { ...visibleData, execucaoParcialResumo: partialExecutionSummary(rawData) } : visibleData }; }).filter((item: any) => item.ativo !== false && (!allowedEntityIds || allowedEntityIds.has(String(item.entityId)))); if (type === "os" && !current.canManage) items = items.filter((item: any) => cleanText(item.data?.pilotoResponsavelId, 80) === current.usuarioId); if (type === "os") { const [clientes, fazendas, talhoes] = await Promise.all([loadEntityMap(admin, current, "cliente"), loadEntityMap(admin, current, "fazenda"), loadEntityMap(admin, current, "talhao")]); items = items.map((item: any) => { const cliente: any = clientes.get(String(item.data.clienteId || "")) ?? {}; const fazenda: any = fazendas.get(String(item.data.fazendaId || "")) ?? {}; const talhao: any = talhoes.get(String(item.data.talhaoId || "")) ?? {}; return { ...item, data: { ...item.data, clienteNome: cliente.nome || "", fazendaNome: fazenda.nome || "", municipio: fazenda.municipio || "", uf: fazenda.uf || "", talhaoNome: talhao.nome || "" } }; }); } return NextResponse.json({ ok: true, items, canManage: current.canManage }); } catch (error) { return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Falha ao carregar cadastros." }, { status: error instanceof RegistryRelationNotFound ? 404 : 500 }); } }

export async function POST(request: NextRequest) { try { const access = await getContext(); if (access.response) return access.response; const current = access.current!; if (!current.canManage) return NextResponse.json({ ok: false, error: "Somente ADMIN/RT pode criar cadastros e ordens de serviço." }, { status: 403 }); const body = await request.json(), type = cleanText(body?.type, 20); if (!isResourceType(type)) return NextResponse.json({ ok: false, error: "Tipo de cadastro inválido." }, { status: 400 }); const data = cleanData(type, body?.data) as Record<string, unknown>; validateRequired(type, data); const admin = createSupabaseAdminClient() as any; await requireRelations(admin, current, type, data); const entityId = crypto.randomUUID(), now = new Date().toISOString(); if (type === "os") { if (!data.numero) { const stamp = now.slice(0, 10).replaceAll("-", ""); data.numero = `OS-${stamp}-${entityId.slice(0, 5).toUpperCase()}`; } data.status = "aberta"; data.pilotoResponsavelId = ""; data.pilotoResponsavelNome = ""; } const detalhes = { entityId, type, ativo: true, createdAt: now, updatedAt: now, data }; const { data: inserted, error } = await admin.from("core_logs").insert({ empresa_id: current.empresaId, usuario_id: current.usuarioId, app_slug: "dronegestor", acao: ACTIONS[type], detalhes }).select("id").single(); if (error) throw error; if (type === "os") await logOsEvent(admin, current, entityId, "criada"); return NextResponse.json({ ok: true, item: { id: inserted.id, ...detalhes } }); } catch (error) { return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Falha ao salvar cadastro." }, { status: error instanceof RegistryRelationNotFound ? 404 : 500 }); } }

export async function PATCH(request: NextRequest) { try { const access = await getContext(); if (access.response) return access.response; const current = access.current!, body = await request.json(), type = cleanText(body?.type, 20), entityId = cleanText(body?.entityId, 80); if (!isResourceType(type) || !entityId) return NextResponse.json({ ok: false, error: "Cadastro inválido." }, { status: 400 }); const patch = body?.data && typeof body.data === "object" && !Array.isArray(body.data) ? body.data as Record<string, unknown> : {}; const requestedStatus = type === "os" && "status" in patch ? normalizeOsStatus(patch.status) : ""; const patchKeys = Object.keys(patch); const pilotOperational = type === "os" && Boolean(requestedStatus) && patchKeys.every((key) => key === "status"); if (!current.canManage && !pilotOperational) return NextResponse.json({ ok: false, error: "Seu perfil não pode editar cadastros administrativos." }, { status: 403 }); const admin = createSupabaseAdminClient() as any, existing = await findEntity(admin, current, type, entityId); if (!existing) return NextResponse.json({ ok: false, error: "Registro não encontrado ou inativo." }, { status: 404 }); const details = existing.detalhes ?? {}, currentData = { ...(details.data ?? {}) }; if(type === "os" && ["em_execucao","suspensa","campo_concluido","concluida"].includes(normalizeOsStatus(currentData.status))) { const fixed=["clienteId","fazendaId","talhaoId","areaHa","cultura","alvo","pilotoResponsavelId","pilotoResponsavelNome"]; if(fixed.some(key=>key in patch && (key==="areaHa" ? Number(patch[key])!==Number(currentData[key]) : JSON.stringify(patch[key])!==JSON.stringify(currentData[key])))) return NextResponse.json({ok:false,error:"A OS já possui execução: dados de identificação, área planejada e atribuição não podem ser alterados. Faça uma correção auditada específica."},{status:409}); } const assignmentPatch = type === "os" && ("pilotoResponsavelId" in patch || "pilotoResponsavelNome" in patch); const previousPilotId = cleanText(currentData.pilotoResponsavelId, 80), previousPilotName = cleanText(currentData.pilotoResponsavelNome, 180); if (assignmentPatch) { const currentStatus = normalizeOsStatus(currentData.status) || "aberta"; if (!["aberta", "em_preparacao"].includes(currentStatus)) return NextResponse.json({ ok: false, error: "O piloto não pode ser trocado depois que a execução foi iniciada." }, { status: 409 }); await requireAssignablePilot(admin, current, cleanText(patch.pilotoResponsavelId, 80)); }
  if (type === "os" && requestedStatus) { const currentStatus = normalizeOsStatus(currentData.status) || "aberta"; if (!transitionAllowed(currentStatus, requestedStatus, current.canManage)) { const extra = currentStatus === "em_execucao" && requestedStatus === "cancelada" ? " Suspenda a operação antes de cancelar." : ""; return NextResponse.json({ ok: false, error: `Transição de ${uiOsStatus(currentStatus)} para ${uiOsStatus(requestedStatus)} não permitida.${extra}` }, { status: 409 }); } const assigned = cleanText(currentData.pilotoResponsavelId, 80); if (["em_preparacao", "em_execucao", "suspensa"].includes(requestedStatus)) { if (!assigned && current.empresaId) return NextResponse.json({ ok: false, error: "Defina o piloto responsável antes de preparar ou iniciar esta OS." }, { status: 409 }); if (!current.canManage) { if (!assigned) return NextResponse.json({ ok: false, error: "Esta OS ainda não foi atribuída a um piloto pelo gestor." }, { status: 409 }); if (assigned !== current.usuarioId) return NextResponse.json({ ok: false, error: `Esta OS está atribuída a ${currentData.pilotoResponsavelNome || "outro piloto"}.` }, { status: 409 }); const permissions = await pilotPermissions(admin, current); if (!permissions || permissions.executarOs !== true) return NextResponse.json({ ok: false, error: "O gestor ainda não cadastrou ou liberou este piloto para executar OS." }, { status: 403 }); } else if (assigned && assigned !== current.usuarioId) return NextResponse.json({ ok: false, error: `Esta OS está atribuída a ${currentData.pilotoResponsavelNome || "outro piloto"}. Abra a OS com o acesso do piloto responsável ou altere a atribuição antes do campo.` }, { status: 409 }); if (!assigned) { currentData.pilotoResponsavelId = current.usuarioId; currentData.pilotoResponsavelNome = current.usuarioNome; } if (requestedStatus === "em_execucao" && currentStatus !== "em_execucao") { const planIssue=await dronePilotPlanningIssue(admin,{userId:current.usuarioId,empresaId:current.empresaId,canManage:current.canManage},currentData,objectValue(objectValue(body?.preflightSnapshot).mission)); if(planIssue)return NextResponse.json({ok:false,error:planIssue},{status:403}); await requireStartPreflight(admin, current, entityId, currentData, body?.preflightSnapshot); currentData.execucaoParcialAtiva = false; } const now = new Date().toISOString(); if (requestedStatus === "em_preparacao" && !currentData.preparadaEm) currentData.preparadaEm = now; if (requestedStatus === "em_execucao" && !currentData.iniciadaEm) currentData.iniciadaEm = now; if (requestedStatus === "suspensa") currentData.suspensaEm = now; } if (requestedStatus === "aberta") { if (!current.canManage) return NextResponse.json({ ok: false, error: "Somente o gestor pode devolver a OS para aberta." }, { status: 403 }); currentData.pilotoResponsavelId = ""; currentData.pilotoResponsavelNome = ""; currentData.preparadaEm = ""; currentData.suspensaEm = ""; } if (requestedStatus === "cancelada") currentData.motivoCancelamento = cleanText(patch.motivoCancelamento, 800); patch.status = requestedStatus; }
  const data = cleanData(type, { ...currentData, ...patch }) as Record<string, unknown>; if(type === "os") for(const key of ["missaoPlanejada","planejamentoAtualizadoEm","planejamentoAtualizadoPor","execucaoParcialAtiva","execucoesParciais"]) if(key in currentData) data[key] = currentData[key]; validateRequired(type, data); await requireRelations(admin, current, type, data); const nextDetails = { ...details, entityId, type, ativo: true, updatedAt: new Date().toISOString(), data }; let mutation = admin.from("core_logs").update({ detalhes: nextDetails }).eq("id", existing.id); if(type === "os") mutation = details.updatedAt ? mutation.eq("detalhes->>updatedAt", details.updatedAt) : mutation.is("detalhes->>updatedAt", null); const { data: changed, error } = await mutation.select("id"); if (error) throw error; if(!changed?.length) return NextResponse.json({ok:false,error:"A OS foi alterada em outro aparelho. Recarregue e tente novamente."},{status:409}); if (type === "os" && requestedStatus && normalizeOsStatus(details.data?.status) !== requestedStatus) await logOsEvent(admin, current, entityId, requestedStatus, { statusAnterior: normalizeOsStatus(details.data?.status) || "aberta", motivo: cleanText(patch.motivoCancelamento, 800) }); if (type === "os" && assignmentPatch && (previousPilotId !== cleanText(data.pilotoResponsavelId, 80) || previousPilotName !== cleanText(data.pilotoResponsavelNome, 180))) await logOsEvent(admin, current, entityId, cleanText(data.pilotoResponsavelId, 80) ? "piloto_atribuido" : "piloto_removido", { pilotoAnteriorId: previousPilotId, pilotoAnteriorNome: previousPilotName, pilotoResponsavelId: cleanText(data.pilotoResponsavelId, 80), pilotoResponsavelNome: cleanText(data.pilotoResponsavelNome, 180) }); return NextResponse.json({ ok: true, item: { id: existing.id, ...nextDetails, data: { ...data, status: type === "os" ? uiOsStatus(data.status) : (data as any).status } } }); } catch (error) { return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Falha ao atualizar cadastro." }, { status: error instanceof StartPreflightRejected ? 409 : error instanceof RegistryRelationNotFound ? 404 : 500 }); } }

export async function DELETE(request: NextRequest) { try { const access = await getContext(); if (access.response) return access.response; const current = access.current!; if (!current.canManage) return NextResponse.json({ ok: false, error: "Somente ADMIN/RT pode inativar cadastros." }, { status: 403 }); const body = await request.json(), type = cleanText(body?.type, 20), entityId = cleanText(body?.entityId, 80); if (!isResourceType(type) || !entityId) return NextResponse.json({ ok: false, error: "Cadastro inválido." }, { status: 400 }); const admin = createSupabaseAdminClient() as any, existing = await findEntity(admin, current, type, entityId); if (!existing) return NextResponse.json({ ok: false, error: "Registro não encontrado ou inativo." }, { status: 404 }); if (type === "cliente" && await hasDependency(admin, current, ACTIONS.fazenda, { clienteId: entityId })) return NextResponse.json({ ok: false, error: "Este cliente possui fazenda ativa." }, { status: 409 }); if (type === "fazenda" && await hasDependency(admin, current, ACTIONS.talhao, { fazendaId: entityId })) return NextResponse.json({ ok: false, error: "Esta fazenda possui talhão ativo." }, { status: 409 }); if (type === "talhao" && await hasActiveOsForTalhao(admin, current, entityId)) return NextResponse.json({ ok: false, error: "Este talhão possui OS ativa." }, { status: 409 }); if (type === "os") { const status = normalizeOsStatus(existing.detalhes?.data?.status); if (["em_preparacao", "em_execucao", "suspensa", "campo_concluido", "concluida"].includes(status)) return NextResponse.json({ ok: false, error: "OS em preparação, execução, suspensa ou concluída não pode ser inativada." }, { status: 409 }); } const nextDetails = { ...(existing.detalhes ?? {}), ativo: false, updatedAt: new Date().toISOString() }; const { error } = await admin.from("core_logs").update({ detalhes: nextDetails }).eq("id", existing.id); if (error) throw error; return NextResponse.json({ ok: true }); } catch (error) { return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Falha ao remover cadastro." }, { status: error instanceof RegistryRelationNotFound ? 404 : 500 }); } }
