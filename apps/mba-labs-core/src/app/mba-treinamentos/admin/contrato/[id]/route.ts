import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { requireTrainingAdmin } from "../../access";
import { CIVIL, PAYMENTS, contractIdentityComplete, normalizeCpf } from "../../student-fields";
import { monthlyDate, planDescription, splitBalance, paymentLabel } from "../../payment-plan";
import { getProvider } from "../../contract-storage";
const LOGO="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";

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
  const {data:e,error:ee}=await db.from("mba_training_enrollments").select("id,rm,student_id,session_id,agreed_price_cents,payment_method,payment_installments,payment_due_on,payment_terms,entry_cents,entry_method,entry_due_on,seat,payment_plan_version").eq("id",id).maybeSingle();
  if(ee)return fail("Consulta indisponível.",503);
  if(!e)return fail("Matrícula não localizada.",404);
  const [st,se]=await Promise.all([
    db.from("mba_training_students").select("id,full_name,ra,rg,cpf,birth_date,nationality,civil_status,profession,email,phone,postal_code,street,address_number,complement,district,municipality,state").eq("id",e.student_id).maybeSingle(),
    db.from("mba_training_sessions").select("id,title,city,starts_on,ends_on,aircraft_model,total_hours,curriculum_version").eq("id",e.session_id).maybeSingle()
  ]);
  if(st.error||se.error)return fail("Consulta indisponível.",503);
  const s=st.data,t=se.data;
  if(!s||!t)return fail("Cadastro ou turma não localizada.",404);
  if(!contractIdentityComplete(s)||!normalizeCpf(s.cpf??""))return fail("Complete o CPF, nascimento e endereço do aluno antes de gerar o contrato.",422);
  const today=new Date().toLocaleDateString("en-CA",{timeZone:"America/Araguaina"});
  const adultLimit=new Date(today+"T12:00:00Z");adultLimit.setUTCFullYear(adultLimit.getUTCFullYear()-18);
  if(!s.birth_date||s.birth_date>adultLimit.toISOString().slice(0,10))return fail("Aluno menor de 18 anos: contrato exige fluxo específico com responsável legal, ainda não implementado.",422);
  const payment=PAYMENTS.find(([v])=>v===e.payment_method);
  if(e.payment_plan_version!==1||e.agreed_price_cents==null||!payment||!e.payment_installments)return fail("Salve as condições comerciais na matrícula antes de gerar o contrato.",422);
  try{
    const provider=await getProvider(db);
    const pdf=await PDFDocument.create();
    pdf.setTitle("Contrato de Prestação de Serviços - MBA AGRO DRONES");
    pdf.setAuthor("MBA AGRO DRONES");
    const logo=await pdf.embedJpg(LOGO);
    const font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
    const green=rgb(.09,.24,.19),gold=rgb(.69,.54,.24),ink=rgb(.15,.18,.16),muted=rgb(.38,.40,.38);
    const w=595.28,h=841.89,margin=48,contentWidth=w-2*margin;
    let page=pdf.addPage([w,h]),y=0;
    function header(){
      page.drawImage(logo,{x:margin,y:h-79,width:104,height:53.25});
      // Retain the original emblem; replace the former descriptor embedded in the JPEG.
      page.drawRectangle({x:margin,y:h-79+5,width:104,height:11,color:rgb(1,1,1)});
      const brand="AGRO DRONES";const brandSize=7;
      page.drawText(brand,{x:margin+(104-bold.widthOfTextAtSize(brand,brandSize))/2,y:h-79+8,size:brandSize,font:bold,color:green});
      const right=(v:string,size:number,strong=false,offset=40)=>{const f=strong?bold:font;page.drawText(v,{x:w-margin-f.widthOfTextAtSize(v,size),y:h-offset,size,font:f,color:green});};
      right("MBA AGRO DRONES",11,true,40);
      right("Maurício Barros de Aguiar",10,false,56);
      right("Responsável pelo treinamento / Instrutor",9,false,70);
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
      if(heading){ensure(lines.length*17+34);page.drawRectangle({x:margin,y:y-lines.length*17+4,width:contentWidth,height:lines.length*17+11,color:rgb(.90,.94,.90)});}
      for(const item of lines){ensure(17);page.drawText(item,{x:margin+(heading?8:0),y,size,font:selected,color:heading?green:ink});y-=17;}
      y-=heading?9:8;
    }
    function boxes(fields:{label:string;value:string;weight?:number}[]){
      const gap=6, weights=fields.reduce((sum,f)=>sum+(f.weight??1),0), usable=contentWidth-gap*(fields.length-1);
      const rows=fields.map(f=>{const width=usable*(f.weight??1)/weights;const lines:string[]=[];let line="";
        for(const word of (f.value||" ").split(/\s+/)){const next=line?line+" "+word:word;if(font.widthOfTextAtSize(next,10)>width-14&&line){lines.push(line);line=word;}else line=next;}
        if(line)lines.push(line);return {...f,width,lines};});
      const height=Math.max(36,...rows.map(r=>22+12*r.lines.length));ensure(height+8);
      let x=margin;for(const f of rows){page.drawRectangle({x,y:y-height,width:f.width,height,borderColor:rgb(.76,.81,.76),borderWidth:.7,color:rgb(.985,.99,.985)});
        page.drawText(f.label,{x:x+7,y:y-12,size:8,font:bold,color:green});
        f.lines.forEach((line,i)=>{const size=Math.min(10,10*(f.width-14)/Math.max(1,font.widthOfTextAtSize(line,10)));page.drawText(line,{x:x+7,y:y-26-i*12,size,font,color:ink});});x+=f.width+gap;}
      y-=height+6;
    }
    function sectionPage(title:string){page=pdf.addPage([w,h]);header();page.drawText(title,{x:margin,y,size:20,font:bold,color:green});y-=27;}
    page.drawText("Contrato de prestação de serviços",{x:margin,y,size:20,font:bold,color:green});y-=23;
    text("Curso de Pilotagem e Operação de Drones Agrícolas");
    text("Pelo presente instrumento particular, as partes abaixo identificadas celebram contrato de prestação de serviços educacionais, mediante as condições seguintes.");
    text("1. Identificação das partes",true);
    text("CONTRATADO: Maurício Barros de Aguiar, pessoa física, atuando sob a marca MBA AGRO DRONES.");
    boxes([{label:"CPF do contratado",value:provider?.provider_cpf??" ",weight:1},{label:"Telefone / e-mail do contratado",value:provider?.provider_contact??" ",weight:2}]);
    boxes([{label:"Endereço completo do contratado",value:provider?.provider_address??" "}]);
    text("CONTRATANTE:");
    const civil=CIVIL.find(([v])=>v===s.civil_status)?.[1];
    boxes([{label:"Nome completo do aluno",value:safe(s.full_name)}]);
    boxes([{label:"CPF",value:safe(s.cpf)},{label:"RG / documento",value:safe(s.rg)||"—"},{label:"Nascimento",value:date(s.birth_date)}]);
    boxes([{label:"E-mail",value:safe(s.email)||"—"},{label:"Telefone / WhatsApp",value:safe(s.phone)||"—"}]);
    boxes([{label:"Endereço completo, CEP, município e UF",value:[s.street,s.address_number,s.complement,s.district,s.municipality,s.state,"CEP "+s.postal_code].filter(Boolean).map(safe).join(", ")}]);
    if(s.nationality||civil||s.profession)boxes([{label:"Nacionalidade, estado civil e profissão",value:[s.nationality,civil,s.profession].filter(Boolean).map(safe).join(", ")}]);
    text("2. Curso, turma e condições comerciais",true);
    text("Curso livre de Pilotagem e Operação de Drones Agrícolas • "+t.total_hours+" horas.");
    boxes([{label:"Turma / período / município / aeronave",value:safe(t.title)+" | "+date(t.starts_on)+" a "+date(t.ends_on)+" | "+safe(t.city)+" | "+safe(t.aircraft_model||"a definir")}]);
    boxes([{label:"RA",value:String(s.ra).padStart(6,"0")},{label:"RM",value:String(e.rm).padStart(6,"0")}]);
    boxes([{label:"Valor total (R$)",value:currency(e.agreed_price_cents)},{label:"Entrada prevista no total (R$)",value:e.entry_cents>0?currency(e.entry_cents)+" via "+paymentLabel(e.entry_method)+" em "+date(e.entry_due_on!):"Sem entrada"}]);
    if(e.seat==="cancelada")return fail("Matrícula cancelada.",422)
    const {data:confirmed,error:readError}=await db.from("mba_training_receipts").select("amount,kind,method,paid_on,gross").eq("enrollment_id",id).is("reversed_by",null).order("paid_on").limit(1000)
    if(readError||!confirmed||confirmed.length>=1000)return fail("Não foi possível conferir os recebimentos.",503)
    const received=confirmed.reduce((sum,r)=>sum+r.amount,0)
    const deposit=confirmed.filter(r=>r.kind==="entrada").reduce((sum,r)=>sum+r.amount,0)
    const balance=e.agreed_price_cents-e.entry_cents;
    boxes([{label:"Plano originalmente acordado",value:planDescription(e)+" | Saldo: "+currency(balance)}]);
    if(e.payment_method!=="cortesia"){
      text("A pré-matrícula integra o investimento total. A vaga depende de confirmação da pré-matrícula, quitação ou autorização administrativa. A reserva não implica retenção automática em caso de desistência.")
      if(e.entry_cents>0)text(deposit>=e.entry_cents?"Pré-matrícula recebida: "+currency(deposit)+".":received===e.agreed_price_cents?"Investimento integralmente quitado.":"Pré-matrícula pendente. Valor registrado como entrada: "+currency(deposit)+".")
      for(const r of confirmed)text("Pagamento confirmado em "+date(r.paid_on)+" via "+paymentLabel(r.method)+": "+currency(r.amount)+(r.gross>r.amount?" | Acréscimo: "+currency(r.gross-r.amount):"")+".")
      text("Saldo devedor na emissão: "+currency(e.agreed_price_cents-received)+".",true)
      text("Condições originais, descontados os pagamentos confirmados acima para fins de cobrança:")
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
    text("As partes obrigam-se ao cumprimento das condições comerciais acima estabelecidas.");
    sectionPage("Condições de realização");
    text("3. Objeto, carga horária e horários",true);
    text("O contratado ministrará o curso conforme programação informada à turma: aula teórica ("+(t.curriculum_version===3?"8h":"4h")+"), prática técnica (8h) e prática operacional ("+(t.curriculum_version===3?"8h, com voo supervisionado e comprovação individual":t.curriculum_version===2?"28h, com voo supervisionado e comprovação individual":"8h")+")."+(t.curriculum_version!==2&&t.total_hours===40?" O estudo dirigido de 20h deverá ser efetivamente realizado, acompanhado e comprovado.":"")+" As atividades práticas são coletivas e supervisionadas; pausas não integram a carga líquida. Local, horários e aeronave serão confirmados antes da realização.");
    text("4. Materiais, deslocamento e alimentação",true);
    text("Serão disponibilizados os recursos didáticos e a estrutura previstos na oferta. Transporte, hospedagem e alimentação somente integram o preço quando expressamente informados nas condições comerciais. Nenhuma cobrança adicional poderá ser imposta sem informação e concordância prévias.");
    text("5. Pagamento",true);
    text("O contratante pagará o saldo devido, com a entrada incluída no total, nas condições estabelecidas na cláusula 2. Em caso de atraso, incidirá multa moratória de 2% sobre a prestação vencida, quando legalmente aplicável. A cobrança observará a legislação consumerista, sem constrangimento. A multa rescisória é tratada na cláusula de desistência, separadamente da multa moratória.");
    text("6. Frequência, avaliação e segurança",true);
    text("O aluno deverá participar dos blocos obrigatórios, respeitar as orientações do instrutor, utilizar os EPIs indicados e não operar sem autorização e supervisão. Atividades inseguras serão interrompidas. Ausências e reposições serão registradas. Nenhuma disposição exclui a responsabilidade legal das partes.");
    text("7. Certificação",true);
    text("O certificado próprio de curso livre depende da conclusão, frequência de 100%, nota teórica mínima de 70%, prática mínima de 80% e aprovação em segurança operacional."+(t.curriculum_version===3?" Exige também comprovação das 8 horas de prática operacional.":t.curriculum_version===2?" Exige também comprovação das 28 horas de prática operacional.":t.total_hours===40?" Exige também comprovação de 20 horas de estudo dirigido.":"")+" A emissão acadêmica não fica condicionada a quitação de dívida. Não equivale a licença, habilitação pública, autorização de voo ou CAAR, nem garante emprego. Eventual CAAR será objeto de contratação separada com entidade devidamente habilitada.");
    sectionPage("Cancelamento e assinaturas");
    text("8. Alterações de datas, locais e cancelamento pelo contratado",true);
    text("Em caso de clima adverso, indisponibilidade de aeronave, ausência de autorização, segurança ou número insuficiente de alunos, o contratado informará o motivo e proporá nova data ou solução adequada. Em alteração relevante ou cancelamento, o aluno poderá optar pelas alternativas legais cabíveis, incluindo restituição dos valores relativos ao serviço não prestado.");
    text("9. Desistência e rescisão pelo contratante",true);
    text("O aluno poderá solicitar cancelamento pelo canal de contato informado. Nas contratações fora do estabelecimento, aplica-se o direito de arrependimento de sete dias, quando cabível, com restituição dos valores pagos. Fora do direito de arrependimento, em desistência imotivada imputável ao contratante, poderá incidir multa rescisória de até 20% sobre o valor dos serviços ainda não prestados, limitada ao montante proporcional e razoável diante do caso concreto, sem duplicidade de cobrança ou retenção abusiva, observados os arts. 408 a 413 do Código Civil e 51 do CDC. A multa não se aplica quando houver descumprimento do fornecedor ou outra hipótese legal de isenção. A ausência não implica perda automática de todo valor pago.");
    text("10. Dados pessoais e imagens",true);
    text("Dados utilizados para matrícula, comunicação, execução, segurança, registro e certificação, com acesso restrito. A consulta pública não divulga CPF integral, RG, nascimento, telefone ou endereço. Publicidade com imagem dependerá de autorização específica, facultativa e separada.");
    text("11. Ciência, foro e assinaturas",true);
    text("As partes declaram ter lido e compreendido o presente instrumento e concordam com suas condições. Eventuais controvérsias observarão o foro legalmente competente, preservados os direitos do consumidor. E, por estarem justas e contratadas, assinam o presente contrato em duas vias de igual teor, em papel ou por meio eletrônico que permita verificar autoria e integridade.");
    ensure(115);
    text("Local: "+safe(t.city)+" | Data: ____/____/________");
    y-=34;
    const gap=24,sw=(contentWidth-gap)/2;
    for(const x of [margin,margin+sw+gap])page.drawLine({start:{x,y},end:{x:x+sw,y},thickness:.7,color:green});
    const signature=(v:string,label:string,x:number)=>{const size=Math.min(10,(sw-4)/Math.max(1,bold.widthOfTextAtSize(v,10))*10);page.drawText(v,{x:x+(sw-bold.widthOfTextAtSize(v,size))/2,y:y-15,size,font:bold,color:green});page.drawText(label,{x:x+(sw-font.widthOfTextAtSize(label,9))/2,y:y-29,size:9,font,color:ink});};
    signature(safe(s.full_name),"Contratante",margin);signature("Maurício Barros de Aguiar","Contratado / Instrutor",margin+sw+gap);
    pdf.getPages().forEach((p,i)=>{p.drawLine({start:{x:margin,y:44},end:{x:w-margin,y:44},thickness:.6,color:gold});p.drawText("MBA AGRO DRONES | RM "+String(e.rm).padStart(6,"0"),{x:margin,y:29,size:9,font,color:muted});p.drawText(String(i+1)+"/"+pdf.getPageCount(),{x:w-margin-30,y:29,size:9,font,color:muted});});
    const bytes=await pdf.save();
    return new Response(Buffer.from(bytes),{headers:{"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=\"contrato-mba-"+id+".pdf\"","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
  }catch{return fail("Não foi possível gerar o contrato. Confira os dados e os caracteres do cadastro.",422);}
}
