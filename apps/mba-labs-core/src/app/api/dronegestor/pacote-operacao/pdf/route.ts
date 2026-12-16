import { NextRequest, NextResponse } from "next/server";
import { formatDroneReportDate } from "@/lib/dronegestor-report-date";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { getSessionProfile } from "@/lib/core-data";
import { canManageDroneGestor } from "@/lib/dronegestor-role";
import { createSupabaseAdminClient } from "@mba-labs/shared/supabase/server";
import {
  droneOsErrorResponse,
  requireDroneOsAccess,
  scopeDroneOsQuery,
} from "@/lib/dronegestor-os-access";

export const dynamic = "force-dynamic";

const FINALIZED_ACTION = "operacao_finalizada";
const DOC_ACTION = "documento_operacao_v1";
const SARPAS_ACTION = "sarpas_operacao_v1";
const MAP_ACTION = "mapa_voo_evidencia";

type Context = { userId: string; empresaId: string | null; canManage: boolean };
function normalize(v: string) {
  return v.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replaceAll(" ", "_");
}
function text(v: unknown, max = 300) {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}
function obj(v: unknown): Record<string, any> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, any>) : {};
}
function num(v: unknown) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}
function fmt(v: unknown, d = 1) {
  return new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }).format(num(v));
}
const dt = formatDroneReportDate;
async function getContext() {
  const s = await getSessionProfile();
  if (!s.user || !s.profile)
    return {
      current: null,
      response: NextResponse.json({ ok: false, error: "Autenticação necessária." }, { status: 401 }),
    };
  const t = normalize(s.profile.tipo || "");
  const master = ["super_admin", "admin_master"].includes(t);
  const allowed = (s.appsLiberados ?? []).some((a) => a.slug === "dronegestor" && a.canAccess);
  if (!master && !allowed)
    return {
      current: null,
      response: NextResponse.json(
        { ok: false, error: "Acesso ao Agrovoo não liberado." },
        { status: 403 },
      ),
    };
  return {
    current: {
      userId: s.profile.id,
      empresaId: s.profile.empresa_id,
      canManage: canManageDroneGestor({ tipo: s.profile.tipo, isAdminMaster: master, permissoes: s.permissoes }),
    } as Context,
    response: null,
  };
}
async function rows(admin: any, c: Context, action: string, limit = 500) {
  let q = admin
    .from("core_logs")
    .select("id,usuario_id,detalhes,created_at")
    .eq("app_slug", "dronegestor")
    .eq("acao", action)
    .order("created_at", { ascending: false })
    .limit(limit);
  q = scopeDroneOsQuery(q, c);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}
async function legacyDocuments(admin: any, c: Context, osId: string) {
  const query = admin.from("core_logs")
    .select("id,detalhes,created_at")
    .eq("app_slug", "dronegestor").eq("acao", DOC_ACTION)
    .contains("detalhes", { ordemServicoId: osId })
    .order("created_at", { ascending: false }).limit(200);
  const result = await scopeDroneOsQuery(query, c);
  if (result.error) throw result.error;
  return result.data || [];
}
async function cloudDocuments(admin: any, c: Context, osId: string) {
  let query = admin.from("agrodoc_cloud_files")
    .select("id,category,original_name,created_at,os_id,status")
    .eq("os_id", osId).eq("status", "synced").order("created_at", { ascending: false }).limit(200);
  query = c.empresaId
    ? query.eq("owner_type", "empresa").eq("owner_id", c.empresaId)
    : query.eq("owner_type", "usuario").eq("owner_id", c.userId);
  const result = await query;
  if (result.error && !["42P01", "PGRST205"].includes(String(result.error.code))) throw result.error;
  return (result.data || []).map((row: any) => ({ nome: row.original_name, tipo: row.category }));
}
function osIdFromState(state: Record<string, any>) {
  return text(obj(state.mission).ordemServicoId, 120);
}

export async function GET(request: NextRequest) {
  try {
    const access = await getContext();
    if (access.response) return access.response;
    const c = access.current!;
    const osId = text(request.nextUrl.searchParams.get("osId"), 120);
    if (!osId) return NextResponse.json({ ok: false, error: "Informe a OS." }, { status: 400 });

    const admin = createSupabaseAdminClient() as any;
    const osAccess = await requireDroneOsAccess(admin, c, osId);
    const osData = osAccess.data;

    const [finalizedRows, docRows, sarpasRows, mapRows, cloudDocs] = await Promise.all([
      rows(admin, c, FINALIZED_ACTION),
      legacyDocuments(admin, c, osId),
      rows(admin, c, SARPAS_ACTION, 300),
      rows(admin, c, MAP_ACTION, 300),
      cloudDocuments(admin, c, osId),
    ]);
    const finalized = finalizedRows.find((r: any) => {
      const d = obj(r.detalhes);
      const s = obj(d.summary);
      const st = obj(d.state);
      return text(s.ordemServicoId, 120) === osId || osIdFromState(st) === osId;
    });
    if (!finalized)
      return NextResponse.json(
        { ok: false, error: "Os dados finais do campo ainda não foram sincronizados para gerar o pacote." },
        { status: 409 },
      );

    const details = obj(finalized.detalhes);
    const state = obj(details.state);
    const summary = obj(details.summary);
    const mission = obj(state.mission);
    const legacyDocs = docRows
      .map((r: any) => obj(r.detalhes))
      .filter((d: any) => text(d.ordemServicoId, 120) === osId);
    const docs = [...cloudDocs, ...legacyDocs];
    const sarpas = obj(
      sarpasRows.find((r: any) => text(r?.detalhes?.ordemServicoId, 120) === osId)?.detalhes,
    );
    const mapOk = Boolean(
      mapRows.find((r: any) => text(r?.detalhes?.ordemServicoId, 120) === osId),
    );
    const bytes = await buildPdf({
      osId,
      osData,
      state,
      summary,
      mission,
      docs,
      sarpas,
      mapOk,
      finalizedAt: text(details.finalizedAt, 60) || String(finalized.created_at || ""),
    });
    const safe = (text(osData.numero, 80) || text(mission.ordemServicoNumero, 80) || osId).replace(
      /[^a-zA-Z0-9_-]+/g,
      "-",
    );
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="Agrovoo-Pacote-${safe}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    const accessError = droneOsErrorResponse(error);
    if (accessError)
      return NextResponse.json({ ok: false, error: accessError.message }, { status: accessError.status });
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Falha ao gerar o pacote da operação." },
      { status: 500 },
    );
  }
}

async function buildPdf(data: {
  osId: string;
  osData: Record<string, any>;
  state: Record<string, any>;
  summary: Record<string, any>;
  mission: Record<string, any>;
  docs: Record<string, any>[];
  sarpas: Record<string, any>;
  mapOk: boolean;
  finalizedAt: string;
}) {
  const pdf = await PDFDocument.create();
  pdf.setTitle("Agrovoo - Pacote da Operação");
  pdf.setCreator("Agrovoo");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const w = new PdfWriter(pdf, font, bold);
  const m = data.mission;
  const s = data.summary;
  const state = data.state;
  const tanks = Array.isArray(state.tankRecords) ? state.tankRecords : [];
  const products = Array.isArray(m.produtos) ? m.produtos : Array.isArray(s.produtos) ? s.produtos : [];
  const occ = Array.isArray(state.occurrences) ? state.occurrences : [];
  const area = num(m.area) || num(s.areaHa);
  const real = num(state.progressHa) || num(s.areaConcluidaHa);
  const realVolume =
    tanks.reduce((sum: number, item: any) => sum + Math.max(0, num(item?.volumeL)), 0) ||
    num(s.totalCaldaRealL);
  const weather = obj(state.weather);
  const dailyRecords = tanks.filter((record: any) => record?.daily);
  const checklist = obj(state.checklist);
  const pilot =
    text(s.piloto, 180) ||
    text(data.osData.pilotoResponsavelNome || data.osData.pilotoNome, 180) ||
    "Não identificado";
  const sarpasStatus = text(data.sarpas.status, 60) || text(m.sarpasSituacao, 60);
  const sarpasNumber = text(data.sarpas.numero, 120) || text(m.sarpasNumero, 120);

  w.title("Agrovoo - Pacote da Operação");
  w.note("Prontuário interno da aplicação. Não substitui o relatório mensal oficial do MAPA.");
  w.section("Identificação");
  w.row(
    "Situação",
    data.osData.status === "concluida"
      ? "OS encerrada"
      : data.osData.status === "campo_concluido"
        ? "Campo concluído - regularização"
        : "Operação em andamento",
  );
  w.row("OS", text(data.osData.numero, 80) || text(m.ordemServicoNumero, 80) || data.osId);
  w.row("Piloto", pilot);
  w.row(
    "Drone / ANAC",
    `${text(m.drone, 120) || text(s.drone, 120) || "Não informado"} / ${text(m.registroAnac, 120) || text(s.registroAnac, 120) || "Não informado"}`,
  );
  w.row("Cliente", text(m.clienteNome, 180) || text(s.clienteNome, 180) || "Não informado");
  w.row(
    "Fazenda / talhão",
    `${text(m.fazendaNome, 180) || text(s.fazendaNome, 180) || "Não informado"} / ${text(m.talhaoNome, 180) || text(s.talhaoNome, 180) || "Não informado"}`,
  );
  w.row(
    "Localidade",
    `${text(m.municipio, 120) || text(s.municipio, 120) || "Não informado"} / ${text(m.uf, 2) || text(s.uf, 2) || "-"}`,
  );
  w.row(
    "Responsável da propriedade",
    text(data.osData.responsavelPropriedade, 180) || text(m.responsavelPropriedade, 180) || "Não informado",
  );
  w.row(
    "Endereço / referência",
    text(data.osData.enderecoPropriedade, 240) || text(m.enderecoPropriedade, 240) || "Não informado",
  );

  w.section("Resultado");
  w.row("Atividade", text(m.tipoAtividade, 100) || text(s.tipoAtividade, 100) || "Pulverização");
  w.row(
    "Cultura / alvo",
    `${text(m.cultura, 120) || text(s.cultura, 120) || "Não informado"} / ${text(m.alvo, 160) || text(s.alvo, 160) || "Não informado"}`,
  );
  w.row("Área planejada", `${fmt(area, 2)} ha`);
  w.row("Área realizada", `${fmt(real, 2)} ha`);
  if (dailyRecords.length) {
    w.row("Registros diários", String(dailyRecords.length));
    if (tanks.length > dailyRecords.length) w.row("Cargas históricas", String(tanks.length - dailyRecords.length));
  } else w.row("Cargas", String(tanks.length));
  w.row("Volume real", `${fmt(realVolume, 1)} L`);
  if (real > 0 && realVolume > 0) w.row("Taxa de aplicação real", `${fmt(realVolume / real, 2)} L/ha`);
  w.row("Início", dt(state.startedAt || s.iniciadaEm));
  w.row("Término", dt(state.endedAt || state.concluidaNoDispositivoEm || s.finalizadaEm || data.finalizedAt));
  w.row("Ocorrências", String(occ.length || num(s.totalOcorrencias)));
  for (const item of occ) w.text([text(item?.tipo, 100), text(item?.observacao, 600)].filter(Boolean).join(" - ") || "Ocorrência registrada");

  if (dailyRecords.length) {
    w.section("Registros diários de aplicação");
    for (const record of dailyRecords) {
      const day = record.daily;
      w.subtitle(text(day.date, 10));
      w.row("Área / volume", fmt(record.areaHa, 2) + " ha / " + fmt(record.volumeL, 1) + " L");
      w.row("Início / término", dt(day.startedAt) + " / " + dt(day.endedAt));
      const minutes = num(day.effectiveMinutes);
      w.row("Tempo efetivo", String(Math.floor(minutes / 60)) + "h " + String(minutes % 60).padStart(2, "0") + "min");
      for (const product of (Array.isArray(day.products) ? day.products : [])) {
        w.text((text(product.nome, 180) || "Produto") + " - " + fmt(product.dose, 2) + " " + text(product.unidade, 40));
      }
    }
  }
  w.section(dailyRecords.length ? "Planejamento (referência)" : "Parâmetros e produtos");
  w.row("Volume planejado", `${fmt(m.volume || s.volumeLHa, 1)} L/ha`);
  w.row(
    "Faixa / velocidade / altura",
    `${fmt(m.faixa || s.faixaM, 1)} m / ${fmt(m.velocidadeKmh || s.velocidadeKmh, 1)} km/h / ${fmt(m.alturaM || s.alturaM, 1)} m`,
  );
  w.row("Bico / atomizador", text(m.pontaModelo, 160) || text(s.pontaModelo, 160) || "Não informado");
  if (products.length)
    products.forEach((p: any, i: number) =>
      w.text(`${i + 1}. ${text(p?.nome, 180) || "Produto"} - ${fmt(p?.dose, 2)} ${text(p?.unidade, 40)}`),
    );
  else w.text("Nenhum produto registrado.");

  w.section("Segurança e rastreabilidade");
  w.row(
    "Checklist pré-voo",
    Object.keys(checklist).length && Object.values(checklist).every(Boolean) ? "Concluído" : "Pendente",
  );
  w.row("Análise de risco", state.riskAccepted === true ? "Confirmada" : "Pendente");
  w.row(
    "GPS",
    weather.latitude != null && weather.longitude != null && weather.latitude !== "" && weather.longitude !== "" && Number.isFinite(Number(weather.latitude)) && Number.isFinite(Number(weather.longitude))
      ? `${Number(weather.latitude).toFixed(5)}, ${Number(weather.longitude).toFixed(5)}`
      : "Não registrado",
  );
  const measuredAt = text(m.climaCampoMedidoEm || s.climaCampoMedidoEm, 60);
  const hasMeasurement = Boolean(measuredAt);
  const measured = (value: unknown, unit: string, decimals = 1) => {
    if (value == null || value === "" || !Number.isFinite(Number(value)) ||
        (Number(value) === 0 && !hasMeasurement)) return "Não registrado";
    return fmt(value, decimals) + unit;
  };
  const wind = measured(m.ventoCampoKmh ?? s.climaCampo?.ventoKmh, " km/h");
  const temp = measured(m.temperaturaCampo ?? s.climaCampo?.temperaturaC, " °C");
  const humidity = measured(m.umidadeCampo ?? s.climaCampo?.umidadePct, "%", 0);
  if (hasMeasurement) w.row("Clima medido em", dt(measuredAt));
  if (wind !== "Não registrado") w.row("Vento / direção", wind + " / " + (text(m.direcaoVentoCampo || s.climaCampo?.direcaoVento, 60) || "Não registrada"));
  if (temp !== "Não registrado" || humidity !== "Não registrado") w.row("Temperatura / umidade", temp + " / " + humidity);
  if (!hasMeasurement && [wind, temp, humidity].every(v => v === "Não registrado")) w.row("Medições meteorológicas", "Não registradas");

  w.section("Regularização e documentos");
  w.row(
    "SARPAS",
    sarpasStatus === "autorizado"
      ? `Autorizado - ${sarpasNumber || "referência não informada"}`
      : sarpasStatus === "solicitado" ? "Solicitado - autorização não confirmada"
        : sarpasStatus === "nao_solicitado" ? "Não solicitado - atenção"
          : sarpasStatus.replaceAll("_", " ") || "Pendente",
  );
  w.row("Mapa / evidência", data.mapOk ? "Vinculado" : "Pendente");
  w.row("Documentos vinculados", String(data.docs.length));
  w.row("Fechamento", text(data.osData.fechamentoStatus, 80) || "Não conferido");
  if (Array.isArray(data.osData.pendenciasFechamento) && data.osData.pendenciasFechamento.length) {
    w.subtitle("Pendências");
    data.osData.pendenciasFechamento.forEach((p: any) => w.text(`- ${String(p)}`));
  }
  if (data.docs.length) w.subtitle("Arquivos e evidências");
  if (data.docs.length)
    data.docs.forEach((d: any, i: number) =>
      w.text(`${i + 1}. ${text(d.nome, 180) || text(d.tipo, 100) || "Documento"}`),
    );



  w.section("Registro");
  w.row("Aplicação finalizada/sincronizada", dt(data.finalizedAt));
  w.note("Gerado pelo Agrovoo em " + dt(new Date().toISOString()) + " com base nos dados salvos no servidor.");
  return Buffer.from(await pdf.save({ useObjectStreams: false }));
}

class PdfWriter {
  private page!: PDFPage;
  private y = 0;
  private readonly width = 595.28;
  private readonly height = 841.89;
  private readonly margin = 32;
  constructor(private pdf: PDFDocument, private font: PDFFont, private bold: PDFFont) {
    this.newPage();
  }
  private newPage() {
    this.page = this.pdf.addPage([this.width, this.height]);
    this.y = this.height - 55;
    this.page.drawText("Agrovoo", {
      x: this.margin,
      y: this.height - 28,
      size: 9,
      font: this.bold,
      color: rgb(0.03, 0.38, 0.27),
    });
    this.page.drawLine({
      start: { x: this.margin, y: this.height - 36 },
      end: { x: this.width - this.margin, y: this.height - 36 },
      thickness: 0.6,
      color: rgb(0.82, 0.89, 0.85),
    });
  }
  private ensure(space = 34) {
    if (this.y - space < this.margin) this.newPage();
  }
  title(v: string) {
    this.ensure(48);
    this.page.drawText(v, {
      x: this.margin,
      y: this.y,
      size: 20,
      font: this.bold,
      color: rgb(0.03, 0.25, 0.19),
    });
    this.y -= 25;
  }
  section(v: string) {
    this.ensure(31);
    this.y -= 5;
    this.page.drawText(v, {
      x: this.margin,
      y: this.y,
      size: 13,
      font: this.bold,
      color: rgb(0.06, 0.22, 0.18),
    });
    this.y -= 16;
  }
  subtitle(v: string) {
    this.ensure(22);
    this.page.drawText(v, {
      x: this.margin,
      y: this.y,
      size: 10.5,
      font: this.bold,
      color: rgb(0.12, 0.25, 0.21),
    });
    this.y -= 15;
  }
  row(label: string, value: string) {
    const labelWidth = this.bold.widthOfTextAtSize(label + ":", 9.5);
    const offset = Math.max(155, Math.min(210, labelWidth + 14));
    const valueX = this.margin + offset;
    const available = this.width - this.margin - valueX;
    this.ensure(22);
    this.page.drawText(label + ":", {
      x: this.margin, y: this.y, size: 9.5, font: this.bold, color: rgb(0.3, 0.35, 0.33),
    });
    this.y = this.wrap(String(value || "Não informado"), valueX, this.y, 10, available);
    this.y -= 0.5;
  }
  text(v: string) {
    this.ensure(20);
    this.y = this.wrap(v, this.margin, this.y, 10, this.width - this.margin * 2);
    this.y -= 2;
  }
  note(v: string) {
    this.ensure(20);
    this.y = this.wrap(v, this.margin, this.y, 8.5, this.width - this.margin * 2, rgb(0.42, 0.48, 0.46));
    this.y -= 2;
  }
  private wrap(
    v: string,
    x: number,
    y: number,
    size: number,
    maxWidth: number,
    color = rgb(0.13, 0.17, 0.16),
  ) {
    const safe = Array.from(v.replace(/[\r\n]+/g, " "), char => {
      try { this.font.encodeText(char); return char; } catch { return "?"; }
    }).join("");
    const words = safe.split(/\s+/).filter(Boolean);
    let line = "";
    let cursor = y;
    const emit = (value: string) => {
      if (!value) return;
      this.y = cursor;
      this.ensure(15);
      cursor = this.y;
      this.page.drawText(value, { x, y: cursor, size, font: this.font, color });
      cursor -= 11.5;
    };
    for (const word of words) {
      const candidate = line ? line + " " + word : word;
      if (this.font.widthOfTextAtSize(candidate, size) <= maxWidth) { line = candidate; continue; }
      emit(line);
      line = "";
      for (const char of word) {
        if (this.font.widthOfTextAtSize(line + char, size) > maxWidth) { emit(line); line = ""; }
        line += char;
      }
    }
    emit(line);
    return cursor;
  }
}
