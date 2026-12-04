// Candidato integrado às rotas; gate de revogação permanece desabilitado.
export type RevocationSnapshot = {
  ownerType: "empresa" | "usuario"; ownerId: string; connectionId: string;
  version: string; actorId: string;
};
export type RevocationStore = {
  reserve: (operationId: string, snapshot: RevocationSnapshot) => Promise<boolean>;
  readReservedRefreshToken: (operationId: string, snapshot: RevocationSnapshot) => Promise<string | null>;
  markSent: (operationId: string) => Promise<boolean>;
  releaseBeforeSend: (operationId: string) => Promise<boolean>;
  // Registra o aceite remoto duravelmente antes de concluir a desconexão local.
  recordAccepted: (operationId: string, actorId: string) => Promise<boolean>;
};
export type RevocationResult =
  | { state: "blocked" }
  | { state: "uncertain" }
  | { state: "accepted_pending_reconciliation" };

// No retry, no TTL, no fallback to local disconnect after an ambiguous response.
// Provider acceptance does not prove propagation; retain the durable reservation.
export async function revokeGoogleSafely(
  store: RevocationStore, snapshot: RevocationSnapshot, operationId: string,
  send: (refreshToken: string) => Promise<number>
): Promise<RevocationResult> {
  try {
    if (!await store.reserve(operationId, snapshot)) return { state: "blocked" };
  } catch { return { state: "uncertain" }; }
  let token: string | null;
  try {
    token = await store.readReservedRefreshToken(operationId, snapshot);
  } catch {
    // A database response may be ambiguous; do not unlock on a transport error.
    return { state: "uncertain" };
  }
  if (!token) {
    try {
      return await store.releaseBeforeSend(operationId) ? {state:"blocked"} : {state:"uncertain"};
    } catch { return {state:"uncertain"}; }
  }
  try {
    if (!await store.markSent(operationId)) return {state:"uncertain"};
    // Once marked, no automated path may release this reservation.
    if (await send(token) !== 200) return {state:"uncertain"};
    if (!await store.recordAccepted(operationId, snapshot.actorId)) return {state:"uncertain"};
    return {state:"accepted_pending_reconciliation"};
  } catch {
    return {state:"uncertain"};
  }
}

export async function requestGoogleRevocation(refreshToken: string): Promise<number> {
  const response = await fetch("https://oauth2.googleapis.com/revoke", {
    method:"POST", redirect:"error", cache:"no-store", signal:AbortSignal.timeout(15000),
    headers:{"Content-Type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({token:refreshToken})
  });
  return response.status;
}
