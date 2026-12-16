/** An acknowledgement belongs only to the owner and exact snapshot sent. */
export function droneSyncAcknowledgement(sentOwner: string | null, currentOwner: string | null, sentState: string, currentState: string) {
  return { sameOwner: sentOwner === currentOwner, unchanged: sentState === currentState };
}

/** Compare the exact acknowledged snapshot, never just the revision or last editor. */
export function droneSyncDecision(local: string, remote: string, acknowledged: string | null): "equal" | "cloud" | "local" | "conflict" {
  if (local === remote) return "equal";
  if (acknowledged !== null && local === acknowledged) return "cloud";
  if (acknowledged !== null && remote === acknowledged) return "local";
  return "conflict";
}
