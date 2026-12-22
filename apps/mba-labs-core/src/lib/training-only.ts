// Isolate the official domain without removing historical records or other deployments.
export const TRAINING_HOME="/mba-treinamentos";
export const TRAINING_ADMIN=TRAINING_HOME+"/admin";
export function isTrainingHost(host:string|null|undefined){
 return isLegacyTrainingHost(host)||isAgroDronesHost(host);
}
const hostname=(host:string|null|undefined)=>(host??"").toLowerCase().replace(/:\d+$/,"");
export function isLegacyTrainingHost(host:string|null|undefined){return ["mbalabs.com.br","www.mbalabs.com.br"].includes(hostname(host));}
export function isAgroDronesHost(host:string|null|undefined){return ["mbaagrodrones.com.br","www.mbaagrodrones.com.br"].includes(hostname(host));}
export function agroDronesCutoverEnabled(){try{const url=new URL(process.env.MBA_TRAINING_PUBLIC_URL??"");return url.protocol==="https:"&&isAgroDronesHost(url.hostname);}catch{return false;}}
export function trainingRoute(path:string){
 if(path==="/" )return "home";
 if(path==="/dashboard"||path.startsWith("/dashboard/")||path==="/selecionar-app")return "admin";
 if(path===TRAINING_HOME||path.startsWith(TRAINING_HOME+"/")||path.startsWith("/_next/"))return "allow";
 if(["/login","/recuperar-senha","/alterar-senha","/sair","/offline","/manifest.webmanifest","/sw.js","/favicon.ico","/apple-icon","/robots.txt","/sitemap.xml","/politica-de-privacidade","/termos-de-uso","/api/auth/resolve","/api/auth/log","/api/health","/api/cotacoes/backup/supabase"].includes(path))return "allow";
 return path.startsWith("/api/")?"retired-api":"home";
}

 // Restrict post-login deep links to the administrative workspace.
export function trainingAdminDestination(value:string|string[]|null|undefined){
 const next=Array.isArray(value)?value[0]:value;
 return next&&next.length<=4096&&!/[\r\n]/.test(next)&&(next===TRAINING_ADMIN||next.startsWith(TRAINING_ADMIN+"?"))?next:TRAINING_ADMIN;
}
