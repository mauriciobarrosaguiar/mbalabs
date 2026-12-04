import {PGlite} from '@electric-sql/pglite';
export const state={db:null,events:[],calls:0,onDrive:null,onRevoke:null,ctx:{owner_type:'empresa',owner_id:'QA-A',user_id:'qa',can_manage:true}};
export class CloudError extends Error {constructor(message,status=400){super(message);this.status=status;}}
export const cloudContext=async()=>state.ctx;
export const requireCloudManager=c=>{if(!c.can_manage)throw new CloudError('Denied',403);};
export const cloudScope=(q,c)=>q.eq('owner_type',c.owner_type).eq('owner_id',c.owner_id);
export const decryptCloud=s=>s;
export async function cloudConnection(c){return (await state.db.query("SELECT * FROM agrodoc_cloud_connections WHERE owner_type=$1 AND owner_id=$2 AND provider='google_drive'",[c.owner_type,c.owner_id])).rows[0]??null;}
export async function googleAccessToken(c){let connection=await cloudConnection(c);if(connection.status!=='connected')throw new CloudError('Disconnected',409);if(state.onRefresh)await state.onRefresh();return {token:(await cloudConnection(c)).access_token_encrypted,connection};}
export async function driveCall(token,path){state.calls++;state.path=path;await state.onDrive?.();return Response.json({});}
export async function cloudEvent(c,a){state.events.push(a);}
export function cloudDb(){return{from(table){if(table!=='agrodoc_cloud_connections')throw Error('Unexpected table');let vals={},filters=[];const q={update(v){vals=v;return q;},eq(k,v){filters.push([k,v]);return q;},is(k,v){filters.push([k,v]);return q;},select(){return q;},async maybeSingle(){const params=[];const p=v=>{params.push(v);return '$'+params.length;};const sets=Object.entries(vals).map(([k,v])=>k+'='+p(v)).join(',');const where=filters.map(([k,v])=>k+' IS NOT DISTINCT FROM '+p(v)).join(' AND ');try{const result=await state.db.query('UPDATE '+table+' SET '+sets+' WHERE '+where+' RETURNING id',params);return {data:result.rows[0]??null,error:null};}catch(error){return {data:null,error};}},then(a,b){return q.maybeSingle().then(a,b);}};return q;}};}
export async function init(){state.db=new PGlite();await state.db.exec("CREATE TABLE agrodoc_cloud_connections(id text,owner_type text,owner_id text,provider text,account_subject text,status text,updated_at text,access_token_encrypted text,refresh_token_encrypted text,root_folder_id text,last_tested_at text,last_error text,token_expires_at text); INSERT INTO agrodoc_cloud_connections VALUES('id-A','empresa','QA-A','google_drive','fake','connected','v1','token-1','refresh-1','root-1',null,null,null); INSERT INTO agrodoc_cloud_connections VALUES('id-B','empresa','QA-B','google_drive','other','connected','v1','other','other','root-B',null,null,null)");Object.assign(state,{events:[],calls:0,onDrive:null,onRefresh:null,onRevoke:null,ctx:{owner_type:'empresa',owner_id:'QA-A',user_id:'qa',can_manage:true}});}
export async function reconnect(){await state.db.exec("UPDATE agrodoc_cloud_connections SET updated_at='v2',access_token_encrypted='token-2',refresh_token_encrypted='refresh-2',root_folder_id='root-2',status='connected' WHERE id='id-A'");}

export const oauthFenceRpc=async()=>{throw Error('UNEXPECTED_FENCE');};
export const cloudRevocationPending=async()=>false;

export const googleSettings=async()=>({projectKey:'legacy'});
export const googleProjectConfigured=async()=>true;
