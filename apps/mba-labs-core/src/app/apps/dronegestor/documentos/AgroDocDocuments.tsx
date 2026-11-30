"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AgroDocMapPreview } from "./AgroDocMapPreview";
import { DroneDocumentsCenter } from "./DroneDocumentsCenter";
import { uploadAgroDocToDrive } from "@/lib/agrodoc-cloud-upload-client";
import { agroDocFolders as folders, attachmentsInFolder } from "@/lib/dronegestor-document-folders";
import { useState, useEffect, useRef } from "react";
import {
  Folder,
  FileText,
  Upload,
  Eye,
  Download,
  Database,
  TriangleAlert,
  ExternalLink,
} from "lucide-react";
import {
  AgroDocHero,
  AgroDocCard,
  AgroDocKpiCard,
  AgroDocTable,
  AgroDocEmpty,
  AgroDocError,
  useAgroData,
  agroGet,
  ROOT,
} from "../AgroDocUi";
const documentLabels: Record<string,string> = {"outro":"Outros documentos","receituario":"Receituário agronômico","mapa_aplicacao":"Mapa da aplicação","sarpas_autorizacao":"Autorização SARPAS","sisant_certidao":"Certidão SISANT","relatorio_mapa":"Relatório MAPA","registro_mapa":"Registro MAPA","seguro":"Seguro","exame_piloto_anac":"Exame do piloto (ANAC)","avaliacao_risco":"Avaliação de risco","foto":"Fotografia","video":"Vídeo","historico_voo":"Histórico de voo","relatorio_operacional":"Relatório operacional"};
const documentLabel = (type:string) => documentLabels[type] || type.replaceAll("_", " ");
type Order = { entityId: string; data: { numero?: string; status?: string } };
type Doc = {
  id: string;
  nome: string;
  tipo: string;
  uploadedAt: string;
  uploadedBy: string;
  sizeBytes?: number | null;
  url: string;
  ordemServicoNumero: string;
  ordemServicoId: string;
};
export function AgroDocDocuments() {
  const searchParams=useSearchParams();
  const orders = useAgroData<{ items: Order[] }>(
    "/api/dronegestor/cadastros?type=os",
  );
  const [os, setOs] = useState(""),
    [docs, setDocs] = useState<Doc[]>([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [query, setQuery] = useState(""),
    [folder, setFolder] = useState(0),
    [selected, setSelected] = useState<Doc | null>(null),
    [upload, setUpload] = useState(false),
    [type, setType] = useState("outro"),
    [file, setFile] = useState<File | null>(null),
    [busy, setBusy] = useState(false),
    [progress,setProgress] = useState<number|null>(null),
    [cloudAvailable,setCloudAvailable] = useState(false),
    [reload, setReload] = useState(0);
  const [fieldOsId,setFieldOsId]=useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadDialog = useRef<HTMLDialogElement>(null);
  const fileOsRef = useRef("");
  const sendingRef = useRef(false);
  useEffect(() => {
    fetch("/api/dronegestor/cloud",{cache:"no-store"})
      .then(async r=>r.ok?await r.json():null)
      .then(p=>setCloudAvailable(p?.google?.status==="connected"))
      .catch(()=>setCloudAvailable(false));
  },[]);
  useEffect(() => {
    const params=searchParams;
    setFieldOsId("");
    if(params.get("returnTo")==="campo"){
      try{setFieldOsId(JSON.parse(localStorage.getItem("dronegestor:mission:v2")||"{}").ordemServicoId||"")}catch{}
    }
    if (params.get("tipo")==="mapa_aplicacao") { setType("mapa_aplicacao"); setUpload(true); }
    const id = params.get("osId");
    if (id) setOs(id);
    else
      try {
        setOs(
          JSON.parse(localStorage.getItem("dronegestor:mission:v2") || "{}")
            .ordemServicoId || "",
        );
      } catch {}
  }, [searchParams]);
  useEffect(() => {
    setSelected(null);
    setDocs([]);
    if (!os) {setLoading(false);return;}
    let active = true;
    setLoading(true);
    setError("");
    agroGet<{ items: Doc[] }>(
      `/api/dronegestor/documentos?osId=${encodeURIComponent(os)}`,
    )
      .then((p) => {
        if (active) {
          setDocs(p.items);
          setSelected(p.items[0] || null);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [os, reload]);
  const selectedOrder = orders.data?.items.find(item => item.entityId === os);
  const readOnly = !selectedOrder || ["cancelada", "concluida"].includes(selectedOrder.data.status || "");
  useEffect(()=>{const dialog=uploadDialog.current;if(!dialog)return;if(upload&&!readOnly&&!dialog.open)dialog.showModal();else if((!upload||readOnly)&&dialog.open)dialog.close();},[upload,readOnly]);
  function cancelUpload() {
    if (sendingRef.current) return;
    setFile(null); setUpload(false); setProgress(null); fileOsRef.current = "";
    if (fileRef.current) fileRef.current.value = "";
  }
  function changeOrder(nextOs: string) {
    if (sendingRef.current || busy || nextOs === os) return;
    if (file) { setError("Envie ou cancele o arquivo selecionado antes de trocar de OS."); return; }
    cancelUpload(); setError(""); setOs(nextOs);
  }
  const visible = docs.filter(
    (x) =>
      (!folder || attachmentsInFolder([x], folders[folder]).length > 0) &&
      x.nome.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
  );
  async function send() {
    if (sendingRef.current) return;
    if (readOnly) { setError("OS encerrada ou cancelada: somente consulta."); return; }
    if (!file || !os) return;
    if (fileOsRef.current !== os) { cancelUpload(); setError("A OS mudou. Selecione novamente o arquivo para a OS atual."); return; }
    sendingRef.current = true;
    setBusy(true);
    setError("");
    try {
      let status:{google?:{status?:string}}|null=null;
      // Evidências de mapa usam a rota privada do Supabase, independentemente do Drive.
      if(type!=="mapa_aplicacao"){
        const statusResponse=await fetch("/api/dronegestor/cloud",{cache:"no-store"});
        if(!statusResponse.ok)throw new Error("Não foi possível confirmar o armazenamento escolhido. Tente novamente.");
        status=await statusResponse.json();
        setCloudAvailable(status?.google?.status==="connected");
      }
      if(type==="mapa_aplicacao" && !/\.(?:jpe?g|png|webp|kml|kmz)$/i.test(file.name)) throw new Error("Mapa: envie JPG, PNG, WebP, KML ou KMZ.");
      if(type!=="mapa_aplicacao" && /\.(?:kml|kmz)$/i.test(file.name)) throw new Error("KML/KMZ devem ser enviados na categoria Mapa da aplicação.");
      if((type==="mapa_aplicacao" || status?.google?.status!=="connected") && file.size > 10*1024*1024) throw new Error("Para o mapa ou armazenamento no Supabase, o limite é 10 MB.");
      if(status?.google?.status==="connected" && type!=="mapa_aplicacao"){
        setProgress(0);
        await uploadAgroDocToDrive({file,osId:os,category:type,onProgress:setProgress});
      }else{
        const fd=new FormData();
        fd.append("arquivo",file);
        fd.append("tipo",type);
        fd.append("ordemServicoId",os);
        fd.append("ordemServicoNumero",orders.data?.items.find((x)=>x.entityId===os)?.data.numero||"");
        const r=await fetch("/api/dronegestor/documentos",{method:"POST",body:fd});
        const p=await r.json();
        if(!r.ok)throw new Error(p.error||"Falha ao enviar.");
      }
      setReload((v) => v + 1);
      setFile(null);
      setUpload(false);
    } catch (e) {
      setError(e instanceof TypeError && /fetch|network|load failed/i.test(e.message) ? "Não foi possível comunicar com o AgroVoo. Confira a conexão e tente enviar o mesmo arquivo novamente." : e instanceof Error ? e.message : "Erro no upload");
    } finally {
      sendingRef.current = false;
      setBusy(false);
      setProgress(null);
    }
  }
  async function openDocument(doc: Doc, download = false) {
    setError("");
    try {
      const params = new URLSearchParams({ osId: doc.ordemServicoId });
      if (download) params.set("downloadId", doc.id);
      const p = await agroGet<{ items: Doc[] }>(`/api/dronegestor/documentos?${params}`);
      const fresh = p.items.find((x) => x.id === doc.id);
      if (!fresh?.url)
        throw new Error("Documento indisponível ou sem autorização.");
      if (download) {
        const link = document.createElement("a");
        link.href = fresh.url;
        link.download = fresh.nome;
        document.body.appendChild(link);
        link.click();
        link.remove();
      } else {
        setSelected(fresh);
        window.open(fresh.url, "_blank", "noopener,noreferrer");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao abrir documento");
    }
  }
  return (
    <>
      <AgroDocHero
        variant="documents"
        title={
          <>
            Documentos <em>AgroVoo</em>
          </>
        }
        description="Central de arquivos, evidências, relatórios e comprovantes."
      />
      <div className="agro-toolbar agro-toolbar-documents">
        <input
          type="search"
          placeholder="Buscar documento"
          aria-label="Buscar documento"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label="Operação vinculada"
          value={os}
          disabled={busy}
          onChange={(e) => changeOrder(e.target.value)}
        >
          <option value="">Selecionar OS</option>
          {orders.data?.items.map((x) => (
            <option key={x.entityId} value={x.entityId}>
              {x.data.numero || x.entityId}
            </option>
          ))}
        </select>
        <select
          aria-label="Tipo de documento"
          value={folder}
          onChange={(e) => setFolder(Number(e.target.value))}
        >
          {folders.map((f, i) => (
            <option key={f.label} value={i}>
              {f.label}
            </option>
          ))}
        </select>
        <button
          className="agro-button agro-button-primary"
          disabled={!os || readOnly}
          onClick={() => setUpload(true)}
        >
          <Upload size={18} />
          Enviar documento
        </button>
        {os && os===fieldOsId && <Link className="agro-button" href={`${ROOT}/campo`}>Retornar à etapa no Modo Campo</Link>}
        {os && <Link className="agro-button" href={`${ROOT}/gestao?tab=os&osId=${encodeURIComponent(os)}`}>Voltar à ordem de serviço</Link>}
        {!os && <p className="agro-form-note" role="status" style={{gridColumn:"1 / -1"}}>Selecione uma ordem de serviço para habilitar o envio de documentos.</p>}
      </div>
      <div className="agro-kpis agro-kpis-three">
        <AgroDocKpiCard
          title="Documentos da operação"
          icon={FileText}
          value={os ? (loading ? "—" : docs.length) : "—"}
        />
        <AgroDocKpiCard
          title="Pendências de anexo"
          icon={TriangleAlert}
          value={os?"Consultar":"—"}
          note="Checklist documental da OS"
          href={os?`${ROOT}/documentos?${new URLSearchParams({
            ...(os ? {osId:os} : {}),
            ...(searchParams.get("returnTo")==="campo" ? {returnTo:"campo"} : {}),
            checklist:"1",
          }).toString()}#agro-document-checklist`:undefined}
        />
        <AgroDocKpiCard
          title="Armazenamento"
          icon={Database}
          value="Privado"
          note="Métrica de volume não disponível"
        />
      </div>
      <AgroDocError error={error || orders.error} />
      {os&&<div className="agro-doc-columns">
        <AgroDocCard title="Pastas principais" icon={Folder}>
          {folders.slice(1).map((f, i) => (
            <button
              className="agro-doc-folder"
              aria-pressed={folder === i + 1}
              key={f.label}
              onClick={() => setFolder(folder === i + 1 ? 0 : i + 1)}
            >
              <Folder size={28} />
              <span>
                <b>{f.label}</b>
                <small>
                  {attachmentsInFolder(docs, f).length} arquivo(s) nesta OS
                </small>
              </span>
            </button>
          ))}
        </AgroDocCard>
        <AgroDocCard title="Últimos arquivos" icon={FileText}>
          <div className="hidden sm:block">
          <AgroDocTable head={["Arquivo", "Operação", "Data", "Ações"]}>
            {visible.map((x) => (
              <tr
                key={x.id}
                style={{
                  background: selected?.id === x.id ? "#edf7e9" : undefined,
                }}
              >
                <td>
                  <button
                    onClick={() => setSelected(x)}
                    style={{ textAlign: "left", fontWeight: 700 }}
                  >
                    {x.nome}
                  </button>
                </td>
                <td>{x.ordemServicoNumero || "—"}</td>
                <td>{new Date(x.uploadedAt).toLocaleDateString("pt-BR")}</td>
                <td>
                  <button
                    aria-label={`Visualizar ${x.nome}`}
                    onClick={() => setSelected(x)}
                  >
                    <Eye size={18} />
                  </button>
                  <button
                    aria-label={`Baixar ${x.nome}`}
                    onClick={() => void openDocument(x, true)}
                    style={{ marginLeft: 10 }}
                  >
                    <Download size={18} />
                  </button>
                </td>
              </tr>
            ))}
          </AgroDocTable>
          </div>
          <div className="grid gap-3 sm:hidden">
            {visible.map((x) => (
              <article key={x.id} className="min-w-0 rounded-2xl border border-[#d9e8df] bg-white p-4">
                <button type="button" className="block w-full break-all text-left font-bold text-[#143d31]" onClick={() => setSelected(x)}>
                  {x.nome}
                </button>
                <p className="mt-2 break-words text-sm text-slate-600">OS: {x.ordemServicoNumero || "—"}</p>
                <p className="mt-1 text-sm text-slate-600">
                  Data: {new Date(x.uploadedAt).toLocaleDateString("pt-BR")}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={() => setSelected(x)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#bcd5c6] px-3 font-semibold text-[#176a4c]">
                    <Eye size={18} /> Visualizar
                  </button>
                  <button type="button" onClick={() => void openDocument(x, true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#bcd5c6] px-3 font-semibold text-[#176a4c]">
                    <Download size={18} /> Baixar
                  </button>
                </div>
              </article>
            ))}
          </div>
          {!visible.length && (
            <AgroDocEmpty>
              {loading
                ? "Consultando arquivos..."
                : os
                  ? "Nenhum documento corresponde aos filtros."
                  : "Selecione uma OS para consultar os documentos."}
            </AgroDocEmpty>
          )}
        </AgroDocCard>
        {selected&&<AgroDocCard
          title={selected?.nome || "Visualização do documento"}
          icon={FileText}
        >
          {selected ? (
            <>
              <AgroDocFilePreview document={selected} />
              <div className="agro-facts">
                <div>
                  <span>Tipo</span>
                  <b>{documentLabel(selected.tipo)}</b>
                </div>
                <div>
                  <span>OS vinculada</span>
                  <b>{selected.ordemServicoNumero || "—"}</b>
                </div>
                <div>
                  <span>Data</span>
                  <b>
                    {new Date(selected.uploadedAt).toLocaleDateString("pt-BR")}
                  </b>
                </div>
                <div>
                  <span>Enviado por</span>
                  <b>{selected.uploadedBy || "—"}</b>
                </div>
                <div>
                  <span>Tamanho</span>
                  <b>{formatFileSize(selected.sizeBytes)}</b>
                </div>
              </div>
              <div className="agro-actions">
                <button
                  className="agro-button agro-button-primary"
                  onClick={() => void openDocument(selected)}
                >
                  <Eye size={16} />
                  Visualizar
                </button>
                <button
                  className="agro-button"
                  onClick={() => void openDocument(selected, true)}
                >
                  <Download size={16} />
                  Baixar
                </button>
              </div>
              <p style={{ fontSize: 11, marginTop: 12 }}>
                Acesso temporário e privado. O destinatário deve ter acesso à
                OS.
              </p>
              <button
                className="agro-button"
                style={{ marginTop: 8 }}
                onClick={() => {
                  void navigator.clipboard
                    .writeText(
                      `${window.location.origin}${ROOT}/documentos?osId=${encodeURIComponent(selected.ordemServicoId)}`,
                    )
                    .then(() =>
                      setError(
                        "Link interno copiado. O destinatário precisa entrar e ter acesso à OS.",
                      ),
                    )
                    .catch(() =>
                      setError(
                        "Não foi possível copiar. Abra a central pela OS.",
                      ),
                    );
                }}
              >
                <ExternalLink size={16} />
                Copiar link interno
              </button>
            </>
          ) : (
            <AgroDocEmpty>Selecione um arquivo para visualizar.</AgroDocEmpty>
          )}
        </AgroDocCard>}
      </div>}
      {os&&!readOnly&&<div
        className="agro-upload"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!os || readOnly) {
            setError("Selecione uma OS antes de anexar.");
            return;
          }
          const f = e.dataTransfer.files[0];
          if (f && !sendingRef.current) {
            fileOsRef.current = os;
            setFile(f);
            setUpload(true);
          }
        }}
      >
        <Upload />
        <button
          onClick={() => {
            setUpload(true);
            // O seletor de arquivo é exibido no diálogo de envio.
          }}
          disabled={!os || readOnly}
        >
          <b>Arraste arquivos ou clique para anexar</b>
        </button>
        <small>
          Arquivos autorizados · Google Drive até 2 GB; Supabase até 10 MB · OS obrigatória
        </small>
      </div>}
      {readOnly && selectedOrder && <p role="status">OS encerrada ou cancelada: somente consulta. Os documentos existentes continuam disponíveis.</p>}
      <dialog ref={uploadDialog} aria-label="Enviar documento" className="agrovoo-confirm-dialog" onCancel={e=>{e.preventDefault();cancelUpload();}}>
      {upload && !readOnly && (
        <section className="agro-form">
          {error&&<p role="alert" className="agro-form-note">{error}</p>}
          <h2>Enviar documento para a OS selecionada</h2>
          <select
            aria-label="Categoria do anexo"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            {[
              "outro",
              "receituario",
              "mapa_aplicacao",
              "sarpas_autorizacao",
              "sisant_certidao",
              "relatorio_mapa",
              "registro_mapa",
              "seguro",
              "exame_piloto_anac",
              "avaliacao_risco",
              ...(cloudAvailable?["foto","video","historico_voo","relatorio_operacional"]:[]),
            ].map((t) => (
              <option key={t} value={t}>{documentLabel(t)}</option>
            ))}
          </select>
          <input
            ref={fileRef}
            disabled={busy}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp,.xlsx,.mp4,.mov,.zip,.kml,.kmz"
            onChange={(e) => { if (sendingRef.current) return; fileOsRef.current = os; const nextFile = e.target.files?.[0] || null; setFile(nextFile); setError(""); if (nextFile && /\.(?:kml|kmz)$/i.test(nextFile.name)) setType("mapa_aplicacao"); }}
          />
          {file && <p>{file.name}</p>}
          {!cloudAvailable && <p className="agro-form-note">Sem Drive conectado, anexos são armazenados no Supabase (até 10 MB).</p>}
          {progress!==null && <p role="status">Google Drive: {progress}% enviado</p>}
          <button
            className="agro-button agro-button-primary"
            disabled={
              !file ||
              !os || readOnly ||
              busy ||
              Boolean(file && file.size > 2 * 1024 * 1024 * 1024)
            }
            onClick={() => void send()}
          >
            {busy ? "Enviando..." : "Enviar arquivo"}
          </button>
          {file && file.size > 2 * 1024 * 1024 * 1024 && (
            <p role="alert">Arquivo maior que 2 GB.</p>
          )}
          <button className="agro-button" disabled={busy} onClick={cancelUpload}>
            Cancelar
          </button>
        </section>
      )}</dialog>
      {os&&<details id="agro-document-checklist" open={searchParams.get("checklist")==="1"} style={{ marginTop: 20 }}>
        <summary className="agro-button">
          Checklist documental e situação SARPAS
        </summary>
        <div className="agro-legacy">{os && <DroneDocumentsCenter key={`${os}:${reload}`} osId={os} readOnly={readOnly}/>}</div>
      </details>}
    </>
  );
}
function formatFileSize(bytes?: number | null) {
  if (bytes == null || !Number.isSafeInteger(bytes) || bytes < 0) return "—";
  const unit = bytes >= 1024 ** 3 ? "gigabyte" : bytes >= 1024 ** 2 ? "megabyte" : bytes >= 1024 ? "kilobyte" : "byte";
  const power = ["byte", "kilobyte", "megabyte", "gigabyte"].indexOf(unit);
  return new Intl.NumberFormat("pt-BR", { style: "unit", unit, unitDisplay: "short", maximumFractionDigits: 1 })
    .format(bytes / 1024 ** power);
}
export function AgroDocFilePreview({ document: d }: { document: Doc }) {
  const extension = d.nome.split(".").pop()?.toLowerCase();
  if (!d.url) return <AgroDocEmpty>Prévia indisponível.</AgroDocEmpty>;
  if (["png", "jpg", "jpeg", "webp"].includes(extension || ""))
    return <img className="agro-doc-preview" src={d.url} alt={d.nome} />;
  if (extension === "kml" || extension === "kmz") return <AgroDocMapPreview name={d.nome} url={d.url} />;
  if (extension === "mp4" || extension === "mov")
    return (
      <video key={d.url} className="agro-doc-preview w-full" controls playsInline preload="metadata" src={d.url} aria-label={d.nome}>
        Use o botão Baixar para reproduzir este vídeo.
      </video>
    );
  if (extension === "pdf")
    return (
      <div>
        <p className="mb-3 text-sm">Se o navegador bloquear a prévia, <a href={d.url} target="_blank" rel="noopener noreferrer" className="font-bold underline">abra o PDF em outra aba</a> ou use o download autorizado. O link pode expirar; recarregue os documentos se necessário.</p>
        <iframe className="agro-doc-preview" src={d.url} title={`Prévia de ${d.nome}`} sandbox="allow-same-origin" />
      </div>
    );
  return (
    <div className="agro-doc-preview agro-empty">
      <FileText size={50} />
      Prévia disponível pelo download autorizado.
    </div>
  );
}
