type Source="profile"|"surface"|"rgb";
export const REPORT_TRANSFER_KEY="mba-geomap:report-result:v1";
const TTL=15*60*1000;
const specs={
 profile:{title:"Perfil topográfico",fields:[["distance","Distância horizontal","m"],["net","Desnível final","m"],["ascent","Subida observada","m"],["descent","Descida observada","m"],["missing","Amostras sem cota",""]],note:"Perfil sobre grade amostrada; subida e descida não incluem lacunas. Precisão vertical não verificada."},
 surface:{title:"Cubagem delimitada",fields:[["areaSelected","Área selecionada","m²"],["areaValid","Área válida comum","m²"],["positive","Volume acima da referência","m³"],["negative","Volume abaixo da referência","m³"],["net","Saldo","m³"],["coveragePercent","Cobertura válida","%"],["mean","Diferença média","m"],["excluded","Células excluídas",""]],note:"Estimativa por centro de células em grade amostrada; datum vertical e precisão de campo não verificados."},
 rgb:{title:"Índice RGB exploratório",fields:[["valid","Pixels válidos",""],["excluded","Pixels excluídos",""],["mean","Média do índice",""],["threshold","Limiar exploratório",""],["abovePercent","Pixels acima do limiar","%"]],note:"Índice de bandas visíveis, não NDVI, não diagnóstico de saúde e não área de cobertura vegetal."}
} as const;
type Payload={kind:"geomap-report-result";version:1;source:Source;createdAt:number;values:Record<string,number|null>;method:string};
function methodFor(source:Source,method:string){const accepted=source==="profile"?["seção reta"]:source==="surface"?["plano horizontal","segunda superfície"]:["ExG","VARI"];if(!accepted.includes(method))throw Error("Método de análise inválido");return method;}
export function createTransfer(source:Source,values:Record<string,number|null>,method:string,now=Date.now()):Payload{
 if(!Object.hasOwn(specs,source))throw Error("Tipo de resultado inválido");
 const normalized:Record<string,number|null>={};
 for(const [key] of specs[source].fields){const v=values[key];if(v===null&&source==="profile"&&key==="net"){normalized[key]=null;continue;}if(typeof v!=="number"||!Number.isFinite(v)||Math.abs(v)>1e15)throw Error("Resultado inválido: "+key);if(["distance","ascent","descent","missing","areaSelected","areaValid","positive","negative","coveragePercent","excluded","valid","abovePercent"].includes(key)&&v<0)throw Error("Resultado negativo incompatível");if(key.endsWith("Percent")&&v>100)throw Error("Percentual inválido");normalized[key]=v;}
 return {kind:"geomap-report-result",version:1,source,createdAt:now,values:normalized,method:methodFor(source,method)};
}
export function readTransfer(raw:string,now=Date.now()):Payload{
 if(raw.length>8192)throw Error("Resultado acima do limite");
 const v=JSON.parse(raw) as Payload;
 if(!v||v.kind!=="geomap-report-result"||v.version!==1||!Object.hasOwn(specs,v.source)||!Number.isFinite(v.createdAt)||v.createdAt>now||now-v.createdAt>TTL||!v.values||typeof v.values!=="object")throw Error("Resultado inválido ou expirado; envie novamente pela análise");
 return createTransfer(v.source,v.values,v.method,v.createdAt);
}
export function resultText(p:Payload){
 const s=specs[p.source];
 return [s.title+" — "+p.method,...s.fields.map(([key,label,unit])=>label+": "+(p.values[key]===null?"indisponível":p.values[key]!.toLocaleString("pt-BR",{maximumFractionDigits:4}))+(unit&&p.values[key]!==null?" "+unit:"")),s.note].join("\n");
}
export function sendReportResult(source:Source,values:Record<string,number|null>,method:string){
 const p=createTransfer(source,values,method);sessionStorage.setItem(REPORT_TRANSFER_KEY,JSON.stringify(p));window.location.assign("/apps/geomap/relatorios");
}
