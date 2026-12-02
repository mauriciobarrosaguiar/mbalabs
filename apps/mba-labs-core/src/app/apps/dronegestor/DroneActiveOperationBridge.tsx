"use client";

import { useLayoutEffect, useState, type ReactNode } from "react";
import { createSupabaseClient } from "@mba-labs/shared/supabase/client";

const MISSION_KEY = "dronegestor:mission:v2";
const STATUS_KEY = "dronegestor:missionStatus:v4";
const ACTIVE_KEY = "dronegestor:activeMissionContext:v1";
const OWNER_KEY = "dronegestor:deviceOwner:v1";
const BACKUP_PREFIX = "dronegestor:userBackup:v1:";
const SESSION_EVENT_KEY = "dronegestor:sessionInvalidation:v1";

function backupKey(owner: string) {
  return `${BACKUP_PREFIX}${encodeURIComponent(owner)}`;
}

function operationalKeys() {
  const keys: string[] = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (key?.startsWith("dronegestor:") && key !== OWNER_KEY && key !== SESSION_EVENT_KEY && !key.startsWith(BACKUP_PREFIX)) keys.push(key);
  }
  return keys;
}

function saveOwnerState(owner: string) {
  if (!owner) return;
  const entries = operationalKeys().map((key) => [key, localStorage.getItem(key)] as const);
  localStorage.setItem(backupKey(owner), JSON.stringify(Object.fromEntries(entries)));
}

function clearOperationalState() {
  operationalKeys().forEach((key) => localStorage.removeItem(key));
}

function restoreOwnerState(owner: string) {
  const restored = readJson<Record<string, string | null>>(backupKey(owner), {});
  Object.entries(restored).forEach(([key, value]) => {
    if (key.startsWith("dronegestor:") && key !== OWNER_KEY && key !== SESSION_EVENT_KEY && !key.startsWith(BACKUP_PREFIX) && typeof value === "string") localStorage.setItem(key, value);
  });
}

function switchOwner(nextOwner: string) {
  const previousOwner = localStorage.getItem(OWNER_KEY) || "";
  if (previousOwner === nextOwner) return;
  if (!previousOwner) {
    localStorage.setItem(OWNER_KEY, nextOwner);
    saveOwnerState(nextOwner);
    return;
  }
  if (previousOwner) saveOwnerState(previousOwner);
  clearOperationalState();
  restoreOwnerState(nextOwner);
  localStorage.setItem(OWNER_KEY, nextOwner);
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) as T : fallback;
  } catch {
    return fallback;
  }
}

function activeStatus() {
  const status = String(readJson(STATUS_KEY, "rascunho") || "rascunho");
  const started = Boolean(readJson("dronegestor:started:v3", false));
  return started || ["preparacao", "em_preparacao", "em_execucao", "pausada", "suspensa", "pendente_regularizacao", "pendente_sync", "finalizada"].includes(status);
}

function compactMission(source: Record<string, any>) {
  const keep = [
    "ordemServicoId", "ordemServicoNumero", "clienteId", "clienteNome", "fazendaId", "fazendaNome",
    "municipio", "uf", "talhaoId", "talhaoNome", "cultura", "alvo", "tipoAtividade", "area", "drone",
    "registroAnac", "pontaModelo", "volume", "tanque", "faixa", "velocidadeKmh", "alturaM", "produtos",
    "sarpasSituacao", "sarpasNumero", "sarpasConfirmado"
  ];
  return Object.fromEntries(keep.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));
}

function syncActiveContext() {
  const mission = readJson<Record<string, any>>(MISSION_KEY, {});
  if (mission?.ordemServicoId) {
    localStorage.setItem(ACTIVE_KEY, JSON.stringify(compactMission(mission)));
    localStorage.setItem("dronegestor:activeOsId:v1", String(mission.ordemServicoId));
    return;
  }

  if (!activeStatus()) return;
  const remembered = readJson<Record<string, any>>(ACTIVE_KEY, {});
  if (!remembered?.ordemServicoId) return;
  localStorage.setItem(MISSION_KEY, JSON.stringify({ ...mission, ...remembered }));
  localStorage.setItem("dronegestor:updatedAt:v2", new Date().toISOString());
}

type BridgeStatus = "checking" | "ready" | "changed" | "unavailable";

export function DroneActiveOperationBridge({
  authUserId,
  deviceOwner,
  children,
}: {
  authUserId: string;
  deviceOwner: string;
  children: ReactNode;
}) {
  const [status, setStatus] = useState<BridgeStatus>("checking");

  useLayoutEffect(() => {
    let active = true;
    let ownsDevice = false;
    let sessionEvent: string | null = null;
    const stop = (reason: "changed" | "unavailable") => {
      if (!active) return;
      active = false;
      setStatus(reason);
    };

    const initialize = () => {
      if (!active || ownsDevice) return;
      try {
        sessionEvent = localStorage.getItem(SESSION_EVENT_KEY);
        switchOwner(deviceOwner);
        syncActiveContext();
        saveOwnerState(deviceOwner);
        ownsDevice = true;
        setStatus("ready");
      } catch {
        stop("unavailable");
      }
    };
    const persist = () => {
      if (!active || !ownsDevice) return;
      try {
        if (localStorage.getItem(OWNER_KEY) !== deviceOwner || localStorage.getItem(SESSION_EVENT_KEY) !== sessionEvent) {
          stop("changed");
          return;
        }
        syncActiveContext();
        saveOwnerState(deviceOwner);
      } catch {
        stop("unavailable");
      }
    };

    const { auth } = createSupabaseClient();
    const checkSession = (userId: string | undefined) => {
      if (!active) return;
      if (userId && userId === authUserId) {
        initialize();
      } else if (!userId && !navigator.onLine) {
        try {
          if (localStorage.getItem(OWNER_KEY) === deviceOwner) initialize();
          else stop("changed");
        } catch {
          stop("unavailable");
        }
      } else {
        stop("changed");
      }
    };
    const { data: { subscription } } = auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        stop("changed");
        return;
      }
      checkSession(session?.user.id);
    });

    const onFocus = () => {
      persist();
      if (!active || !navigator.onLine) return;
      void auth.getSession().then(({ data, error }) => {
        if (!error) checkSession(data.session?.user.id);
      }).catch(() => {});
    };
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea === localStorage && event.key === SESSION_EVENT_KEY) {
        stop("changed");
        return;
      }
      if (event.storageArea === localStorage && (event.key === OWNER_KEY || event.key === null)) persist();
    };
    // Server-side cookie removal does not emit Supabase's browser SIGNED_OUT event.
    // Broadcast intent before submitting any logout form within the AgroVoo page.
    const onSubmit = (event: Event) => {
      const form = event.target as HTMLFormElement | null;
      if (typeof form?.getAttribute !== "function" || form.getAttribute("action") !== "/sair") return;
      try {
        localStorage.setItem(SESSION_EVENT_KEY, `${Date.now()}:${Math.random()}`);
      } catch {
        // Never prevent the server logout when browser storage is unavailable.
      }
    };
    const timer = window.setInterval(persist, 700);
    window.addEventListener("focus", onFocus);
    window.addEventListener("pageshow", onFocus);
    window.addEventListener("online", onFocus);
    window.addEventListener("storage", onStorage);
    window.addEventListener("submit", onSubmit, true);
    return () => {
      active = false;
      subscription.unsubscribe();
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pageshow", onFocus);
      window.removeEventListener("online", onFocus);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("submit", onSubmit, true);
    };
  }, [authUserId, deviceOwner]);

  if (status === "ready") return children;
  if (status === "checking") return <p className="p-4" role="status">Verificando sessão do AgroVoo…</p>;

  return (
    <div className="fixed inset-0 z-[9999] grid place-items-center bg-slate-950/70 p-4" role="alertdialog" aria-modal="true" aria-labelledby="drone-device-error-title">
      <section className="w-full max-w-md rounded-3xl bg-white p-6 text-slate-950 shadow-2xl">
        <h2 id="drone-device-error-title" className="text-xl font-black">
          {status === "changed" ? "A sessão do AgroVoo mudou" : "Não foi possível carregar os dados locais"}
        </h2>
        <p className="mt-3 text-sm leading-6 text-slate-700">Recarregue a página para abrir o AgroVoo com a sessão atual.</p>
        <button type="button" autoFocus onClick={() => window.location.reload()} className="mt-5 min-h-12 w-full rounded-xl bg-emerald-700 px-4 font-black text-white">Recarregar página</button>
      </section>
    </div>
  );
}
