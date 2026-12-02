// Fixed fictitious fixtures. No arbitrary URLs, tenant selection or credential input.
export const qaCompanies = {
  p63: {company:'faaae6cf-30c7-4afe-9dff-d374bc6723d7',client:'0e175094-eb88-4f03-8aac-3a6bdb11c4c7',farm:'f5c17d24-60fc-41d7-aa96-040e29b7bbc5',plot:'c8e750a4-5e8b-4623-92fd-70c493180304',os:'45737de4-38ef-4af0-bdd1-ddd5a8ac6c6d',finance:'d9ffe170-6524-4dbc-8f81-52bd19e918ce',cloud:'63b813ec-6854-4f6f-9793-abe6bfdf36cf'},
  p64: {company:'0aceb255-f391-45e0-a3cd-00563a11e818',client:'09ce60f0-1516-4e76-a8e1-eec3e15720a6',farm:'eb6c0af2-c544-456d-991c-13018c21642e',plot:'dd8fc32c-ae00-40e4-a38f-c2af99656a9e',os:'a6c3349c-d741-4028-a3e3-fbb548de6474',finance:'18a40114-ddde-4d8a-b79d-1f3b202b8233',cloud:'689f2773-131a-4a36-bd17-f47eb1e6ff1f'},
} as const;
export type NegativeCase = {id:string;path:string;method:string;body?:unknown;form?:boolean;headers?:Record<string,string>;raw?:string;expected:number[]};
const prefix='/api/dronegestor/';
const mark='HOMOLOGACAO API NEGATIVA 20261201';
export function negativeCases(company:string, role:string): NegativeCase[] {
  const own=Object.values(qaCompanies).find(c=>c.company===company);
  if(!own)throw new Error('Empresa fora da homologação.');
  const other=own===qaCompanies.p63?qaCompanies.p64:qaCompanies.p63;
  const out:NegativeCase[]=[];
  const add=(id:string,path:string,method:string,body:unknown,expected=[403,404])=>out.push({id,path:prefix+path,method,body,expected});
  const finance={kind:'receita',description:mark,category:'HOMOLOGACAO',amount_cents:1,due_date:'2026-12-01'};
  // Cross-tenant: relationship creation, updates/deactivation and uploads.
  add('cross-create-farm','cadastros','POST',{type:'fazenda',empresa_id:other.company,data:{clienteId:other.client,nome:mark,municipio:'Palmas',uf:'TO'}});
  add('cross-create-os','cadastros','POST',{type:'os',empresa_id:other.company,data:{clienteId:other.client,fazendaId:other.farm,talhaoId:other.plot,areaHa:0.1}});
  for(const [type,entityId] of [['cliente',other.client],['os',other.os]]){
    add('cross-edit-'+type,'cadastros','PATCH',{type,entityId,data:type==='cliente'?{nome:mark}:{observacoes:mark}});
    add('cross-delete-'+type,'cadastros','DELETE',{type,entityId});
  }
  add('cross-edit-os-details','operacao-os','PATCH',{osId:other.os,responsavelPropriedade:mark,enderecoPropriedade:mark});
  out.push({id:'cross-document-upload',path:prefix+'documentos',method:'POST',body:{ordemServicoId:other.os,tipo:'outro'},form:true,expected:[403,404]});
  for(const method of ['PATCH','DELETE'])add('unsupported-document-'+method,'documentos',method,{osId:other.os,fileId:other.cloud},[405]);
  add('cross-drive-start','cloud/upload','POST',{action:'start',osId:other.os,category:'outro',name:mark+'.pdf',mimeType:'application/pdf',size:20,sha256:'0'.repeat(64)});
  for(const action of ['restart','complete'])add('cross-drive-'+action,'cloud/upload','POST',{action,documentId:other.cloud});
  out.push({id:'cross-drive-chunk',path:prefix+'cloud/upload',method:'PUT',raw:'TEST',headers:{'x-agrodoc-document-id':other.cloud,'content-range':'bytes 0-3/20'},expected:[403,404]});
  add('cross-drive-delete','cloud/file','DELETE',{id:other.cloud},[405]);
  add('cross-finance-create','financeiro','POST',{...finance,request_id:'9f5726dc-f611-4c99-bf28-826ea4c03061',os_id:other.os,scope_id:other.company});
  for(const action of ['editar','cancelar'])add('cross-finance-'+action,'financeiro','PATCH',{id:other.finance,action,data:finance});
  add('unsupported-finance-delete','financeiro','DELETE',{id:other.finance},[405]);
  if(['gestor_operacional','responsavel_tecnico','piloto','aplicador_caar'].includes(role)){
    add('role-global-create','administracao','POST',{},[403]);
    add('role-user-create','empresa/usuarios','POST',{},[403]);
    add('role-user-edit','empresa/usuarios','PATCH',{},[403]);
    add('role-finance-create','financeiro','POST',{...finance,request_id:'79699214-ac65-423d-a28a-66b81407d046'},[403]);
    for(const action of ['editar','cancelar'])add('role-finance-'+action,'financeiro','PATCH',{id:own.finance,action,data:finance},[403]);
  }
  if(['piloto','aplicador_caar'].includes(role)){
    for(const [type,entityId] of [['cliente',own.client],['os',own.os]]){
      add('pilot-create-'+type,'cadastros','POST',{type,data:{nome:mark,clienteId:own.client,fazendaId:own.farm,talhaoId:own.plot,areaHa:0.1}},[403]);
      add('pilot-edit-'+type,'cadastros','PATCH',{type,entityId,data:{nome:mark,areaHa:0.2}},[403]);
      add('pilot-delete-'+type,'cadastros','DELETE',{type,entityId},[403]);
    }
    add('pilot-regularize','operacao-os','PATCH',{osId:own.os,responsavelPropriedade:mark,enderecoPropriedade:mark},[403]);
    add('pilot-close','fechamento','POST',{osId:own.os,action:'encerrar'},[403]);
    out.push({id:'pilot-other-os-upload',path:prefix+'documentos',method:'POST',body:{ordemServicoId:'d916cc09-7fbc-45a2-ba00-b0fe35720dd9',tipo:'outro'},form:true,expected:[403,404]});
  }
  return out;
}
