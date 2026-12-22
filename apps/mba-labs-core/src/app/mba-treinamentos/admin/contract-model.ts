import type {PaymentData} from "./payment-plan";
export const contractTitle="CONTRATO DE PRESTAÇÃO DE SERVIÇOS EDUCACIONAIS";
export const contractFields={
 "Contratada":"contratada","CPF/CNPJ da contratada":"documento_contratada","Endereço da contratada":"endereco_contratada","Contato da contratada":"contato_contratada",
 "Aluno":"aluno","CPF do aluno":"cpf_aluno","Endereço do aluno":"endereco_aluno","Contato do aluno":"contato_aluno","Data de nascimento":"nascimento_aluno","RG do aluno":"rg_aluno","Nacionalidade":"nacionalidade_aluno","Estado civil":"estado_civil_aluno","Profissão":"profissao_aluno","Qualificação complementar cadastrada":"qualificacao_aluno",
 "Identificação do aluno e contratante (automática)":"identificacao_aluno_contratante","Contratante / responsável":"contratante","Documento do contratante":"documento_contratante","Endereço e contato do contratante":"contato_contratante",
 "Curso":"curso","Turma":"turma","Local":"local","Datas":"datas","Carga horária":"horas","Serviços incluídos":"servicos","Instituição CAAR (se aplicável)":"caar",
 "Condições especiais":"observacoes",
} as const;
const previousStandardBody=`1. IDENTIFICAÇÃO DAS PARTES
CONTRATADA: {{contratada}}, CPF/CNPJ {{documento_contratada}}, endereço {{endereco_contratada}}, contato {{contato_contratada}}.
CONTRATANTE: {{contratante}}, CPF/CNPJ {{documento_contratante}}, endereço e contato {{contato_contratante}}.
ALUNO: {{aluno}}, CPF {{cpf_aluno}}, endereço {{endereco_aluno}}, contato {{contato_aluno}}.

2. OBJETO
Prestação de serviços educacionais de capacitação profissional: {{curso}}, turma {{turma}}, carga horária {{horas}}, modalidade presencial, local {{local}}, datas {{datas}}. Atividades teóricas e práticas supervisionadas e serviços incluídos: {{servicos}}.

3. VALORES E PAGAMENTO
O quadro financeiro integra este instrumento. A pré-matrícula compõe o valor contratado, não é cobrança adicional nem confirmação automática de recebimento. Acréscimos devem ser informados e aceitos previamente. Os pagamentos realizados serão comprovados por registros próprios.

4. OBRIGAÇÕES DA CONTRATADA
Prestar os serviços conforme a oferta, disponibilizar estrutura prevista, orientar tecnicamente e quanto à segurança e emitir o certificado conforme os requisitos previamente informados.

5. OBRIGAÇÕES DO CONTRATANTE E DO ALUNO
Fornecer dados verdadeiros, cumprir as condições de pagamento e participar das atividades, respeitando as orientações de segurança e zelando pelos equipamentos. Danos somente poderão ser cobrados após apuração e comprovação de responsabilidade, respeitados os direitos legais.

6. CANCELAMENTO, DESISTÊNCIA E REEMBOLSO
O contratante pode solicitar cancelamento pelo contato da contratada. Nas contratações fora do estabelecimento, aplica-se, quando cabível, o direito de arrependimento em sete dias, com restituição dos valores pagos. Fora dessa hipótese, na desistência imputável ao contratante, poderá ser prevista multa de até 20% do valor dos serviços não prestados, se justificada, proporcional e legalmente admissível, sem retenção automática da pré-matrícula ou cobrança cumulativa abusiva. Não se aplica multa quando houver descumprimento da fornecedora ou outra isenção legal. A apuração e restituição serão demonstradas ao contratante.

7. REMARCAÇÃO
Por clima, segurança, indisponibilidade técnica ou outro impedimento relevante, a contratada comunicará o motivo e oferecerá alternativa adequada. Em alteração relevante ou cancelamento, ficam preservadas as alternativas de remarcação ou restituição devidas ao consumidor.

8. CERTIFICAÇÃO
O certificado do curso livre depende dos requisitos de frequência, participação e aproveitamento informados na oferta. Não substitui registros, habilitações, autorizações de voo ou demais exigências legais. Formação e certificação CAAR, quando contratadas: {{caar}}. A responsabilidade pela formação CAAR é da instituição devidamente registrada identificada neste instrumento, sem atribuir à MBA autorizações que não possua.

9. PROTEÇÃO DE DADOS
Os dados pessoais serão tratados para execução contratual, gestão acadêmica, financeira e cumprimento de obrigações legais, observada a LGPD. A autorização de uso de imagem em publicidade é facultativa e separada deste contrato.

10. ASSINATURAS
As partes poderão formalizar o instrumento por assinatura física ou eletrônica externa que permita comprovar autoria e integridade.

11. CONDIÇÕES ESPECIAIS
{{observacoes}}

12. DISPOSIÇÕES GERAIS
Alterações dependem de concordância das partes. Controvérsias serão preferencialmente resolvidas de forma amigável, preservado o foro legalmente competente e todos os direitos legais do consumidor.`;
const payerLine="CONTRATANTE: {{contratante}}, CPF/CNPJ {{documento_contratante}}, endereço e contato {{contato_contratante}}.";
const studentLine="ALUNO: {{aluno}}, CPF {{cpf_aluno}}, endereço {{endereco_aluno}}, contato {{contato_aluno}}.";
const expandedStudentLine=studentLine.replace("{{contato_aluno}}.","{{contato_aluno}}{{qualificacao_aluno}}.");
const expandedStandardBody=previousStandardBody.replace(studentLine,expandedStudentLine);
export const initialContractBody=expandedStandardBody.replace(payerLine+"\n"+expandedStudentLine,"{{identificacao_aluno_contratante}}");
// Upgrade only the exact unmodified standard. Custom models keep administrator edits.
export const upgradeStandardBody=(body:string)=>body===previousStandardBody||body===expandedStandardBody?initialContractBody:body;
export type Provider={name:string;document:string;address:string;contact:string};
export type FinanceSnapshot=PaymentData & {received:number;deposit_received:number;seat:string};
export type ContractTemplate={version:number;title:string;body:string;provider:Provider;approved:boolean;created_at:string;logo_type:string};
export type ContractRecord={id:string;number:number;enrollment_id:string;parent_id:string|null;template_version:number;status:"rascunho"|"gerado"|"aguardando"|"assinado"|"cancelado";revision:number;title:string;body:string;finance:FinanceSnapshot;created_at:string;updated_at:string;signed_at:string|null;generated_at:string|null;cancelled_at:string|null};
export const statusLabel={rascunho:"Em edição",gerado:"Gerado",aguardando:"Aguardando assinatura",assinado:"Assinado",cancelado:"Cancelado"};
export const contractNumber=(n:number)=>"MBA-"+String(n).padStart(6,"0");
export function fillContract(body:string,fields:Record<string,string>){
 // Existing customized models can still contain the original standard identity lines.
 if(fields.identificacao_aluno_contratante){
  for(const line of [expandedStudentLine,studentLine])body=body.replace(payerLine+"\n"+line,"{{identificacao_aluno_contratante}}");
 }
 return body.replace(/\{\{([a-z_]+)\}\}/g,(_,key:string)=>fields[key]??"Não informado");
}
export function validTemplate(body:string){
 const keys=new Set<string>(Object.values(contractFields));
 return ![...body.matchAll(/\{\{([^{}]+)\}\}/g)].some(m=>!keys.has(m[1]));
}
export const address=(s:Record<string,unknown>)=>[s.street,s.address_number,s.complement,s.district,s.municipality,s.state,s.postal_code?"CEP "+s.postal_code:""].filter(Boolean).join(", ");

// Campos em branco pertencem ao contrato e podem ser completados na edição ou assinatura.
// Nunca substituímos documentos/endereços desconhecidos por dados fictícios.
export const contractBlank="________________";
export const knownProviderName="Maurício Barros de Aguiar — MBA Agro Drones";
export function contractValue(value:unknown){return typeof value==="string"&&value.trim()?value.trim():contractBlank;}
export function contractAddress(s:Record<string,unknown>){
 return [contractValue(s.street),"nº "+(value(s.address_number)||"SN"),s.complement,s.district,contractValue(s.municipality),contractValue(s.state),"CEP "+contractValue(s.postal_code)].filter(Boolean).join(", ");
}
const value=(v:unknown)=>typeof v==="string"?v.trim():"";
const civilLabels:Record<string,string>={solteiro:"Solteiro(a)",casado:"Casado(a)",divorciado:"Divorciado(a)",viuvo:"Viúvo(a)",uniao_estavel:"União estável",separado:"Separado(a)"};
export function mergeLinkedLead(student:Record<string,unknown>,lead?:Record<string,unknown>|null){
 return {...student,email:value(student.email)||value(lead?.email),phone:value(student.phone)||value(lead?.phone),municipality:value(student.municipality)||value(lead?.city),state:value(student.state)||value(lead?.uf)};
}
function sameCpf(a:unknown,b:unknown){
 const x=value(a).replace(/\D/g,""),y=value(b).replace(/\D/g,"");
 return x.length===11&&x===y;
}
export function contractPartyFields(s:Record<string,unknown>,p:Provider,options:{contractor:string;contractorDocument:string;contractorContact:string;minor:boolean;self?:boolean}){
 const a=contractAddress(s),contact=[s.email,s.phone].filter(Boolean).join(" / ");
 const birth=/^\d{4}-\d{2}-\d{2}$/.test(value(s.birth_date))?value(s.birth_date).split("-").reverse().join("/"):"";
 const rg=value(s.rg),nationality=value(s.nationality),civil=civilLabels[value(s.civil_status)]??value(s.civil_status),profession=value(s.profession);
 const additional=[birth&&"nascimento "+birth,rg&&"RG "+rg,nationality&&"nacionalidade "+nationality,civil&&"estado civil "+civil,profession&&"profissão "+profession].filter(Boolean);
 const override=Boolean(options.contractor||options.contractorDocument||options.contractorContact);
 const name=options.self?"":override?options.contractor:s.payer_name,doc=options.self?"":override?options.contractorDocument:s.payer_document,details=options.self?"":override?options.contractorContact:s.payer_contact;
 const sameDocument=sameCpf(doc,s.cpf);
 const distinct=options.minor||!options.self&&!sameDocument&&Boolean(name||doc||details);
 const fields={contratada:contractValue(p.name),documento_contratada:contractValue(p.document),endereco_contratada:contractValue(p.address),contato_contratada:contractValue(p.contact),
  aluno:contractValue(s.full_name),nascimento_aluno:contractValue(birth),rg_aluno:contractValue(rg),nacionalidade_aluno:contractValue(nationality),estado_civil_aluno:contractValue(civil),profissao_aluno:contractValue(profession),qualificacao_aluno:additional.length?", "+additional.join(", "):"",cpf_aluno:contractValue(s.cpf),endereco_aluno:a,contato_aluno:contractValue(contact),
  contratante:contractValue(distinct?sameDocument?null:name:s.full_name),documento_contratante:contractValue(distinct?sameDocument?null:doc:s.cpf),contato_contratante:distinct?contractValue(sameDocument?null:details):[a,contact].filter(Boolean).join(" / ")};
 const pupil=fillContract(expandedStudentLine,fields);
 return {...fields,responsavel_distinto:distinct?"sim":"nao",identificacao_aluno_contratante:distinct?fillContract(payerLine,fields)+"\n"+pupil:pupil.replace(/^ALUNO:/,"CONTRATANTE E ALUNO:")};
}

// Explicit refresh of standard identification lines only. Keep non-identity clauses,
// manual data absent from the registry, and any independently identified payer.
export function refreshStandardIdentity(body:string,fields:ReturnType<typeof contractPartyFields>,hasSeparatePayer:boolean,forceSelf=false){
 const lines=body.split("\n");
 const providerIndex=lines.findIndex(l=>l.startsWith("CONTRATADA: "+fields.contratada+", CPF/CNPJ "));
 if(providerIndex>=0){
  const doc=lines[providerIndex].slice(("CONTRATADA: "+fields.contratada+", CPF/CNPJ ").length).split(", endereço ")[0];
  if(doc===contractBlank||doc.replace(/\D/g,"")===fields.documento_contratada.replace(/\D/g,"")){
   if(fields.documento_contratada!==contractBlank)lines[providerIndex]=lines[providerIndex].replace("CPF/CNPJ "+contractBlank+", endereço ",()=>"CPF/CNPJ "+fields.documento_contratada+", endereço ");
   if(fields.endereco_contratada!==contractBlank)lines[providerIndex]=lines[providerIndex].replace(", endereço "+contractBlank+", contato ",()=>", endereço "+fields.endereco_contratada+", contato ");
   if(fields.contato_contratada!==contractBlank)lines[providerIndex]=lines[providerIndex].replace(", contato "+contractBlank+".",()=>", contato "+fields.contato_contratada+".");
  }
 }
 const studentIndex=lines.findIndex(l=>/^(?:ALUNO|CONTRATANTE E ALUNO): .+, CPF .+, endereço .+, contato .+\.$/.test(l));
 if(studentIndex<0)throw Error("Identificação personalizada: edite o texto do contrato para preservar suas alterações.");
 const match=lines[studentIndex].match(/^(?:ALUNO|CONTRATANTE E ALUNO): (.+?), CPF (.+?), endereço (.+?), contato (.+?)\.$/)!;
 const choose=(next:string,old:string)=>next===contractBlank||next.includes(contractBlank)&&!old.includes(contractBlank)?old:next;
 const previousContact=match[4].split(/, (?:nascimento|RG|nacionalidade|estado civil|profissão) /)[0];
 const previousQualification=match[4].slice(previousContact.length);
 const extras=new Map<string,string>();
 for(const m of previousQualification.matchAll(/, (nascimento|RG|nacionalidade|estado civil|profissão) (.*?)(?=, (?:nascimento|RG|nacionalidade|estado civil|profissão) |$)/g))extras.set(m[1],m[2]);
 for(const [label,field] of [["nascimento","nascimento_aluno"],["RG","rg_aluno"],["nacionalidade","nacionalidade_aluno"],["estado civil","estado_civil_aluno"],["profissão","profissao_aluno"]] as const)if(fields[field]!==contractBlank)extras.set(label,fields[field]);
 const qualifications=[...extras].map(([label,v])=>", "+label+" "+v).join("");
 const actual={...fields,aluno:choose(fields.aluno,match[1]),cpf_aluno:choose(fields.cpf_aluno,match[2]),endereco_aluno:choose(fields.endereco_aluno,match[3]),contato_aluno:choose(fields.contato_aluno,previousContact),qualificacao_aluno:qualifications};
 const studentText=fillContract(expandedStudentLine,actual);
 const payerIndex=lines.findIndex(l=>/^CONTRATANTE: .+, CPF\/CNPJ .+, endereço e contato .+\.$/.test(l));
 const payer=payerIndex>=0?lines[payerIndex].match(/^CONTRATANTE: (.+?), CPF\/CNPJ (.+?), endereço e contato (.+?)\.$/):null;
 // Compare the recorded identity, not just a shared name. Old contracts often
 // used the same name with both documents blank; that is safe to combine only
 // when the registry also says the student is the contractor.
 const oldSame=Boolean(payer&&(sameCpf(payer[2],match[2])||payer[1]===match[1]&&(payer[2]===match[2]||payer[2]===contractBlank)));
 const blankPayer=Boolean(payer&&payer[1]===contractBlank&&payer[2]===contractBlank);
 const self=fields.responsavel_distinto==="nao";
 if(self&&(forceSelf||!payer||oldSame||blankPayer)){
  lines[studentIndex]=studentText.replace(/^ALUNO:/,"CONTRATANTE E ALUNO:");
  if(payerIndex>=0)lines.splice(payerIndex,1);
 }else{
  lines[studentIndex]=studentText;
  const payerText=fillContract(payerLine,fields);
  if(!payer)lines.splice(studentIndex,0,payerText);
  else if(!self&&(oldSame||blankPayer||hasSeparatePayer&&(sameCpf(payer[2],fields.documento_contratante)||payer[1]===fields.contratante))){
   const same=payer[1]===fields.contratante;
   lines[payerIndex]=fillContract(payerLine,{...fields,documento_contratante:same?choose(fields.documento_contratante,payer[2]):fields.documento_contratante,contato_contratante:same?choose(fields.contato_contratante,payer[3]):fields.contato_contratante});
  }
 }
 return lines.join("\n");
}

export function contractSignatureLabels(body:string){
 const combined=/^CONTRATANTE E ALUNO:/m.test(body)&&!/^CONTRATANTE:/m.test(body)&&!/^ALUNO:/m.test(body);
 return combined?["Contratada","Contratante e aluno"]:["Contratada","Contratante / responsável","Aluno (quando distinto)"];
}
