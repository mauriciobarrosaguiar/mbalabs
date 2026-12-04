// Temporary fail-closed release barrier. Do not enable until all legacy writers
// are fenced and the provider-side revocation workflow is homologated.
// Independent gates: enabling revocation must never enable identity transfer.
export function oauthRevocationEnabled(): boolean { return false; }
export function oauthDestructiveActionsEnabled(): boolean { return false; }
export const OAUTH_TRANSITION_MESSAGE = "Desconexão e transferência temporariamente indisponíveis durante a atualização segura do Google Drive. Nenhuma autorização foi revogada.";
