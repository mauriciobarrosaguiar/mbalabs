export const state={writeError:null,used:[],existing:null,files:[],events:[],writes:0,folders:0,context:{user_id:'user-A',owner_type:'empresa',owner_id:'company-A',can_manage:true},saved:{state:'state-test',userId:'user-A',ownerType:'empresa',ownerId:'company-A',expires:4102444800000,epoch:'0',projectKey:'legacy'}};
export const cloudContext=async()=>state.context;
export const requireCloudManager=c=>{if(!c.can_manage)throw Error('Denied');};
export const cloudScope=(q,c)=>q.eq('owner_type',c.owner_type).eq('owner_id',c.owner_id);
export const decryptCloud=()=>JSON.stringify(state.decoded??state.saved);
export const encryptCloud=()=>'<encrypted-test-only>';
export class CloudError extends Error {constructor(message,status=400){super(message);this.status=status;}}
export const googleSettings=()=>({projectKey:'legacy',clientId:'qa-client',redirectUri:'https://example.invalid/callback'});
export const googleTokens=async()=>{state.tokenCalls=(state.tokenCalls||0)+1;return ({access_token:'test-only',refresh_token:'test-only',expires_in:3600,scope:'https://www.googleapis.com/auth/drive.file'});};
export const oauthConsentEpoch=async()=>{if(state.blockConsent)throw Error('Nova autorização temporariamente indisponível.');return '0';};
export const googleTokenOperation=async(c,kind,guard,values,consume)=>{if(guard.epoch!=='0'||guard.projectKey!=='legacy'||state.blockConsent)throw Error('Sessão OAuth antiga ou operação concorrente.');return consume(await googleTokens(values),'synthetic-op');};
export const ensureDriveFolder=async()=>{state.folders++;return 'test-root';};
export const cloudEvent=async(...args)=>state.events.push(args);
export const driveCall=()=>{throw Error('Unexpected call');};
export function cloudDb(){return {rpc(){state.writes++;return Promise.resolve({data:!state.writeError,error:state.writeError});},from(table){
 let write=false;
 const q={
  select(){return q;},eq(){return q;},in(){return q;},limit(){return q;},
  upsert(){write=true;state.writes++;return q;},
  async maybeSingle(){return {data:state.existing,error:null};},
  then(resolve,reject){return Promise.resolve(write?{error:state.writeError}: {data:table==='agrodoc_cloud_files'?state.files:state.used,error:null}).then(resolve,reject);}
 };return q;
}};}
