export type TransferGrant = {
  purpose: "google-identity-transfer"; sourceId: string; subject: string;
  sourceVersion: string; sourceOwnerType: string; sourceOwnerId: string;
  targetOwnerType: string; targetOwnerId: string; actorId: string; expires: number;
};
export function validateTransferGrant(value: unknown, target: {owner_type:string;owner_id:string}, subject?:string): TransferGrant {
  const g=value as TransferGrant;
  if(!g || g.purpose!=="google-identity-transfer" || !Number.isFinite(g.expires) || g.expires<=Date.now() ||
    g.expires>Date.now()+10*60*1000 || !g.sourceId || !g.sourceVersion || !g.subject || !g.actorId ||
    !g.sourceOwnerId || !["empresa","usuario"].includes(g.sourceOwnerType) ||
    g.targetOwnerType!==target.owner_type || g.targetOwnerId!==target.owner_id ||
    (g.sourceOwnerType===g.targetOwnerType && g.sourceOwnerId===g.targetOwnerId) ||
    (subject!==undefined && g.subject!==subject)) throw new Error("Autorização de transferência inválida ou expirada.");
  return g;
}
