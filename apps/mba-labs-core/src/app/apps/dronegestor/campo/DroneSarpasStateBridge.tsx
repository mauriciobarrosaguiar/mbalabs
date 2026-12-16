"use client";

import { useEffect } from "react";

const MISSION_KEY = "dronegestor:mission:v2";

type Mission = {
  ordemServicoId?: string;
  ordemServicoNumero?: string;
  sarpasSituacao?: string;
  sarpasNumero?: string;
  sarpasConfirmado?: boolean;
  sarpasComprovanteAnexado?: boolean;
};

type CentralSarpas = {
  status?: string;
  numero?: string;
  updatedAt?: string;
} | null;

function readMission(): Mission {
  try {
    const parsed = JSON.parse(localStorage.getItem(MISSION_KEY) || "{}") as Mission;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeStateFromCentral(mission: Mission, central: CentralSarpas, comprovante: boolean) {
  const authorized = central?.status === "autorizado" && Boolean(String(central.numero || "").trim());
  const nextStatus = central?.status || "nao_solicitado";
  const nextNumber = String(central?.numero || "").trim();
  const alreadySame = mission.sarpasSituacao === nextStatus && mission.sarpasConfirmado === authorized && mission.sarpasComprovanteAnexado === comprovante && String(mission.sarpasNumero || "").trim() === nextNumber;
  if (alreadySame) return false;
  const next = {
    ...mission,
    sarpasSituacao: nextStatus,
    sarpasNumero: nextNumber,
    sarpasConfirmado: authorized,
    sarpasComprovanteAnexado: comprovante
  };
  localStorage.setItem(MISSION_KEY, JSON.stringify(next));
  localStorage.setItem("dronegestor:updatedAt:v2", new Date().toISOString());
  window.dispatchEvent(new CustomEvent("dronegestor:sarpas-updated", { detail: next }));
  return true;
}

export function DroneSarpasStateBridge() {
  useEffect(() => {
    let stopped = false;
    let inFlight = false;

    const sync = async () => {
      const mission = readMission();
      const osId = String(mission.ordemServicoId || "");
      if (!osId || stopped || inFlight) return;
      inFlight = true;

      // Central -> Campo: autorização, negação e revogação sempre atualizam a liberação local.
      try {
        const response = await fetch(`/api/dronegestor/sarpas?osId=${encodeURIComponent(osId)}`, { cache: "no-store" });
        const payload = await response.json().catch(() => null);
        const current = readMission();
        if (response.ok && payload?.ok && !stopped && current.ordemServicoId === osId) {
          writeStateFromCentral(current, payload.sarpas ?? null, payload.comprovanteAnexado === true);
        }
      } catch {
        // Não promove status local para autorização oficial.
      } finally { inFlight = false; }

    };

    void sync();
    const interval = window.setInterval(() => void sync(), 2500);
    const onFocus = () => void sync();
    window.addEventListener("focus", onFocus);
    window.addEventListener("pageshow", onFocus);
    return () => {
      stopped = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pageshow", onFocus);
    };
  }, []);

  return null;
}
