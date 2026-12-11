"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, QrCode, X } from "lucide-react";
import { parseCertificateQr } from "./qr-code";
import styles from "../treinamentos.module.css";

type Decoder = typeof import("jsqr").default;
const target = "/mba-treinamentos/validar";

function readFrame(source: CanvasImageSource, width: number, height: number, decode: Decoder, maxSize: number) {
  if (!width || !height) return null;
  const scale = Math.min(1, maxSize / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas indisponível");
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return decode(frame.data, frame.width, frame.height, { inversionAttempts: "attemptBoth" })?.data ?? null;
}

export default function CertificateScanner() {
  const video = useRef<HTMLVideoElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<number | null>(null);
  const generation = useRef(0);
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  function stopResources() {
    generation.current++;
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }

  useEffect(() => {
    const stop = () => {
      generation.current++;
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = null;
      stream.current?.getTracks().forEach(track => track.stop());
      stream.current = null;
    };
    window.addEventListener("pagehide", stop);
    return () => { window.removeEventListener("pagehide", stop); stop(); };
  }, []);

  function closeCamera() {
    stopResources();
    setActive(false);
    setBusy(false);
    setMessage("");
  }

  function submit(raw: string) {
    const code = parseCertificateQr(raw);
    if (!code) { setMessage("QR Code não reconhecido como certificado MBA. Confira o documento e tente novamente."); return false; }
    stopResources();
    setActive(false);
    window.location.assign(target + "?codigo=" + encodeURIComponent(code));
    return true;
  }

  async function startCamera() {
    stopResources();
    const token = generation.current;
    setActive(true);
    setBusy(true);
    setMessage("Solicitando acesso à câmera…");
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Câmera indisponível");
      const decode = (await import("jsqr")).default;
      if (token !== generation.current) return;
      const media = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      if (token !== generation.current || !video.current) { media.getTracks().forEach(track => track.stop()); return; }
      stream.current = media;
      const player = video.current;
      player.srcObject = media;
      await player.play();
      if (token !== generation.current) return;
      setBusy(false);
      setMessage("Aponte a câmera para o QR Code do certificado.");
      const scan = () => {
        if (token !== generation.current) return;
        try {
          if (player.readyState >= 2) {
            const raw = readFrame(player, player.videoWidth, player.videoHeight, decode, 1100);
            if (raw && submit(raw)) return;
          }
        } catch { setMessage("Não foi possível ler a imagem da câmera. Tente selecionar uma foto."); closeCamera(); setMessage("Não foi possível ler a imagem da câmera. Tente selecionar uma foto."); return; }
        timer.current = window.setTimeout(scan, 220);
      };
      scan();
    } catch (error) {
      if (token !== generation.current) return;
      stopResources();
      setActive(false);
      setBusy(false);
      setMessage(error instanceof DOMException && error.name === "NotAllowedError" ? "Acesso à câmera negado. Autorize nas configurações do navegador ou escolha uma foto." : "Não foi possível abrir a câmera. Escolha uma foto ou digite o código.");
    }
  }

  async function scanImage(file?: File) {
    if (!file) return;
    stopResources();
    const token = generation.current;
    setActive(false);
    setBusy(true);
    setMessage("Lendo QR Code da imagem…");
    let objectUrl = "";
    try {
      if (!file.type.startsWith("image/") || file.size > 25 * 1024 * 1024) throw new Error("Arquivo inválido");
      const decode = (await import("jsqr")).default;
      objectUrl = URL.createObjectURL(file);
      const image = new Image();
      image.src = objectUrl;
      await image.decode();
      if (token !== generation.current) return;
      const raw = readFrame(image, image.naturalWidth, image.naturalHeight, decode, 1800) ??
        readFrame(image, image.naturalWidth, image.naturalHeight, decode, 3000);
      if (raw) submit(raw);
      else setMessage("Nenhum QR Code legível encontrado. Selecione uma imagem nítida ou recorte a região do QR Code.");
    } catch {
      if (token === generation.current) setMessage("Não foi possível ler a imagem. Escolha uma foto ou captura de tela de até 25 MB.");
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      if (token === generation.current) setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  return <section className={styles.scanner} aria-label="Leitor de QR Code">
    <div className={styles.scanHeading}><QrCode size={26} aria-hidden="true"/><div><strong>Validar por QR Code</strong><p>Escaneie o certificado impresso ou selecione uma imagem do certificado digital.</p></div></div>
    <div className={styles.scanActions}>
      <button type="button" className={styles.primary} onClick={startCamera} disabled={busy || active}><Camera size={18} aria-hidden="true"/> Escanear com câmera</button>
      <button type="button" className={styles.secondary} onClick={() => fileInput.current?.click()} disabled={busy}><ImagePlus size={18} aria-hidden="true"/> Escolher imagem</button>
      <input ref={fileInput} type="file" accept="image/*" hidden onChange={event => void scanImage(event.target.files?.[0])}/>
    </div>
    {active && <div className={styles.cameraPanel}>
      <video ref={video} muted playsInline autoPlay aria-label="Imagem da câmera"/>
      <button type="button" className={styles.secondary} onClick={closeCamera}><X size={18} aria-hidden="true"/> Fechar câmera</button>
    </div>}
    {message && <p className={styles.scanMessage} role="status" aria-live="polite">{message}</p>}
    <p className={styles.scanPrivacy}>A leitura da câmera e das imagens acontece no seu dispositivo. Somente o código é enviado para consulta.</p>
    <div className={styles.scanDivider}><span>OU DIGITE O CÓDIGO</span></div>
  </section>;
}
