"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { DroneOsPilotStep } from "./DroneOsPilotStep";

type Item = { entityId:string; data:{nome:string; clienteId?:string; municipio?:string; uf?:string; numero?:string} };
const url = "/api/dronegestor/cadastros";
const home = "/apps/agrovoo/gestao";
const steps = ["Cliente", "Fazenda", "Serviço", "Revisão"];
const field = "min-w-0 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base font-normal";
const secondary = "min-h-12 rounded-xl border border-emerald-700 px-4 font-bold text-emerald-800";
const primary = "min-h-12 rounded-xl bg-emerald-700 px-4 font-bold text-white disabled:opacity-50";
const blank = {areaHa:"", cultura:"", alvo:"", dataPrevista:"", observacoes:""};

async function request(type:string,data?:object) {
  const res = await fetch(data ? url : url+"?type="+type, data
    ? {method:"POST", headers:{"Content-Type":"application/json"},body:JSON.stringify({type,data})}
    : {cache:"no-store"});
  const payload = await res.json();
  if (!res.ok || !payload.ok) throw new Error(payload.error || "Falha ao acessar os cadastros.");
  return payload;
}

export function NovaOS(){
  const [step,setStep] = useState(0);
  const [clients,setClients] = useState<Item[]>([]);
  const [farms,setFarms] = useState<Item[]>([]);
  const [client,setClient] = useState("");
  const [farm,setFarm] = useState("");
  const [adding,setAdding] = useState(false);
  const [service,setService] = useState(blank);
  const [order,setOrder] = useState<Item>();
  const [loading,setLoading] = useState(true);
  const [retry,setRetry] = useState(0);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const options = farms.filter(x=>x.data.clienteId===client);
  const customer = clients.find(x=>x.entityId===client);
  const property = options.find(x=>x.entityId===farm);
  const area = Number(service.areaHa.replace(",","."));

  useEffect(()=>{
    let live=true;
    Promise.all([request("cliente"),request("fazenda")]).then(([c,f])=>{
      if(!live)return;
      setClients(c.items);
      setFarms(f.items);
      setLoading(false);
    }).catch(e=>{if(live)setError(e.message)});
    return ()=>{live=false};
  },[retry]);

  function go(next:number, message=""){
    setError("");setAdding(false);setNotice(message);setStep(next);
    window.scrollTo(0,0);
  }
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(saving)return;
    const values = Object.fromEntries(new FormData(e.currentTarget));
    setSaving(true);setError("");setNotice("");
    try{
      if(step===0){
        let id = client;
        if(adding){
          const {item} = await request("cliente",values);
          setClients(list=>[item,...list]); id=item.entityId;
        }
        if(!id)throw new Error("Escolha um cliente.");
        if(id!==client){setFarm("");setService(blank)}
        setClient(id);go(1,adding?"Cliente salvo com sucesso.":"");
      }else if(step===1 && customer){
        let id = farm;
        if(adding){
          const {item} = await request("fazenda",{...values,clienteId:client});
          setFarms(list=>[item,...list]); id=item.entityId;
        }else if(!property)throw new Error("Escolha uma fazenda deste cliente.");
        if(id!==farm)setService(blank);
        setFarm(id);go(2,adding?"Fazenda salva com sucesso.":"");
      }else if(customer && property){
        if(!Number.isFinite(area)||area<=0)throw new Error("Informe uma área maior que zero.");
        if(step===2){go(3);return}
        const {item} = await request("os",{...service,clienteId:client,fazendaId:farm,areaHa:area});
        setOrder(item);window.scrollTo(0,0);
      }
    }catch(err){setError(err instanceof Error?err.message:"Falha ao salvar.")}
    finally{setSaving(false)}
  }

  if(order)return <div className="mx-auto grid w-full max-w-xl gap-4 py-4">
    <section role="status" className="rounded-2xl bg-emerald-50 p-5 text-emerald-950">
      <h1 className="text-xl font-black">OS criada com sucesso</h1>
      <strong>{order.data.numero}</strong>
      <p>{customer?.data.nome} · {property?.data.nome} · {area.toLocaleString("pt-BR")} ha</p>
    </section>
    <DroneOsPilotStep canManage fixedId={order.entityId}/>
    <Link className="agro-button agro-button-primary" href={home} replace>Voltar às operações</Link>
  </div>;

  const list = step===0?clients:options;
  return <section className="mx-auto grid w-full max-w-xl gap-4 rounded-2xl border border-emerald-100 bg-white p-4 text-slate-900 shadow-sm sm:p-6">
    <div className="flex items-center justify-between">
      <h1 className="text-2xl font-black">Nova OS</h1>
      {!saving&&<Link href={home} replace className="text-sm font-bold text-emerald-800">Sair</Link>}
    </div>
    <div className="flex gap-1" aria-hidden>{steps.map((label,i)=><span key={label} className={"h-1.5 flex-1 rounded-full "+(i<=step?"bg-emerald-700":"bg-slate-100")}/>)}</div>
    <h2 className="text-lg font-bold"><span className="text-sm text-emerald-700">{step+1} de 4 · </span>{steps[step]}</h2>
    {notice&&<p role="status" className="text-sm text-emerald-800">{notice}</p>}
    {step>0&&<div className="break-words rounded-xl bg-slate-50 p-3 text-sm">
      <strong>{customer?.data.nome}</strong>
      {step>1&&<p>{property?.data.nome} · {property?.data.municipio}/{property?.data.uf}</p>}
    </div>}
    {loading ? error?<><p role="alert">{error}</p><button className={secondary} onClick={()=>{setError("");setRetry(retry+1)}}>Tentar novamente</button></>:<p>Carregando cadastros…</p> :
    <form key={step} onSubmit={submit}>
      <fieldset disabled={saving} className="grid min-w-0 gap-4 text-sm font-semibold">
        {step<2&&<>
          {!adding&&(list.length?<label>Escolha {step===0?"o cliente":"a fazenda"}
            <select required className={field} value={step===0?client:farm} onChange={e=>{
              if(step===0){setClient(e.target.value);setFarm("");setService(blank)}
              else{setFarm(e.target.value);setService(blank)}
            }}>
              <option value="">Selecione…</option>
              {list.map(x=><option value={x.entityId} key={x.entityId}>{x.data.nome}{step===1?" · "+x.data.municipio+"/"+x.data.uf:""}</option>)}
            </select></label>:<p>{step===0?"Nenhum cliente cadastrado.":"Este cliente ainda não tem fazendas cadastradas."}</p>)}
          <button type="button" className={secondary} onClick={()=>{setAdding(!adding);setError("");setNotice("")}}>
            {adding?"Voltar à seleção":step===0?"+ Cadastrar cliente":"+ Cadastrar fazenda"}
          </button>
          {adding&&(step===0?<>
            <label>Nome ou razão social<input className={field} required name="nome"/></label>
            <label>CPF ou CNPJ (opcional)<input className={field} name="cpfCnpj"/></label>
            <label>Telefone (opcional)<input className={field} type="tel" name="telefone"/></label>
            <label>E-mail (opcional)<input className={field} type="email" name="email"/></label>
          </>:<>
            <label>Nome da fazenda<input className={field} required name="nome"/></label>
            <label>Município<input className={field} required name="municipio"/></label>
            <label>UF<input className={field} required name="uf" defaultValue="TO" pattern="[A-Za-z]{2}" maxLength={2}/></label>
          </>)}
        </>}
        {step===2&&<>
          <label>Área prevista (ha)<input className={field} required inputMode="decimal" placeholder="Ex. 12,5" value={service.areaHa} onChange={e=>setService({...service,areaHa:e.target.value})}/></label>
          <p className="text-xs font-normal text-slate-600">O piloto define os talhões em campo.</p>
          <label>Cultura (opcional)<input className={field} maxLength={120} value={service.cultura} onChange={e=>setService({...service,cultura:e.target.value})}/></label>
          <label>Alvo (opcional)<input className={field} maxLength={160} value={service.alvo} onChange={e=>setService({...service,alvo:e.target.value})}/></label>
          <label>Data prevista (opcional)<input className={field} type="date" value={service.dataPrevista} onChange={e=>setService({...service,dataPrevista:e.target.value})}/></label>
          <label>Observações (opcional)<textarea className={field} maxLength={800} value={service.observacoes} onChange={e=>setService({...service,observacoes:e.target.value})}/></label>
        </>}
        {step===3&&<div className="grid gap-2 break-words">
          <strong>Área prevista de {area.toLocaleString("pt-BR",{maximumFractionDigits:10})} ha</strong>
          {service.cultura&&<p>Cultura · {service.cultura}</p>}
          {service.alvo&&<p>Alvo · {service.alvo}</p>}
          {service.dataPrevista&&<p>Data · {service.dataPrevista.split("-").reverse().join("/")}</p>}
          {service.observacoes&&<p>{service.observacoes}</p>}
          <p className="font-normal">Você poderá indicar o piloto depois de criar a OS.</p>
        </div>}
        {error&&<p role="alert" className="text-red-700">{error}</p>}
        {(step>=2||adding||list.length>0)&&<button type="submit" className={primary}>{saving?"Salvando…":adding?"Salvar e continuar":step===3?"Criar OS":step===2?"Revisar OS":"Continuar"}</button>}
        {step>0&&<button className={secondary} type="button" onClick={()=>go(step-1)}>Voltar</button>}
      </fieldset>
    </form>}
  </section>;
}
