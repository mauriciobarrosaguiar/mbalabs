"use client";

import { useEffect } from "react";
import { droneSyncAcknowledgement, droneSyncDecision } from "@/lib/dronegestor-sync-guard";

const REVISION_KEY = "dronegestor:syncRevision:v4";
const LEGACY_REVISION_KEY = "dronegestor:serverRevision:v4";
const DIRTY_KEY = "dronegestor:syncDirty:v4";
const CONFLICT_KEY = "dronegestor:syncConflict:v4";
const ACK_KEY = "dronegestor:syncAcknowledged:v1";
const OWNER_KEY = "dronegestor:deviceOwner:v1";

const STORAGE = {
  mission: "dronegestor:mission:v2",
  settings: "dronegestor:settings:v2",
  calibration: "dronegestor:calibration:v2",
  checklist: "dronegestor:checklist:v2",
  occurrences: "dronegestor:occurrences:v2",
  weather: "dronegestor:weather",
  mapEvidence: "dronegestor:mapEvidence:v1",
  progressHa: "dronegestor:progress:v2",
  tankRecords: "dronegestor:tankRecords:v4",
  insightAccepted: "dronegestor:insightAccepted:v2",
  riskAccepted: "dronegestor:riskAccepted:v2",
  currentView: "dronegestor:view:v3",
  operationStarted: "dronegestor:started:v3",
  paused: "dronegestor:paused:v3",
  missionStatus: "dronegestor:missionStatus:v4",
  startedAt: "dronegestor:startedAt:v4",
  endedAt: "dronegestor:endedAt:v4"
} as const;

type LocalState = Record<keyof typeof STORAGE, unknown>;
export type DroneSyncConflict = {
  remoteRevision: number;
  remoteState: Record<string, unknown> | null;
  detectedAt: string;
};

function safeParse(value: string | null) {
  if (value === null) return null;
  try { return JSON.parse(value); } catch { return value; }
}

export function snapshotDroneLocalState(overrides: Partial<LocalState> = {}) {
  const state = {} as LocalState;
  for (const [name, key] of Object.entries(STORAGE) as Array<[keyof typeof STORAGE, string]>) {
    state[name] = safeParse(localStorage.getItem(key));
  }
  return { ...state, ...overrides };
}

export function getDroneSyncConflict(): DroneSyncConflict | null {
  try {
    const raw = localStorage.getItem(CONFLICT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DroneSyncConflict;
    if (!Number.isFinite(parsed?.remoteRevision)) return null;
    return parsed;
  } catch { return null; }
}

function fingerprint(value: unknown) {
  const normalize=(v:unknown):unknown=>Array.isArray(v)?v.map(normalize):v&&typeof v==="object"?Object.fromEntries(Object.entries(v as Record<string,unknown>).sort(([a],[b])=>a.localeCompare(b)).map(([k,item])=>[k,normalize(item)])):v;
  if(!value||typeof value!=="object")return JSON.stringify(value);
  const {currentView: _view,...operation}=value as Record<string,unknown>;
  return JSON.stringify(normalize(operation));
}
function localRevision() {
  const current = Number(localStorage.getItem(REVISION_KEY) || localStorage.getItem(LEGACY_REVISION_KEY) || 0);
  return Number.isFinite(current) && current >= 0 ? Math.trunc(current) : 0;
}
function setLocalRevision(revision: number) {
  localStorage.setItem(REVISION_KEY, String(Math.max(0, Math.trunc(revision))));
  localStorage.removeItem(LEGACY_REVISION_KEY);
}
function rememberAcknowledged(revision: number, state: unknown) {
  try {
    const owner = localStorage.getItem(OWNER_KEY);
    if (!owner) return;
    localStorage.setItem(ACK_KEY, JSON.stringify({ owner, revision, fingerprint: fingerprint(state) }));
  } catch {
    // If storage is full, fall back to explicit conflict resolution rather than guessing.
    localStorage.removeItem(ACK_KEY);
  }
}
function acknowledgedFingerprint(revision: number): string | null {
  try {
    const ack = JSON.parse(localStorage.getItem(ACK_KEY) || "null");
    return ack?.owner === localStorage.getItem(OWNER_KEY) && ack?.revision === revision && typeof ack.fingerprint === "string" ? ack.fingerprint : null;
  } catch { return null; }
}
function markDirty(value: boolean) { localStorage.setItem(DIRTY_KEY, value ? "1" : "0"); }
function isDirty() { return localStorage.getItem(DIRTY_KEY) === "1"; }

function applyRemoteState(state: Record<string, unknown>, revision: number) {
  for (const [name, key] of Object.entries(STORAGE) as Array<[keyof typeof STORAGE, string]>) {
    if (name === "currentView" || !(name in state)) continue;
    const value = state[name];
    if (value === undefined) continue;
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  }
  setLocalRevision(revision);
  rememberAcknowledged(revision, state);
  markDirty(false);
  localStorage.removeItem(CONFLICT_KEY);
}

function meaningfulLocalState() {
  const state = snapshotDroneLocalState();
  const mission = state.mission && typeof state.mission === "object" ? state.mission as Record<string, unknown> : null;
  return Boolean(
    mission && (mission.cultura || mission.area || mission.ordemServicoId) ||
    state.operationStarted || Number(state.progressHa || 0) > 0 ||
    (Array.isArray(state.tankRecords) && state.tankRecords.length > 0)
  );
}

function saveConflict(remoteRevision: number, remoteState: Record<string, unknown> | null) {
  const conflict: DroneSyncConflict = { remoteRevision, remoteState, detectedAt: new Date().toISOString() };
  localStorage.setItem(CONFLICT_KEY, JSON.stringify(conflict));
  window.dispatchEvent(new CustomEvent("dronegestor:sync-conflict", { detail: conflict }));
}

async function pushState(baseRevision: number, allowRetry = true): Promise<{conflict:boolean;revision:number}> {
  const sentOwner = localStorage.getItem("dronegestor:deviceOwner:v1");
  const sentState = snapshotDroneLocalState();
  const sentFingerprint = fingerprint(sentState);
  const response = await fetch("/api/dronegestor/state", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ state: sentState, baseRevision }),
    cache: "no-store"
  });
  const payload = await response.json().catch(() => null);
  const acknowledgement = droneSyncAcknowledgement(sentOwner, localStorage.getItem("dronegestor:deviceOwner:v1"), sentFingerprint, fingerprint(snapshotDroneLocalState()));
  if (!acknowledgement.sameOwner) throw new Error("A sessão mudou durante a sincronização.");
  if (response.status === 409) {
    const remote=payload?.state;
    const revision=Number(payload?.revision);
    if(remote && typeof remote==="object" && Number.isFinite(revision)) {
      const localFp=fingerprint(snapshotDroneLocalState());
      const decision=droneSyncDecision(localFp,fingerprint(remote),acknowledgedFingerprint(baseRevision));
      if(decision==="equal"){
        setLocalRevision(revision);rememberAcknowledged(revision,remote);markDirty(false);localStorage.removeItem(CONFLICT_KEY);
        window.dispatchEvent(new CustomEvent("dronegestor:sync-conflict",{detail:null}));
        return { conflict:false,revision };
      }
      if(decision==="cloud"){
        applyRemoteState(remote,revision);window.location.reload();return {conflict:false,revision};
      }
      if(decision==="local" && allowRetry){
        setLocalRevision(revision);rememberAcknowledged(revision,remote);
        return pushState(revision,false);
      }
    }
    saveConflict(Number(payload?.revision || 0), payload?.state && typeof payload.state === "object" ? payload.state : null);
    return { conflict: true, revision: Number(payload?.revision || 0) };
  }
  if (!response.ok) throw new Error(payload?.error || "Falha ao sincronizar Agrovoo.");
  const revision = Number(payload?.revision || baseRevision + 1);
  setLocalRevision(revision);
  rememberAcknowledged(revision,sentState);
  markDirty(!acknowledgement.unchanged);
  localStorage.removeItem(CONFLICT_KEY);
  return { conflict: false, revision };
}

/** Preserve the divergent version before an explicit choice; never bypass server CAS. */
export function resolveDroneSyncConflict(mode: "cloud" | "local") {
  const conflict=getDroneSyncConflict();
  if(!conflict?.remoteState) throw new Error("A cópia da nuvem está indisponível. Atualize a consulta.");
  const owner=localStorage.getItem(OWNER_KEY);
  if (!owner) throw new Error("Sessão indisponível. Entre novamente antes de resolver.");
  localStorage.setItem("dronegestor:syncConflictBackup:v1",JSON.stringify({owner,detectedAt:conflict.detectedAt,revision:conflict.remoteRevision,local:snapshotDroneLocalState(),cloud:conflict.remoteState}));
  if(mode==="cloud") applyRemoteState(conflict.remoteState,conflict.remoteRevision);
  else {
    setLocalRevision(conflict.remoteRevision);
    rememberAcknowledged(conflict.remoteRevision,conflict.remoteState);
    markDirty(true);
    localStorage.removeItem(CONFLICT_KEY);
  }
}

export async function finalizeDroneOperation(overrides: Partial<LocalState> = {}) {
  const response = await fetch("/api/dronegestor/state", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ state: snapshotDroneLocalState(overrides) }),
    cache: "no-store",
    keepalive: true
  });
  if (!response.ok) throw new Error("Falha ao registrar a operação concluída.");
  return response.json();
}

export function markDroneStateChanged() {
  markDirty(true);
  return new Date().toISOString();
}

export function DronePersistenceSync() {
  useEffect(() => {
    let disposed = false;
    const mountedOwner = localStorage.getItem("dronegestor:deviceOwner:v1");
    let syncing = false;
    let initialized = false;
    let baseline = fingerprint(snapshotDroneLocalState());

    async function hydrate() {
      try {
        const response = await fetch("/api/dronegestor/state", { cache: "no-store" });
        if (!response.ok) {
          initialized = true;
          baseline = fingerprint(snapshotDroneLocalState());
          return;
        }
        const payload = await response.json();
        if (disposed || mountedOwner !== localStorage.getItem("dronegestor:deviceOwner:v1")) return;
        const remoteRevision = Number(payload?.revision || 0);
        const currentRevision = localRevision();
        const remoteState = payload?.state && typeof payload.state === "object" ? payload.state as Record<string, unknown> : null;
        const localState = snapshotDroneLocalState();
        const localFp = fingerprint(localState);
        const remoteFp = remoteState ? fingerprint(remoteState) : "";

        if (!remoteState) {
          if (meaningfulLocalState()) {
            markDirty(true);
            const result = await pushState(0);
            if (result.conflict) { initialized = true; return; }
          } else {
            setLocalRevision(remoteRevision);
            markDirty(false);
          }
        } else if (currentRevision === 0 && !meaningfulLocalState()) {
          applyRemoteState(remoteState, remoteRevision);
          window.location.reload();
          return;
        } else if (localFp === remoteFp) {
          setLocalRevision(remoteRevision);rememberAcknowledged(remoteRevision,remoteState);markDirty(false);localStorage.removeItem(CONFLICT_KEY);
          window.dispatchEvent(new CustomEvent("dronegestor:sync-conflict",{detail:null}));
        } else if (remoteRevision !== currentRevision) {
          const decision=droneSyncDecision(localFp,remoteFp,acknowledgedFingerprint(currentRevision));
          if (decision === "cloud") {
            applyRemoteState(remoteState, remoteRevision);
            window.location.reload();
            return;
          }
          if (decision === "local") {
            setLocalRevision(remoteRevision);
            rememberAcknowledged(remoteRevision,remoteState);
            markDirty(true);
            await pushState(remoteRevision);
          } else {
            saveConflict(remoteRevision, remoteState);
          }
        } else if (localFp !== remoteFp) {
          markDirty(true);
          const result = await pushState(currentRevision);
          if (result.conflict) { initialized = true; return; }
        }

        initialized = true;
        baseline = fingerprint(snapshotDroneLocalState());
      } catch {
        initialized = true;
        baseline = fingerprint(snapshotDroneLocalState());
      }
    }

    async function sync() {
      if (disposed || mountedOwner !== localStorage.getItem("dronegestor:deviceOwner:v1") || syncing || !initialized || !navigator.onLine || getDroneSyncConflict()) return;
      const currentFingerprint = fingerprint(snapshotDroneLocalState());
      if (currentFingerprint !== baseline) {
        baseline = currentFingerprint;
        markDirty(true);
      }
      if (!isDirty()) return;
      syncing = true;
      try {
        const result = await pushState(localRevision());
        if (result.conflict) return;
        baseline = fingerprint(snapshotDroneLocalState());
      } catch {
        if (mountedOwner === localStorage.getItem("dronegestor:deviceOwner:v1")) markDirty(true);
      } finally {
        syncing = false;
      }
    }

    void hydrate();
    const interval = window.setInterval(() => void sync(), 4000);
    const onOnline = () => void sync();
    const onVisibility = () => { if (document.visibilityState === "hidden") void sync(); };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      disposed = true;
      window.clearInterval(interval);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
  return null;
}
