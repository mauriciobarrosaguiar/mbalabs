// In-memory adapter used only by preflight tests. No external requests.
export const qa={rows:[],assignedId:"pilot",osStatus:"preparacao"};
export async function getSessionProfile(){return {user:{id:"auth"},profile:{id:"pilot",tipo:"usuario",empresa_id:"company"},appsLiberados:[{slug:"dronegestor",canAccess:true}],permissoes:[{appSlug:"dronegestor",perfil:"piloto"}]};}
class Query {
 constructor(){this.conditions=[];this.max=Infinity;this.single=false;}
 select(){return this}
 insert(row){qa.rows.unshift(row);return Promise.resolve({data:null,error:null});}
 eq(k,v){this.conditions.push(row=>row[k]===v);return this}
 contains(k,v){this.conditions.push(row=>Object.entries(v).every(([key,value])=>row[k]?.[key]===value));return this}
 order(){return this}
 limit(n){this.max=n;return this}
 maybeSingle(){this.single=true;return this}
 then(resolve,reject){const rows=qa.rows.filter(r=>this.conditions.every(fn=>fn(r))).slice(0,this.max);return Promise.resolve({data:this.single?rows[0]??null:rows,error:null}).then(resolve,reject)}
}
export function createSupabaseAdminClient(){return {from(){return new Query()}}}
export function scopeDroneOsQuery(q,c){return q.eq("empresa_id",c.empresaId)}
export async function requireDroneOsAccess(_admin,_current,osId){if(osId!=="OS-QA")throw Error("Unknown OS");return {data:{status:qa.osStatus,pilotoResponsavelId:qa.assignedId,pilotoResponsavelNome:"Pilot QA"}}}
export function droneOsErrorResponse(){return null}
