// Serialize only fields accepted by the planning endpoint. A reloaded plan also
// contains server-owned drone metadata and product IDs, which must not be sent.
type EditablePlan = {
  tipoAtividade:string; equipamentoId:string; pontaModelo:string;
  volume:string|number; tanque:string|number; faixa:string|number;
  velocidadeKmh:string|number; alturaM:string|number;
  produtos:Array<{nome:string;dose:string|number;unidade:string}>;
};
export function buildDronePlanPatch(osId:string,expectedUpdatedAt:string|null,draft:EditablePlan){
  const {tipoAtividade,equipamentoId,pontaModelo,volume,tanque,faixa,velocidadeKmh,alturaM,produtos}=draft;
  return {osId,expectedUpdatedAt,tipoAtividade,equipamentoId,pontaModelo,volume,tanque,faixa,velocidadeKmh,alturaM,
    produtos:produtos.map(({nome,dose,unidade})=>({nome,dose,unidade}))};
}
