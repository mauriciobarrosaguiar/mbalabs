export const state={writeError:null,used:[],existing:null,files:[],events:[],writes:0,folders:0,context:{user_id:'user-A',owner_type:'empresa',owner_id:'company-A',can_manage:true},saved:{state:'state-test',userId:'user-A',ownerType:'empresa',ownerId:'company-A',expires:4102444800000}};
export const cloudContext=async()=>state.context;
export const requireCloudManager=()=>{};
export const decryptCloud=()=>JSON.stringify(state.saved);
export const encryptCloud=()=>'<encrypted-test-only>';
export const googleSettings=()=>({redirectUri:'https://example.invalid/callback'});
export const googleTokens=async()=>({access_token:'test-only',refresh_token:'test-only',expires_in:3600,scope:'https://www.googleapis.com/auth/drive.file'});
export const ensureDriveFolder=async()=>{state.folders++;return 'test-root';};
export const cloudEvent=async(...args)=>state.events.push(args);
export const driveCall=()=>{throw Error('Unexpected call');};
export function cloudDb(){return {from(table){
 let write=false;
 const q={
  select(){return q;},eq(){return q;},in(){return q;},limit(){return q;},
  upsert(){write=true;state.writes++;return q;},
  async maybeSingle(){return {data:state.existing,error:null};},
  then(resolve,reject){return Promise.resolve(write?{error:state.writeError}: {data:table==='agrodoc_cloud_files'?state.files:state.used,error:null}).then(resolve,reject);}
 };return q;
}};}
