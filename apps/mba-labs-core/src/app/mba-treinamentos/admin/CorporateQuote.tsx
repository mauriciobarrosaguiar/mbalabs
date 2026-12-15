"use client";
import {useEffect,useState} from "react";
import {listCorporateQuotes,readCorporateQuote,readCorporateQuotePdf,saveCorporateQuote} from "./corporate-history-actions";
import {quoteReference,quoteSnapshotSchema,type QuoteSnapshot,type QuoteSummary} from "./corporate-history-model";
import {money} from "./payment-plan";
import {emptyLogistics,logisticsAmounts,logisticsLabels,validLogistics,type LogisticsDetails} from "./corporate-logistics";
import {corporateSavings,individualCashPrice} from "./corporate-savings";
import styles from "./admin.module.css";
import quoteStyles from "./corporate.module.css";

export type CorporatePrices={packages:Record<"4"|"6"|"8"|"10",number>;caar:number};
type Plan=keyof CorporatePrices["packages"];
const plans:Plan[]=["4","6","8","10"];
const defaultOptions=[{n:1,bps:549},{n:3,bps:1199},{n:6,bps:1399},{n:12,bps:1829}];
const cents=(s:string)=>Math.min(100000000,Math.max(0,Math.round((Number(s)||0)*100)));
const priceText=(v:number)=>(v/100).toFixed(2);
function installments(total:number,n:number){
 const low=Math.floor(total/n),rest=total%n;
 if(!rest)return n+"x de "+money(low);
 return (n-rest)+"x de "+money(low)+" + "+rest+"x de "+money(low+1);
}
export default function CorporateQuote({prices:currentPrices}:{prices:CorporatePrices}){
 const [prices,setPrices]=useState(currentPrices);
 const [options,setOptions]=useState(defaultOptions);
 const [referencePrice,setReferencePrice]=useState(individualCashPrice);
 const [selected,setSelected]=useState<QuoteSummary|null>(null);
 const [savedFingerprint,setSavedFingerprint]=useState("");
 const [history,setHistory]=useState<QuoteSummary[]>([]);
 const [historyPage,setHistoryPage]=useState(0);
 const [hasMore,setHasMore]=useState(false);
 const [search,setSearch]=useState("");
 const [activeSearch,setActiveSearch]=useState("");
 const [historyError,setHistoryError]=useState("");
 const [historyBusy,setHistoryBusy]=useState(false);
 const [plan,setPlan]=useState<Plan>("4");
 const [company,setCompany]=useState("");
 const [city,setCity]=useState("");
 const [documentId,setDocumentId]=useState("");
 const [contact,setContact]=useState("");
 const [email,setEmail]=useState("");
 const [phone,setPhone]=useState("");
 const [address,setAddress]=useState("");
 const [validity,setValidity]=useState("15");
 const [observations,setObservations]=useState("");
 const [generating,setGenerating]=useState(false);
 const [caar,setCaar]=useState("4");
 const [team,setTeam]=useState("4");
 const [travel,setTravel]=useState("0");
 const [hotel,setHotel]=useState("0");
 const [food,setFood]=useState("0");
 const [details,setDetails]=useState<LogisticsDetails|null>(emptyLogistics);
 function setDetail<K extends keyof LogisticsDetails>(key:K,value:LogisticsDetails[K]){setDetails(prev=>({... (prev??emptyLogistics),[key]:value}));}
 const [entry,setEntry]=useState("0");
 const [method,setMethod]=useState("pix");
 const [customN,setCustomN]=useState("2");
 const [customRate,setCustomRate]=useState("");
 const [status,setStatus]=useState("");
 const [rental,setRental]=useState("0");
 const [caarCost,setCaarCost]=useState("");
 const [other,setOther]=useState("0");
 const participants=Math.max(1,Math.min(Number(plan),Math.floor(Number(team)||1)));
 const count=Math.max(0,Math.min(participants,Math.floor(Number(caar)||0)));
 const amounts=details?logisticsAmounts(details):{travel:cents(travel),hotel:cents(hotel),food:cents(food)};
 const labels=logisticsLabels(details);
 const logisticsValid=!details||validLogistics(details);
 const base=prices.packages[plan],caarTotal=count*prices.caar,logistics=amounts.travel+amounts.hotel+amounts.food;
 const net=base+caarTotal+logistics;
 const savings=corporateSavings(net,participants,referencePrice);
 const upfront=Math.min(net,cents(entry)),balance=net-upfront;
 const custom=method==="custom";
 const n=custom?Math.max(1,Math.min(12,Math.floor(Number(customN)||1))):Number(method)||1;
 const rawRate=Number(customRate.replace(",","."));
 const validRate=!custom||(customRate.trim()!==""&&Number.isFinite(rawRate)&&rawRate>=0&&rawRate<100);
 const bps=method==="pix"?0:custom?Math.min(9999,Math.max(0,Math.round(rawRate*100)||0)):options.find(o=>o.n===n)?.bps??0;
 const gross=Math.ceil(balance*10000/(10000-bps));
 const total=upfront+gross;
 const payment=balance===0?"Quitado pela entrada no Pix":method==="pix"?money(balance)+" no Pix":installments(gross,n)+" no cartão";
 // Equal advertised installments, rounded up to the cent so the fee is covered.
 const cardOffers=[12,6,1].map(n=>{const rate=custom&&validRate&&Number(customN)===n?bps:options.find(o=>o.n===n)!.bps;return {n,amount:Math.ceil(balance*10000/((10000-rate)*n))};});
 const cardLines=balance>0?cardOffers.map(o=>o.n+"x de "+money(o.amount)):[];
 const costKnown=count===0||caarCost.trim()!=="";
 const margin=base+caarTotal-count*cents(caarCost)-cents(rental)-cents(other);
 const lines=["MBA AGRO DRONES — IN COMPANY",company&&"Contratante: "+company,documentId&&"CNPJ/CPF: "+documentId,contact&&"Responsável: "+contact,email&&"E-mail: "+email,phone&&"Telefone: "+phone,address&&"Endereço: "+address,city&&"Local: "+city,"Curso de Piloto de Drone Agrícola","Turma fechada para até "+plan+" participantes: "+money(base),"CAAR ("+count+" participantes): "+money(caarTotal),labels.travel+": "+money(amounts.travel),labels.hotel+": "+money(amounts.hotel),labels.food+": "+money(amounts.food),"Valor no Pix: "+money(net),"Participantes considerados: "+participants,"Investimento médio por pessoa à vista: "+money(savings.perPerson),savings.hasSavings&&"Economia média por pessoa: "+money(savings.savingsPerPerson),savings.hasSavings&&"Economia total da equipe: "+money(savings.savingsTotal),"Comparação com o curso avulso à vista de "+money(referencePrice)+" por pessoa; proposta inclui CAAR contratado e logística.",upfront>0&&"Entrada no Pix: "+money(upfront),upfront>0&&"Saldo no Pix: "+money(balance),balance>0&&"Cartão de crédito"+(upfront>0?" (sobre o saldo após entrada)":"")+":",...cardLines,observations.trim()&&"Observações: "+observations.trim(),"Valor do pacote fixo independentemente das vagas preenchidas. CAAR sujeito à confirmação da turma. Condições do cartão estimadas, sujeitas à taxa vigente."].filter(Boolean).join("\n");
 async function copy(){try{await navigator.clipboard.writeText(lines);setStatus("Orçamento salvo e proposta copiada. Pronta para enviar pelo WhatsApp.");}catch{setStatus("Orçamento salvo. Não foi possível copiar automaticamente. Selecione o texto da proposta abaixo.");}}
 function snapshot():QuoteSnapshot {
  return quoteSnapshotSchema.parse({form:{plan,company,city,documentId,contact,email,phone,address,validity:String(Math.max(1,Math.min(90,Math.floor(Number(validity)||15)))),observations,caar:String(count),team:String(participants),travel:priceText(amounts.travel),hotel:priceText(amounts.hotel),food:priceText(amounts.food),...(details?{logisticsDetails:details}:{}),entry:priceText(upfront),method,customN:String(Math.max(1,Math.min(12,Math.floor(Number(customN)||1)))),customRate,rental:priceText(cents(rental)),caarCost:caarCost.trim()?priceText(cents(caarCost)):"",other:priceText(cents(other))},prices,rates:options,referencePrice});
 }
 function dirty(){try{return JSON.stringify(snapshot())!==savedFingerprint;}catch{return !!company.trim();}}
 async function refreshHistory(page=0,term=""){
  setHistoryBusy(true);setHistoryError("");
  try{const result=await listCorporateQuotes(page,term);setHistory(result.items);setHasMore(result.hasMore);setHistoryPage(page);setActiveSearch(term);}
  catch{setHistoryError("Não foi possível carregar o histórico. Tente novamente.");}
  finally{setHistoryBusy(false);}
 }
 useEffect(()=>{void refreshHistory(0,"");},[]);
 async function openQuote(item:QuoteSummary){
  if(generating||historyBusy)return;
  if(company.trim()&&dirty()&&!window.confirm("Descartar as alterações ainda não salvas?"))return;
  setHistoryBusy(true);setHistoryError("");
  try{const {summary,snapshot:s}=await readCorporateQuote(item.quote_id,item.revision);const f=s.form;
   setPlan(f.plan);setCompany(f.company);setCity(f.city);setDocumentId(f.documentId);setContact(f.contact);setEmail(f.email);setPhone(f.phone);setAddress(f.address);setValidity(f.validity);setObservations(f.observations);setCaar(f.caar);setTeam(f.team);setTravel(f.travel);setHotel(f.hotel);setFood(f.food);setDetails(f.logisticsDetails??null);setEntry(f.entry);setMethod(f.method);setCustomN(f.customN);setCustomRate(f.customRate);setRental(f.rental);setCaarCost(f.caarCost);setOther(f.other);
   setPrices(s.prices);setOptions(s.rates);setReferencePrice(s.referencePrice);setSelected(summary);setSavedFingerprint(JSON.stringify(s));setStatus("Orçamento carregado. Ao salvar alterações, será criada uma nova versão.");
   document.getElementById("corporate-quote-editor")?.scrollIntoView({behavior:"smooth",block:"start"});
  }catch{setHistoryError("Não foi possível abrir este orçamento.");}
  finally{setHistoryBusy(false);}
 }
 function newQuote(){
  if(generating||historyBusy)return;
  if(company.trim()&&dirty()&&!window.confirm("Descartar as alterações ainda não salvas?"))return;
  setPlan("4");setCompany("");setCity("");setDocumentId("");setContact("");setEmail("");setPhone("");setAddress("");setValidity("15");setObservations("");setCaar("4");setTeam("4");setTravel("0");setHotel("0");setFood("0");setDetails({...emptyLogistics});setEntry("0");setMethod("pix");setCustomN("2");setCustomRate("");setRental("0");setCaarCost("");setOther("0");
  setPrices(currentPrices);setOptions(defaultOptions);setReferencePrice(individualCashPrice);setSelected(null);setSavedFingerprint("");setStatus("");document.getElementById("corporate-quote-editor")?.scrollIntoView({behavior:"smooth",block:"start"});
 }
 async function downloadStored(item:QuoteSummary){
  if(historyBusy||generating)return;
  setHistoryBusy(true);setHistoryError("");
  try{const result=await readCorporateQuotePdf(item.quote_id,item.revision);const {downloadCorporatePdf}=await import("./corporate-pdf");downloadCorporatePdf(result.base64,result.reference);}
  catch{setHistoryError("Não foi possível baixar o PDF salvo.");}
  finally{setHistoryBusy(false);}
 }
 async function saveQuote(download:boolean,copyAfter=false){
  if(generating||historyBusy||!validRate||!logisticsValid||!company.trim())return;
  setGenerating(true);setStatus("");
  try{
   const data=snapshot();
   const {generateCorporatePdf,downloadCorporatePdf}=await import("./corporate-pdf");
   if(selected&&JSON.stringify(data)===savedFingerprint){
    if(download){const existing=await readCorporateQuotePdf(selected.quote_id,selected.revision);downloadCorporatePdf(existing.base64,existing.reference);}
    if(copyAfter)await copy();else setStatus(download?"PDF original baixado.":"Orçamento já está salvo, sem alterações.");return;
   }
   const id=selected?.quote_id??crypto.randomUUID(),previous=selected?.revision??0,issuedAt=new Date().toISOString(),reference=quoteReference(id,previous+1,issuedAt);
   const pdf=await generateCorporatePdf({reference,issuedAt,referencePrice,company,document:documentId,contact,email,phone,address,city,validity:Number(data.form.validity),plan,count,base,caarTotal,travel:amounts.travel,hotel:amounts.hotel,food:amounts.food,logisticsDetails:details??undefined,net,participants,entry:upfront,cardOffers,observations});
   const result=await saveCorporateQuote({id,previous,issuedAt,snapshot:data,pdf});
   if(!result.ok){setStatus(result.message);return;}
   setSelected(result.summary);setSavedFingerprint(JSON.stringify(data));setStatus("Orçamento salvo com sucesso — versão "+result.summary.revision+".");
   if(download)downloadCorporatePdf(pdf,result.summary.reference);
   setSearch("");await refreshHistory(0,"");if(copyAfter)await copy();
  }catch{setStatus("Não foi possível salvar o orçamento. Confira os dados e tente novamente. Se a conexão caiu, consulte o histórico antes de repetir.");}
  finally{setGenerating(false);}
 }
 function changePlan(value:Plan){setPlan(value);setTeam(value);setCaar(value);setStatus("");}
 return <>
  <section className={styles.card}>
   <h2>Orçamentos salvos</h2><p>Consulte as propostas já emitidas, abra para editar e baixe o PDF original. Cada alteração salva cria uma nova versão, sem apagar as anteriores.</p>
   <div className={styles.form}><label>Buscar empresa<input value={search} maxLength={180} onChange={e=>setSearch(e.target.value)} placeholder="Nome da empresa ou fazenda"/></label><button type="button" disabled={historyBusy||generating} onClick={()=>void refreshHistory(0,search)}>Buscar / atualizar</button><button type="button" disabled={historyBusy||generating} onClick={newQuote}>Novo orçamento</button></div>
   {historyError&&<p role="alert">{historyError}</p>}
   {historyBusy&&<p role="status">Carregando histórico...</p>}
   {!historyBusy&&!history.length&&!historyError&&<p>Nenhum orçamento encontrado.</p>}
   {history.map(item=><article key={item.quote_id+":"+item.revision} className={quoteStyles.historyItem}><div><strong>{item.company}</strong><small>{item.reference} • versão {item.revision} • {new Date(item.issued_at).toLocaleDateString("pt-BR",{timeZone:"America/Araguaina"})}</small><span>{item.participants} participante(s) • {money(item.net_cents)} à vista</span></div><div className={quoteStyles.historyActions}><button type="button" disabled={historyBusy||generating} onClick={()=>void openQuote(item)}>Abrir / editar</button><button type="button" disabled={historyBusy||generating} onClick={()=>void downloadStored(item)}>Baixar PDF</button></div></article>)}
   <div className={quoteStyles.historyActions}><button type="button" disabled={historyPage===0||historyBusy||generating} onClick={()=>void refreshHistory(historyPage-1,activeSearch)}>Anterior</button><span>Página {historyPage+1}</span><button type="button" disabled={!hasMore||historyBusy||generating} onClick={()=>void refreshHistory(historyPage+1,activeSearch)}>Próxima</button></div>
  </section>
  <section className={styles.card} id="corporate-quote-editor">
   <h2>{selected?"Editar orçamento — versão "+selected.revision:"Calculadora de treinamento corporativo"}</h2>{selected&&<p>Referência: {selected.reference}. Preços e taxas preservados da versão salva. Para usar a tabela atual, inicie um novo orçamento.</p>}<p>Escolha o pacote e informe os valores de logística a cobrar. O preço do treinamento permanece fixo; o CAAR é calculado por participante.</p>
   <div className={quoteStyles.plans} role="group" aria-label="Pacote de treinamento">
    {plans.map(p=><button key={p} type="button" aria-pressed={p===plan} onClick={()=>changePlan(p)}><span>Até {p} alunos</span><strong>{money(prices.packages[p])}</strong></button>)}
   </div>
   <div className={styles.form}>
    <h3 className={styles.full}>Dados da empresa contratante</h3>
    <label>Razão social / nome da fazenda<input value={company} maxLength={180} onChange={e=>setCompany(e.target.value)} placeholder="Obrigatório para emitir PDF"/></label>
    <label>CNPJ / CPF (opcional)<input value={documentId} maxLength={24} onChange={e=>setDocumentId(e.target.value)} placeholder="00.000.000/0000-00"/></label>
    <label>Responsável / contato (opcional)<input value={contact} maxLength={150} onChange={e=>setContact(e.target.value)}/></label>
    <label>E-mail (opcional)<input type="email" value={email} maxLength={180} onChange={e=>setEmail(e.target.value)}/></label>
    <label>Telefone / WhatsApp (opcional)<input type="tel" value={phone} maxLength={40} onChange={e=>setPhone(e.target.value)}/></label>
    <label>Endereço da empresa (opcional)<input value={address} maxLength={220} onChange={e=>setAddress(e.target.value)}/></label>
    <label>Validade da proposta (dias)<input type="number" min="1" max="90" step="1" value={validity} onChange={e=>setValidity(e.target.value)} onBlur={()=>setValidity(String(Math.max(1,Math.min(90,Math.floor(Number(validity)||15)))))}/></label>
    <label>Município / UF (opcional)<input value={city} maxLength={120} onChange={e=>setCity(e.target.value)} placeholder="Local do treinamento"/></label>
    <label>Participantes do treinamento<input type="number" min="1" max={plan} step="1" value={team} onChange={e=>{setTeam(e.target.value);const next=Math.max(1,Math.min(Number(plan),Math.floor(Number(e.target.value)||1)));setCaar(prev=>String(Math.min(next,Math.max(0,Math.floor(Number(prev)||0)))));}} onBlur={()=>setTeam(String(participants))}/></label>
    <label>Participantes do CAAR — {money(prices.caar)} por pessoa<input type="number" min="0" max={participants} step="1" value={caar} onChange={e=>setCaar(e.target.value)} onBlur={()=>setCaar(String(count))}/></label>
    <h3 className={styles.full}>Despesas logísticas</h3>
    {details?<>
    <h4 className={styles.full}>Deslocamento</h4>
    <label>Quilômetros a cobrar (total ida, volta e trechos locais)<input type="number" min="0" max="100000" step=".01" value={details.km} onChange={e=>setDetail("km",e.target.value)}/></label>
    <label>Valor cobrado por km (R$)<input type="number" min="0" step=".01" value={details.kmRate} onChange={e=>setDetail("kmRate",e.target.value)}/></label>
    <p className={styles.full}><strong>Subtotal deslocamento: {money(amounts.travel)}</strong></p>
    <h4 className={styles.full}>Hospedagem</h4>
    <label className={styles.full}><span>Responsabilidade pela hospedagem</span><select value={details.hotelProvided?"provided":"charged"} onChange={e=>setDetail("hotelProvided",e.target.value==="provided")}><option value="charged">Cobrar diárias</option><option value="provided">Hospedagem fornecida pela contratante</option></select></label>
    {!details.hotelProvided&&<><label>Quantidade de diárias<input type="number" min="0" max="365" step="1" value={details.hotelNights} onChange={e=>setDetail("hotelNights",e.target.value)}/></label><label>Valor médio da diária (R$)<input type="number" min="0" step=".01" value={details.hotelRate} onChange={e=>setDetail("hotelRate",e.target.value)}/></label></>}
    <p className={styles.full}><strong>Subtotal hospedagem: {money(amounts.hotel)}</strong>{details.hotelProvided?" — fornecida pela contratante":""}</p>
    <h4 className={styles.full}>Alimentação</h4>
    <label className={styles.full}><span>Responsabilidade pela alimentação</span><select value={details.foodProvided?"provided":"charged"} onChange={e=>setDetail("foodProvided",e.target.value==="provided")}><option value="charged">Cobrar refeições</option><option value="provided">Comida no local — fornecida pela contratante</option></select></label>
    {!details.foodProvided&&<><label>Dias com alimentação<input type="number" min="0" max="365" step="1" value={details.mealDays} onChange={e=>setDetail("mealDays",e.target.value)}/></label><label>Refeições por dia<input type="number" min="0" max="20" step="1" value={details.mealsPerDay} onChange={e=>setDetail("mealsPerDay",e.target.value)}/></label><label>Valor médio por refeição (R$)<input type="number" min="0" step=".01" value={details.mealRate} onChange={e=>setDetail("mealRate",e.target.value)}/></label></>}
    <p className={styles.full}><strong>Subtotal alimentação: {money(amounts.food)}</strong>{details.foodProvided?" — fornecida no local":""}</p>
    </>:<>
    <p className={styles.full}>Este orçamento antigo contém valores fixos. Preserve-os ou ative o cálculo detalhado e informe as quantidades e tarifas reais.</p>
    <label>Deslocamento (R$)<input type="number" min="0" step=".01" value={travel} onChange={e=>setTravel(e.target.value)}/></label>
    <label>Hospedagem (R$)<input type="number" min="0" step=".01" value={hotel} onChange={e=>setHotel(e.target.value)}/></label>
    <label>Alimentação (R$)<input type="number" min="0" step=".01" value={food} onChange={e=>setFood(e.target.value)}/></label>
    <button type="button" className={styles.full} onClick={()=>{if(window.confirm("Iniciar o detalhamento com valores zerados? O orçamento original permanecerá no histórico."))setDetails({...emptyLogistics});}}>Ativar cálculo detalhado</button>
    </>}
    <p className={styles.full}><strong>Total de logística: {money(logistics)}</strong></p>
    {!logisticsValid&&<p className={styles.full} role="alert">Revise as quantidades e valores da logística antes de salvar.</p>}
    <h3 className={styles.full}>Pagamento</h3>
    <label>Entrada no Pix (opcional)<input type="number" min="0" max={net/100} step=".01" value={entry} onChange={e=>setEntry(e.target.value)} onBlur={()=>setEntry(priceText(upfront))}/></label>
    <label>Forma de pagamento do saldo<select value={method} onChange={e=>{setMethod(e.target.value);setStatus("");}}><option value="pix">Pix — sem acréscimo</option>{options.map(o=><option key={o.n} value={o.n}>Cartão {o.n}x — {(o.bps/100).toFixed(2).replace(".",",")}%</option>)}<option value="custom">Cartão — taxa personalizada</option></select></label>
    {custom&&<><label>Quantidade de parcelas<input type="number" min="1" max="12" step="1" value={customN} onChange={e=>setCustomN(e.target.value)}/></label><label>Taxa descontada pela maquininha (%)<input inputMode="decimal" value={customRate} onChange={e=>setCustomRate(e.target.value)} placeholder="Ex.: 18,29"/></label></>}
    <label className={styles.full}>Observações da proposta (opcional)<textarea rows={4} maxLength={2000} value={observations} onChange={e=>setObservations(e.target.value)} placeholder="Datas, condições negociadas, responsabilidades da empresa ou informações complementares."/></label>
    <p className={styles.full}>Referência InfinitePay informada pela MBA. Para outra maquininha ou número de parcelas, confirme a taxa e use a opção personalizada. A taxa é repassada somente sobre o saldo pago no cartão.</p>
   </div>
  </section>
  <section className={styles.card}>
   <h2>Resumo da proposta</h2>
   <dl className={quoteStyles.breakdown}><dt>Treinamento</dt><dd>{money(base)}</dd><dt>CAAR ({count} pessoas)</dt><dd>{money(caarTotal)}</dd><dt>{labels.travel}</dt><dd>{money(amounts.travel)}</dd><dt>{labels.hotel}</dt><dd>{money(amounts.hotel)}</dd><dt>{labels.food}</dt><dd>{money(amounts.food)}</dd><dt>Total de logística</dt><dd>{money(logistics)}</dd><dt>Valor de referência no Pix</dt><dd>{money(net)}</dd><dt>Entrada no Pix</dt><dd>{money(upfront)}</dd>{validRate&&<><dt>Acréscimo do cartão</dt><dd>{money(gross-balance)}</dd></>}</dl>
   {validRate?<div className={quoteStyles.total} aria-live="polite"><small>Valor final para o cliente</small><strong>{money(total)}</strong><span>{payment}</span><small>Recebimento após taxa do cartão: {money(net)} (antes dos demais custos).</small></div>:<p role="alert">Informe uma taxa válida entre 0 e 99,99%.</p>}
   <div className={quoteStyles.internal}><h3>Economia da equipe à vista</h3><dl className={quoteStyles.breakdown}><dt>Investimento médio por pessoa ({participants} participantes)</dt><dd>{money(savings.perPerson)}</dd>{savings.hasSavings&&<><dt>Economia média por pessoa</dt><dd>{money(savings.savingsPerPerson)}</dd><dt>Economia total da equipe</dt><dd>{money(savings.savingsTotal)}</dd></>}</dl>{!savings.hasSavings&&<p>Não há economia sobre o valor avulso nesta configuração.</p>}<small>Referência: {money(referencePrice)} por aluno à vista, comparada ao orçamento completo com CAAR contratado e logística.</small></div>
   <div className={quoteStyles.comparison}><h3>Comparação rápida do saldo</h3>{[{n:0,bps:0},...options].map(o=>{const g=Math.ceil(balance*10000/(10000-o.bps));return <div key={o.n}><span>{o.n===0?"Pix":o.n+"x no cartão"}</span><strong>{o.n===0?money(g):installments(g,o.n)}</strong><small>Total com entrada: {money(upfront+g)}</small></div>})}</div>
   <div className={styles.form}><button type="button" disabled={!validRate||!logisticsValid||!company.trim()||generating||historyBusy} onClick={()=>void saveQuote(false)}>{generating?"Salvando...":selected?"Salvar alterações":"Salvar orçamento"}</button><button type="button" disabled={!validRate||!logisticsValid||!company.trim()||generating||historyBusy} onClick={()=>void saveQuote(true)}>{generating?"Processando...":"Salvar e baixar PDF"}</button><button type="button" disabled={!validRate||!logisticsValid||!company.trim()||generating||historyBusy} onClick={()=>void saveQuote(false,true)}>Salvar e copiar para WhatsApp</button></div>
   {!company.trim()&&<p>Informe a razão social ou nome da fazenda para habilitar a emissão do PDF.</p>}
   <p>O PDF e o texto para WhatsApp mostram o preço à vista e as alternativas de cartão em 12x, 6x e 1x, sem totais parcelados. A taxa personalizada altera a opção correspondente quando for 12x, 6x ou 1x. Custos internos e lucro não são incluídos.</p>
   {status&&<p role="status">{status}</p>}
   {validRate&&<details><summary>Visualizar texto da proposta</summary><textarea aria-label="Texto da proposta" readOnly rows={12} className={quoteStyles.preview} value={lines}/></details>}
  </section>
  <section className={styles.card}><h2>Controle interno — não enviado ao cliente</h2><p>Estime o resultado antes dos impostos, considerando que a logística seja integralmente reembolsada.</p>
    <div className={styles.form}><label>Aluguel do drone (R$)<input type="number" min="0" step=".01" value={rental} onChange={e=>setRental(e.target.value)}/></label><label>Custo real do CAAR por aluno (R$)<input type="number" min="0" step=".01" value={caarCost} onChange={e=>setCaarCost(e.target.value)} placeholder="Informe o custo do parceiro"/></label><label>Outros custos (R$)<input type="number" min="0" step=".01" value={other} onChange={e=>setOther(e.target.value)}/></label></div>
    {costKnown?<div className={quoteStyles.internal}><span>Resultado estimado antes de impostos</span><strong>{money(margin)}</strong></div>:<p>Informe o custo real do CAAR para calcular o resultado.</p>}
  </section>
 </>;
}
