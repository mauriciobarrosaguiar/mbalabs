"use strict";
const $ = id => document.getElementById(id);
let statusSnapshot, timer, busy = false;
const profile = [{name:"fast-orthophoto",value:true},{name:"max-concurrency",value:1},{name:"auto-boundary",value:true},{name:"orthophoto-resolution",value:5}];
function message(text){$("message").textContent=text;}
function csrf(){return document.cookie.split("; ").find(c=>c.startsWith("csrftoken="))?.split("=").slice(1).join("=") || "";}
async function api(path, options={}){
 const r=await fetch(path,{...options,credentials:"same-origin",headers:{...options.headers,...(options.method?{"X-CSRFToken":decodeURIComponent(csrf())}:{})}});
 if(!r.ok){let detail;try{detail=await r.json();}catch{detail={};}throw Error(detail.error||detail.detail||`WebODM HTTP ${r.status}. Verifique o login local.`);}
 return r.json();
}
function items(value){if(Array.isArray(value))return value;if(value.next)throw Error("Há mais páginas de projetos ou tarefas. Consulte o WebODM completo.");return value.results||[];}
function button(text,fn){const b=document.createElement("button");b.type="button";b.textContent=text;b.onclick=()=>fn().catch(e=>message(e.message));return b;}
async function tasks(){
 const project=$("projects").value;if(!project)return;
 const data=items(await api(`/api/projects/${project}/tasks/`));$("tasks").replaceChildren();
 for(const t of data){
  const row=document.createElement("article"), text=document.createElement("p");
  const labels={10:"Na fila",20:"Processando",30:"Falhou",40:"Concluído",50:"Cancelado"};
  const progress=typeof t.running_progress==="number"?` · ${(t.running_progress*100).toFixed(1)}%`:"";
  text.textContent=`${t.name} · ${labels[t.status]||"Preparando"}${progress}${t.processing_time>=0?` · ${(t.processing_time/1000).toFixed(0)} s`:" · duração indisponível"}${t.last_error?` · ${t.last_error}`:""}`;row.append(text);
  row.append(button("Ver logs",async()=>{const log=await api(`/api/projects/${project}/tasks/${t.id}/output/?f=json&limit=-1000`);$("logs").textContent=Array.isArray(log.lines)?log.lines.join("\n"):JSON.stringify(log,null,2);}));
  for(const asset of t.available_assets||[]){
   if(!/^[a-zA-Z0-9_.-]+$/.test(asset))continue;
   const a=document.createElement("a");a.href=`/api/projects/${project}/tasks/${t.id}/download/${encodeURIComponent(asset)}`;a.textContent=` ${asset} `;a.download=asset;row.append(a);
  }
  $("tasks").append(row);
 }
}
async function refresh(){
 const previous=$("projects").value;
 const projects=items(await api("/api/projects/"));$("projects").replaceChildren();
 for(const p of projects){const option=document.createElement("option");option.value=p.id;option.textContent=p.name;$("projects").append(option);}
 if([...$("projects").options].some(o=>o.value===previous))$("projects").value=previous;
 statusSnapshot=await api("/geomap-local/status");$("health").textContent=JSON.stringify(statusSnapshot,null,2);$("export").disabled=false;
 const available=await api("/api/processingnodes/options/");
 if(!Array.isArray(available)||profile.some(p=>!available.some(o=>o.name===p.name)))throw Error("O motor não confirmou todas as opções do perfil leve. Processamento bloqueado.");
 $("start").disabled=false;await tasks();message("Conectado ao WebODM local. Nenhuma fotografia enviada à nuvem.");
}
$("refresh").onclick=()=>refresh().catch(e=>message(e.message));
$("projects").onchange=()=>tasks().catch(e=>message(e.message));
$("export").onclick=()=>{if(!statusSnapshot)return;const url=URL.createObjectURL(new Blob([JSON.stringify(statusSnapshot,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="geomap-servidor-local.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$("create").onsubmit=async e=>{e.preventDefault();try{const f=new FormData();f.append("name",$("project-name").value);const p=await api("/api/projects/",{method:"POST",body:f});await refresh();$("projects").value=p.id;await tasks();}catch(err){message(err.message);}};
$("photos").onchange=()=>{const files=[...$("photos").files];$("selection").textContent=`${files.length} fotos · ${(files.reduce((n,f)=>n+f.size,0)/1048576).toFixed(1)} MiB. Confira EXIF/GPS no assistente do GeoMap antes de processar.`;};
$("plan").onchange=async()=>{try{const f=$("plan").files[0];if(!f)return;if(f.size>100000)throw Error("Plano muito grande");const p=JSON.parse(await f.text());if(p.kind!=="geomap-processing-plan"||p.schemaVersion!==1)throw Error("Plano incompatível");$("plan-info").textContent=JSON.stringify({projectId:p.projectId,photos:p.photos,requested:p.requiredProducts,localProfile:profile,notice:"Somente ortomosaico rápido e relatório; confirme quantidade e selecione os originais novamente. O plano não transfere fotos."},null,2);}catch(e){$("plan-info").textContent=e.message;}};
$("upload").onsubmit=async e=>{e.preventDefault();if(busy)return;try{
 const project=$("projects").value,files=[...$("photos").files];
 if(!project||files.length<5||files.length>60||files.some(f=>!(/\.jpe?g$/i.test(f.name)))||files.reduce((n,f)=>n+f.size,0)>500*1048576)throw Error("Selecione um projeto e entre 5 e 60 JPEGs, até 500 MiB no total.");
 busy=true;$("start").disabled=true;message("Enviando fotografias ao WebODM neste notebook…");
 const f=new FormData();f.append("name",$("task-name").value);f.append("options",JSON.stringify(profile));f.append("auto_processing_node","true");for(const file of files)f.append("images",file,file.name);
 await api(`/api/projects/${project}/tasks/`,{method:"POST",body:f});await tasks();message("Tarefa aceita pelo WebODM. O estado abaixo vem da API local.");
 }catch(err){message(err.message);}finally{busy=false;$("start").disabled=false;}};
refresh().catch(e=>message(e.message));
timer=setInterval(()=>{if(!document.hidden&&!busy)tasks().catch(e=>message(e.message));},10000);
window.addEventListener("pagehide",()=>clearInterval(timer));

$("terrain-form").onsubmit=async e=>{
 e.preventDefault();
 if(busy)return;
 const file=$("terrain-file").files[0];
 if(!file||!(/\.tiff?$/i.test(file.name))||file.size>64*1048576||!$("terrain-meters").checked){$("terrain-state").textContent="Selecione um MDT TIFF até 64 MiB e confirme a unidade vertical.";return;}
 busy=true;$("terrain-start").disabled=true;$("start").disabled=true;
 $("terrain-state").textContent="Processando neste notebook. Aguarde a resposta do motor; não há percentual estimado.";
 $("terrain-products").replaceChildren();$("terrain-summary").textContent="";
 try{
  const result=await api("/geomap-local/terrain",{method:"POST",body:file,headers:{"Content-Type":"application/octet-stream","X-GeoMap-Vertical-Unit":"m"}});
  if(result.state!=="completed"||!(/^[a-f0-9]{32}$/.test(result.job))||!Array.isArray(result.products))throw Error("Resposta inválida do motor");
  for(const p of result.products){
   if(!/^[a-zA-Z0-9_.-]+$/.test(p.name))continue;
   const row=document.createElement("p"),a=document.createElement("a");a.href="/geomap-local/terrain/"+result.job+"/"+encodeURIComponent(p.name);a.download=p.name;a.textContent=p.name;row.append(a,document.createTextNode(" · "+(p.bytes/1048576).toFixed(2)+" MiB"));$("terrain-products").append(row);
  }
  $("terrain-summary").textContent=JSON.stringify(result.summary,null,2);
  $("terrain-state").textContent="Concluído. Baixe os produtos e importe no GeoStudio. Os arquivos permanecem na pasta Resultados/Terreno-GeoMap.";
 }catch(err){$("terrain-state").textContent=err.message;}
 finally{busy=false;$("terrain-start").disabled=false;$("start").disabled=false;}
};

function prepareMode(){
 const mode=$("prepare-mode").value,mdt=mode==="mdt";
 $("prepare-file").accept=mode==="cloud"?".las,.laz":".tif,.tiff";
 $("prepare-file").value="";$("prepare-meters").required=mdt;$("prepare-meters").checked=false;$("prepare-unit").hidden=!mdt;
}
$("prepare-mode").onchange=prepareMode;
$("prepare-form").onsubmit=async e=>{
 e.preventDefault();if(busy)return;
 const mode=$("prepare-mode").value,file=$("prepare-file").files[0],ext=mode==="cloud"?/\.(las|laz)$/i:/\.tiff?$/i;
 if(!["mdt","cloud","rgb"].includes(mode)||!file||!ext.test(file.name)||file.size>64*1048576||(mode==="mdt"&&!$("prepare-meters").checked)){$("prepare-status").textContent="Arquivo inválido ou unidade não confirmada.";return;}
 busy=true;$("prepare-start").disabled=true;$("start").disabled=true;$("terrain-start").disabled=true;
 $("prepare-status").textContent="Preparando no motor local. Não há percentual estimado."; $("prepare-products").replaceChildren();$("prepare-summary").textContent="";
 try{
 const result=await api("/geomap-local/prepare/"+mode,{method:"POST",body:file,headers:{"Content-Type":"application/octet-stream",...(mode==="mdt"?{"X-GeoMap-Vertical-Unit":"m"}:{})}});
 if(result.state!=="completed"||result.mode!==mode||!(/^[a-f0-9]{32}$/.test(result.job))||!Array.isArray(result.products))throw Error("Resposta inválida");
 for(const p of result.products){if(!/^[a-zA-Z0-9_.-]+$/.test(p.name))continue;const row=document.createElement("p"),a=document.createElement("a");a.href="/geomap-local/prepare/"+result.job+"/"+encodeURIComponent(p.name);a.download=p.name;a.textContent=p.name;row.append(a);$("prepare-products").append(row);}
 $("prepare-summary").textContent=JSON.stringify(result.summary,null,2);
 $("prepare-status").textContent="Concluído. Baixe o arquivo e abra no módulo de análise correspondente. Resultados preservados em Resultados/Terreno-GeoMap.";
 }catch(err){$("prepare-status").textContent=err.message;}
 finally{busy=false;$("prepare-start").disabled=false;$("terrain-start").disabled=false;$("start").disabled=false;}
};

const autoStates={receiving:"Recebendo fotografias",checking:"Validando fotografias",submitting:"Enviando ao motor",queued:"Aguardando processamento",processing:"Processando",collecting:"Reunindo produtos",generating:"Gerando produtos",reporting:"Gerando relatórios",organizing:"Organizando arquivos",completed:"Pronto para baixar",partial:"Concluído com pendências",failed:"Falha no processamento",interrupted:"Interrompido"};
const activeStates=new Set(["receiving","checking","submitting","queued","processing","collecting","generating","reporting","organizing"]);
let autoRendered="";
let autoLoading=false,autoReady=false,autoActive=false,autoUnresolved=false,resuming=false;
function syncAutoButton(){$("auto-start").disabled=busy||!autoReady||autoActive||autoUnresolved||resuming;}
function resultCategory(p){
 const path=p.path;
 if(/Relatorio-|report\.pdf/i.test(path))return "Relatórios";
 if(/\/RGB\//.test(path))return "Agricultura de precisão";
 if(/\/Malha\/|\.glb$/.test(path))return "Modelos tridimensionais";
 if(/\/Terreno\/|\/(MDT|MDS)\.tif$/.test(path))return "Produtos topográficos";
 if(/Ortomosaico\.tif$|Nuvem\.laz$|Limite-reconstrucao/.test(path))return "Produtos fotogramétricos";
 return "Arquivos técnicos";
}
function fileLink(job,item,text){
 const a=document.createElement("a");a.href="/geomap-local/auto/"+job.job+"/download/"+item.path.split("/").map(encodeURIComponent).join("/");
 a.download=item.path.split("/").at(-1);a.textContent=text+" · "+(item.bytes/1048576).toFixed(2)+" MiB";return a;
}
async function autoRefresh(){
 if(autoLoading)return;autoLoading=true;
 try{
 const rows=await api("/geomap-local/auto");if(!Array.isArray(rows))throw Error("Resposta inválida");
 autoReady=true;autoActive=rows.some(j=>activeStates.has(j.state));autoUnresolved=rows.some(j=>j.recoverable&&["interrupted","failed"].includes(j.state));syncAutoButton();
 const ready=rows.filter(j=>["completed","partial"].includes(j.state)).length;
 $("auto-state").textContent=rows.length?(autoActive?"Processamento em andamento. ":autoUnresolved?"Retome o levantamento existente antes de iniciar outro. ":"")+ready+" levantamento(s) pronto(s) para baixar.":"Nenhum levantamento automático enviado.";
 const fingerprint=JSON.stringify(rows);if(fingerprint===autoRendered)return;
 const opened=new Set([...$("auto-jobs").querySelectorAll("article details[open]")].map(d=>d.closest("article").dataset.job+":"+d.querySelector("summary").textContent));
 $("auto-jobs").replaceChildren();
 for(const job of rows){
  if(!/^[a-f0-9]{32}$/.test(job.job))continue;
  const article=document.createElement("article"),title=document.createElement("h3"),status=document.createElement("p");
  article.className="result-card";article.dataset.job=job.job;title.textContent=(job.name||"Levantamento "+job.job.slice(0,8))+" · "+job.photos+" fotos";
  status.className="job-state state-"+job.state;status.textContent=autoStates[job.state]||job.state;article.append(title,status);
  if(job.message){const p=document.createElement("p");p.textContent=job.message;article.append(p);}
  if(job.state==="processing"&&typeof job.progress==="number"){const progress=document.createElement("progress");progress.max=100;progress.value=job.progress;progress.setAttribute("aria-label","Progresso do motor");article.append(progress);const p=document.createElement("p");p.textContent=job.progress.toFixed(1)+"% da fotogrametria; geração dos relatórios ocorre depois.";article.append(p);}
  if(job.finishedAt||job.updatedAt){const p=document.createElement("p");p.className="muted";p.textContent=(job.finishedAt?"Disponível desde ":"Atualizado em ")+new Date(job.finishedAt||job.updatedAt).toLocaleString("pt-BR");article.append(p);}
  if(job.recoverable&&["interrupted","failed"].includes(job.state)){
   const b=document.createElement("button");b.type="button";b.textContent="Retomar acompanhamento (sem reenviar fotos)";b.disabled=resuming||autoActive||busy;b.onclick=async()=>{resuming=true;b.disabled=true;syncAutoButton();try{await api("/geomap-local/auto/"+job.job+"/resume",{method:"POST"});$("auto-message").textContent="Retomada solicitada. A tarefa existente será localizada.";await autoRefresh();}catch(e){$("auto-message").textContent=e.message;}finally{resuming=false;syncAutoButton();}};article.append(b);
  }
  for(const issue of job.issues||[]){const p=document.createElement("p");p.textContent="Pendente: "+issue.produto+" — "+issue.motivo;article.append(p);}
  if(["completed","partial"].includes(job.state)){
   const products=job.products||[],zip=products.find(p=>p.path.endsWith("/Resultados-GeoMap.zip")||p.path==="Resultados-GeoMap.zip");
   if(zip){const a=fileLink(job,zip,"Baixar todos os resultados (ZIP)");a.className="download-primary";article.append(a);}
   const groups=["Produtos fotogramétricos","Produtos topográficos","Modelos tridimensionais","Agricultura de precisão","Relatórios","Arquivos técnicos"].map(label=>[label,p=>!p.path.endsWith("Resultados-GeoMap.zip")&&resultCategory(p)===label]);
   for(const [label,filter] of groups){const files=products.filter(filter);if(!files.length)continue;const details=document.createElement("details"),summary=document.createElement("summary");summary.textContent=label+" ("+files.length+")";details.append(summary);if(label==="Relatórios"||opened.has(job.job+":"+summary.textContent))details.open=true;for(const item of files){const p=document.createElement("p");p.append(fileLink(job,item,item.path.split("/").at(-1)));details.append(p);}article.append(details);}
  }
  $("auto-jobs").append(article);
 }
 autoRendered=fingerprint;
 }catch(e){autoReady=false;syncAutoButton();$("auto-state").textContent=e.message+" · Estado não atualizado. Entre novamente se necessário.";}finally{autoLoading=false;}
}
$("auto-photos").onchange=()=>{const f=[...$("auto-photos").files];$("auto-selection").textContent=f.length+" fotos · "+(f.reduce((n,p)=>n+p.size,0)/1048576).toFixed(1)+" MiB";};
$("auto-form").onsubmit=async e=>{
 e.preventDefault();if(busy||!autoReady||autoActive||autoUnresolved||resuming)return;
 const photos=[...$("auto-photos").files],total=photos.reduce((s,f)=>s+f.size,0);
 if(photos.length<5||photos.length>90||total>500*1048576||photos.some(f=>!(/\.jpe?g$/i.test(f.name))||f.size>64*1048576)){$("auto-message").textContent="Selecione 5 a 90 JPEGs originais, até 500 MiB e 64 MiB por foto.";return;}
 busy=true;syncAutoButton();
 try{
 const form=new FormData();form.append("name",$("auto-name").value.trim()||"Levantamento GeoMap "+new Date().toLocaleString("pt-BR"));
 $("auto-message").textContent="Criando levantamento e enviando fotos ao notebook…";
 const project=await api("/api/projects/",{method:"POST",body:form});
 if(!Number.isInteger(project.id)||project.id<1)throw Error("Projeto local não confirmado");
 $("auto-message").textContent="Recebendo fotografias no notebook…";
 const header=new TextEncoder().encode(JSON.stringify(photos.map(f=>f.size))),prefix=new Uint8Array(4);new DataView(prefix.buffer).setUint32(0,header.length);
 const job=await api("/geomap-local/auto/"+project.id,{method:"POST",body:new Blob([prefix,header,...photos]),headers:{"Content-Type":"application/octet-stream"}});
 $("auto-message").textContent="Levantamento recebido. Você pode fechar esta aba; mantenha o notebook e o agente em execução. Consulte os resultados aqui.";
 $("auto-photos").value="";$("auto-selection").textContent="";await autoRefresh();
 }catch(e){$("auto-message").textContent=e.message+" Confira a lista de tarefas antes de repetir um envio.";}finally{busy=false;syncAutoButton();}
};
$("auto-refresh").onclick=autoRefresh;syncAutoButton();autoRefresh();
const autoTimer=setInterval(()=>{if(!document.hidden)autoRefresh();},10000);window.addEventListener("pagehide",()=>clearInterval(autoTimer));

$("new-survey").onclick=()=>{$("automatic").scrollIntoView({behavior:"smooth"});$("auto-name").focus();};
