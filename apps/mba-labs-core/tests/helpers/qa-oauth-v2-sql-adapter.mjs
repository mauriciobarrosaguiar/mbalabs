// Synthetic session and SQL-only adapter for actual handlers in disposable PGlite.
export const state={db:null,owner:null,user:'00000000-0000-4000-8000-000000000003'};
export async function getSessionProfile(){return {user:{id:state.user},profile:{id:state.user,empresa_id:state.owner,status:'ativo',tipo:'admin_master'},appsLiberados:[],permissoes:{}};}
export const canManageDroneGestor=()=>true;
const ident=s=>{if(!/^[a-z_][a-z_0-9]*$/.test(s))throw Error('unsafe fixture identifier');return '"'+s+'"';};
const val=v=>v&&typeof v==='object'&&!(v instanceof Date)?JSON.stringify(v):v;
const normalize=v=>JSON.parse(JSON.stringify(v,(_,x)=>typeof x==='bigint'?String(x):x));
async function q(sql,params){try{return {data:normalize((await state.db.query(sql,params.map(val))).rows),error:null};}catch(e){return {data:null,error:{code:e.code,message:e.message}};}}
export function createSupabaseAdminClient(){return {
 async rpc(name,args={}){const keys=Object.keys(args);const result=await q('SELECT public.'+ident(name)+'('+keys.map((k,i)=>ident(k)+'=> $'+(i+1)).join(',')+') AS value',Object.values(args));return {data:result.data?.[0]?.value??null,error:result.error};},
 from(table){let fields='*',pred=[],params=[],lim=null,ins=null;const b={
 select(s){fields=s==='*'?'*':s.split(',').map(ident).join(',');return b;},
 eq(k,v){params.push(v);pred.push(ident(k)+'=$'+params.length);return b;},
 limit(n){lim=n;return b;},
 insert(row){ins=row;return b;},
 async execute(){if(ins){const ks=Object.keys(ins);return q('INSERT INTO public.'+ident(table)+'('+ks.map(ident).join(',')+') VALUES('+ks.map((_,i)=>'$'+(i+1)).join(',')+')',Object.values(ins));}
 return q('SELECT '+fields+' FROM public.'+ident(table)+(pred.length?' WHERE '+pred.join(' AND '):'')+(lim?' LIMIT '+Number(lim):''),params);},
 async maybeSingle(){const z=await b.execute();return {data:z.data?.[0]??null,error:z.error};},
 then(resolve,reject){return b.execute().then(resolve,reject);}
 };return b;
 }
};}
