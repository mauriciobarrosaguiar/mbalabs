import type {PaymentData} from "./payment-plan";
export const contractTitle="CONTRATO DE PRESTAÇÃO DE SERVIÇOS EDUCACIONAIS";
export const contractFields={
 "Contratada":"contratada","CPF/CNPJ da contratada":"documento_contratada","Endereço da contratada":"endereco_contratada","Contato da contratada":"contato_contratada",
 "Aluno":"aluno","CPF do aluno":"cpf_aluno","Endereço do aluno":"endereco_aluno","Contato do aluno":"contato_aluno",
 "Contratante / responsável":"contratante","Documento do contratante":"documento_contratante","Endereço e contato do contratante":"contato_contratante",
 "Curso":"curso","Turma":"turma","Local":"local","Datas":"datas","Carga horária":"horas","Serviços incluídos":"servicos","Instituição CAAR (se aplicável)":"caar",
 "Condições especiais":"observacoes",
} as const;
export const initialContractBody=`1. IDENTIFICAÇÃO DAS PARTES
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
export type Provider={name:string;document:string;address:string;contact:string};
export type FinanceSnapshot=PaymentData & {received:number;deposit_received:number;seat:string};
export type ContractTemplate={version:number;title:string;body:string;provider:Provider;approved:boolean;created_at:string;logo_type:string};
export type ContractRecord={id:string;number:number;enrollment_id:string;parent_id:string|null;template_version:number;status:"rascunho"|"gerado"|"aguardando"|"assinado"|"cancelado";revision:number;title:string;body:string;finance:FinanceSnapshot;created_at:string;updated_at:string;signed_at:string|null;generated_at:string|null;cancelled_at:string|null};
export const statusLabel={rascunho:"Em edição",gerado:"Gerado",aguardando:"Aguardando assinatura",assinado:"Assinado",cancelado:"Cancelado"};
export const contractNumber=(n:number)=>"MBA-"+String(n).padStart(6,"0");
export function fillContract(body:string,fields:Record<string,string>){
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
 return [contractValue(s.street),"nº "+contractValue(s.address_number),s.complement,s.district,contractValue(s.municipality),contractValue(s.state),"CEP "+contractValue(s.postal_code)].filter(Boolean).join(", ");
}
export function contractPartyFields(s:Record<string,unknown>,p:Provider,options:{contractor:string;contractorDocument:string;contractorContact:string;minor:boolean}){
 const a=contractAddress(s),contact=[s.email,s.phone].filter(Boolean).join(" / ");
 const override=Boolean(options.contractor||options.contractorDocument||options.contractorContact);
 const name=override?options.contractor:s.payer_name,doc=override?options.contractorDocument:s.payer_document,details=override?options.contractorContact:s.payer_contact;
 const distinct=override||Boolean(name||doc||details)||options.minor;
 return {contratada:contractValue(p.name),documento_contratada:contractValue(p.document),endereco_contratada:contractValue(p.address),contato_contratada:contractValue(p.contact),
  aluno:contractValue(s.full_name),cpf_aluno:contractValue(s.cpf),endereco_aluno:a,contato_aluno:contractValue(contact),
  contratante:contractValue(distinct?name:s.full_name),documento_contratante:contractValue(distinct?doc:s.cpf),contato_contratante:distinct?contractValue(details):[a,contact].filter(Boolean).join(" / ")};
}
