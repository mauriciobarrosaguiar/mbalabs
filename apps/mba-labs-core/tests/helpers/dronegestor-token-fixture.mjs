export const state={connection:null,writes:[],filters:[],saved:true,error:null};
export async function getSessionProfile(){return {user:null,profile:null};}
export function createSupabaseAdminClient(){return {from(){
 const q={update(payload){state.writes.push(payload);return q;},select(){return q;},eq(k,v){state.filters.push([k,v]);return q;},async maybeSingle(){return {data:state.writes.length?(state.saved?{id:'connection'}:null):state.connection,error:state.error};}};return q;
}};}
