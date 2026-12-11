import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { requireTrainingAdmin } from "../../access";
import { CIVIL, PAYMENTS, contractIdentityComplete, normalizeCpf } from "../../student-fields";
import { monthlyDate, planDescription, splitBalance, paymentLabel } from "../../payment-plan";

export const dynamic="force-dynamic";
export const runtime="nodejs";
const fail=(message:string,status:number)=>new Response(message,{status,headers:{"Cache-Control":"private, no-store","Content-Type":"text/plain; charset=utf-8"}});
const date=(v:string)=>v.split("-").reverse().join("/");
const currency=(v:number)=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(v/100).replace(/\u00a0/g," ");
const safe=(v:unknown)=>String(v??"").replace(/[\u0000-\u001f\u007f]/g," ").trim();
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
  const {db}=await requireTrainingAdmin();
  const {id}=await params;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return fail("Matrícula inválida.",400);
  const {data:e,error:ee}=await db.from("mba_training_enrollments").select("id,rm,student_id,session_id,agreed_price_cents,payment_method,payment_installments,payment_due_on,payment_terms,entry_cents,entry_method,entry_due_on,payment_plan_version").eq("id",id).maybeSingle();
  if(ee)return fail("Consulta indisponível.",503);
  if(!e)return fail("Matrícula não localizada.",404);
  const [st,se]=await Promise.all([
    db.from("mba_training_students").select("id,full_name,ra,rg,cpf,birth_date,nationality,civil_status,profession,email,phone,postal_code,street,address_number,complement,district,municipality,state").eq("id",e.student_id).maybeSingle(),
    db.from("mba_training_sessions").select("id,title,city,starts_on,ends_on,aircraft_model,total_hours").eq("id",e.session_id).maybeSingle()
  ]);
  if(st.error||se.error)return fail("Consulta indisponível.",503);
  const s=st.data,t=se.data;
  if(!s||!t)return fail("Cadastro ou turma não localizada.",404);
  if(!contractIdentityComplete(s)||!normalizeCpf(s.cpf??""))return fail("Complete o CPF, nascimento e endereço do aluno antes de gerar a minuta.",422);
  const today=new Date().toLocaleDateString("en-CA",{timeZone:"America/Araguaina"});
  const adultLimit=new Date(today+"T12:00:00Z");adultLimit.setUTCFullYear(adultLimit.getUTCFullYear()-18);
  if(!s.birth_date||s.birth_date>adultLimit.toISOString().slice(0,10))return fail("Aluno menor de 18 anos: contrato exige fluxo específico com responsável legal, ainda não implementado.",422);
  const payment=PAYMENTS.find(([v])=>v===e.payment_method);
  if(e.payment_plan_version!==1||e.agreed_price_cents==null||!payment||!e.payment_installments)return fail("Salve as condições comerciais na matrícula antes de gerar a minuta.",422);
  try{
    const pdf=await PDFDocument.create();
    const font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
    const green=rgb(.09,.24,.19),gold=rgb(.69,.54,.24),ink=rgb(.15,.18,.16),muted=rgb(.38,.40,.38);
    const w=595.28,h=841.89,margin=48,contentWidth=w-2*margin;
    let page=pdf.addPage([w,h]),y=0;
    function header(){
      page.drawText("MBA TREINAMENTOS",{x:margin,y:h-50,size:17,font:bold,color:green});
      page.drawText("MINUTA - SEM ASSINATURA - SUJEITA A REVISÃO",{x:margin,y:h-70,size:9,font:bold,color:gold});
      page.drawLine({start:{x:margin,y:h-82},end:{x:w-margin,y:h-82},thickness:1,color:gold});
      y=h-105;
    }
    header();
    function ensure(height:number){if(y-height<62){page=pdf.addPage([w,h]);header();}}
    function text(value:string,heading=false){
      const selected=heading?bold:font,size=heading?12:11;
      const lines:string[]=[];let line="";
      for(const word of value.split(/\s+/)){
        if(selected.widthOfTextAtSize(word,size)>contentWidth){
          if(line){lines.push(line);line="";}
          let part="";for(const ch of word){if(selected.widthOfTextAtSize(part+ch,size)>contentWidth){lines.push(part);part=ch;}else part+=ch;}line=part;continue;
        }
        const next=line?line+" "+word:word;
        if(selected.widthOfTextAtSize(next,size)>contentWidth){lines.push(line);line=word;}else line=next;
      }
      if(line)lines.push(line);
      if(heading)ensure(lines.length*17+24);
      for(const item of lines){ensure(17);page.drawText(item,{x:margin,y,size,font:selected,color:heading?green:ink});y-=17;}
      y-=heading?3:8;
    }
    text("MINUTA DE CONTRATO DE PRESTAÇÃO DE SERVIÇOS EDUCACIONAIS",true);
    text("Documento preliminar para conferência dos dados. Não comprova contratação, pagamento, assinatura, matrícula definitiva ou habilitação profissional.");
    text("1. Identificação das partes",true);
    text("CONTRATADO: Maurício Barros de Aguiar, responsável pelo MBA Treinamentos. CPF/CNPJ e endereço do contratado: a confirmar antes da versão definitiva.");
    const civil=CIVIL.find(([v])=>v===s.civil_status)?.[1];
    text("CONTRATANTE: "+safe(s.full_name)+", CPF "+safe(s.cpf)+(s.rg?", RG "+safe(s.rg):"")+", nascido(a) em "+date(s.birth_date)+". "+[s.nationality,civil,s.profession].filter(Boolean).map(safe).join(", "));
    text("Endereço: "+[s.street,s.address_number,s.complement,s.district,s.municipality,s.state,"CEP "+s.postal_code].filter(Boolean).map(safe).join(", ")+".");
    if(s.email||s.phone)text("Contato: "+[s.email,s.phone].filter(Boolean).map(safe).join(" | "));
    text("2. Curso, turma e condições comerciais",true);
    text("Curso livre de Pilotagem e Operação de Drones Agrícolas, com "+t.total_hours+" horas (4h teóricas presenciais, 8h prática técnica, 8h prática operacional"+(t.total_hours===40?", 20h de estudo dirigido com atividades comprovadas":"")+"). Turma: "+safe(t.title)+". Município: "+safe(t.city)+". Período: "+date(t.starts_on)+" a "+date(t.ends_on)+". Aeronave: "+safe(t.aircraft_model||"a definir")+".");
    text("RA: "+String(s.ra).padStart(6,"0")+" | RM: "+String(e.rm).padStart(6,"0"));
    text("Valor total acordado: "+currency(e.agreed_price_cents)+".");
    text(planDescription(e));
    if(e.entry_cents>0)text("Entrada: "+currency(e.entry_cents)+" via "+paymentLabel(e.entry_method)+", com pagamento previsto para "+date(e.entry_due_on!)+".");
    const balance=e.agreed_price_cents-e.entry_cents;
    if(e.payment_method!=="cortesia"){
      text("Saldo após entrada: "+currency(balance)+".");
      const parts=splitBalance(balance,e.payment_installments);
      if(!parts.length||!e.payment_due_on)throw new Error("Plano incompleto");
      if(e.payment_method==="cartao_credito"){
        text("Compra prevista no cartão em "+date(e.payment_due_on)+", no total de "+currency(balance)+", em "+parts.length+" parcela(s). Os vencimentos da fatura são definidos pelo emissor do cartão.");
        text("Valores previstos das parcelas: "+(parts.every(x=>x===parts[0])?parts.length+" x "+currency(parts[0]):(parts.length-1)+" x "+currency(parts[0])+" + última de "+currency(parts[parts.length-1]))+".");
      }else{
        text("Cronograma de pagamento do saldo:",true);
        for(let i=0;i<parts.length;i++)text("Parcela "+(i+1)+"/"+parts.length+" - "+date(monthlyDate(e.payment_due_on,i))+" - "+currency(parts[i]));
      }
    }
    if(e.payment_terms)text("Condições registradas: "+safe(e.payment_terms));
    text("Os valores acima representam o compromisso acordado, não comprovam recebimento ou autorização de cobrança. Local detalhado: confirmar antes da contratação.");
    text("3. Objeto, carga horária e horários",true);
    text("O contratado ministrará o curso conforme programação informada à turma: teoria de campo (4h), prática técnica (8h) e prática operacional (8h)."+(t.total_hours===40?" O estudo dirigido de 20h deverá ser efetivamente realizado, acompanhado e comprovado.":"")+" As atividades práticas são coletivas e supervisionadas; pausas não integram a carga líquida. Local, horários e aeronave serão confirmados antes da realização.");
    text("4. Materiais, deslocamento e alimentação",true);
    text("Serão disponibilizados os recursos didáticos e a estrutura previstos na oferta. Transporte, hospedagem e alimentação somente integram o preço quando expressamente informados nas condições comerciais. Nenhuma cobrança adicional poderá ser imposta sem informação e concordância prévias.");
    text("5. Pagamento",true);
    text("O valor total, entrada, saldo e vencimentos deverão constar das condições comerciais. Em caso de atraso, quando aplicável e expressamente pactuada, a multa moratória será limitada a 2% da prestação vencida. A cobrança observará a legislação consumerista, sem constrangimento. A multa rescisória é tratada na cláusula de desistência, separadamente da multa moratória.");
    text("6. Frequência, avaliação e segurança",true);
    text("O aluno deverá participar dos blocos obrigatórios, respeitar as orientações do instrutor, utilizar os EPIs indicados e não operar sem autorização e supervisão. Atividades inseguras serão interrompidas. Ausências e reposições serão registradas. Nenhuma disposição exclui a responsabilidade legal das partes.");
    text("7. Certificação",true);
    text("O certificado próprio de curso livre depende da conclusão, frequência de 100%, nota teórica mínima de 70%, prática mínima de 80% e aprovação em segurança operacional."+(t.total_hours===40?" Exige também comprovação de 20 horas de estudo dirigido.":"")+" A emissão acadêmica não fica condicionada a quitação de dívida. Não equivale a licença, habilitação pública, autorização de voo ou CAAR, nem garante emprego. Eventual CAAR será objeto de contratação separada com entidade devidamente habilitada.");
    text("8. Alterações de datas, locais e cancelamento pelo contratado",true);
    text("Em caso de clima adverso, indisponibilidade de aeronave, ausência de autorização, segurança ou número insuficiente de alunos, o contratado informará o motivo e proporá nova data ou solução adequada. Em alteração relevante ou cancelamento, o aluno poderá optar pelas alternativas legais cabíveis, incluindo restituição dos valores relativos ao serviço não prestado.");
    text("9. Desistência e rescisão pelo contratante",true);
    text("O aluno poderá solicitar cancelamento pelo canal de contato informado. Nas contratações fora do estabelecimento, aplica-se o direito de arrependimento de sete dias, quando cabível, com restituição dos valores pagos. Fora do direito de arrependimento, em desistência imotivada imputável ao contratante, poderá incidir multa rescisória de até 20% sobre o valor dos serviços ainda não prestados, limitada ao montante proporcional e razoável diante do caso concreto, sem duplicidade de cobrança ou retenção abusiva, observados os arts. 408 a 413 do Código Civil e 51 do CDC. A multa não se aplica quando houver descumprimento do fornecedor ou outra hipótese legal de isenção. A ausência não implica perda automática de todo valor pago.");
    text("10. Dados pessoais e imagens",true);
    text("Dados utilizados para matrícula, comunicação, execução, segurança, registro e certificação, com acesso restrito. A consulta pública não divulga CPF integral, RG, nascimento, telefone ou endereço. Publicidade com imagem dependerá de autorização específica, facultativa e separada.");
    text("11. Ciência, foro e assinaturas",true);
    text("As partes deverão receber e compreender o contrato antes da contratação, conferir as lacunas e observar o foro legalmente competente, preservados os direitos do consumidor. Cada parte receberá uma via do documento final. Minuta não assinável nesta etapa; não comprova aceitação.");
    pdf.getPages().forEach((p,i)=>{p.drawLine({start:{x:margin,y:44},end:{x:w-margin,y:44},thickness:.6,color:gold});p.drawText("Uso privado | Minuta gerada em "+date(today),{x:margin,y:29,size:9,font,color:muted});p.drawText(String(i+1)+"/"+pdf.getPageCount(),{x:w-margin-30,y:29,size:9,font,color:muted});});
    const bytes=await pdf.save();
    return new Response(Buffer.from(bytes),{headers:{"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=\"minuta-contrato-mba-"+id+".pdf\"","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
  }catch{return fail("Não foi possível gerar a minuta. Confira os dados e os caracteres do cadastro.",422);}
}
