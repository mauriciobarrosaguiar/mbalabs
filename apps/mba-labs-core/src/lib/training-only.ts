// Isolate the official domain without removing historical records or other deployments.
export const TRAINING_HOME="/mba-treinamentos";
export const TRAINING_ADMIN=TRAINING_HOME+"/admin";
export function isTrainingHost(host:string|null|undefined){
 return ["mbalabs.com.br","www.mbalabs.com.br"].includes((host??"").toLowerCase().replace(/:\d+$/,""));
}
export function trainingRoute(path:string){
 if(path==="/" )return "home";
 if(path==="/dashboard"||path.startsWith("/dashboard/")||path==="/selecionar-app")return "admin";
 if(path===TRAINING_HOME||path.startsWith(TRAINING_HOME+"/")||path.startsWith("/_next/"))return "allow";
 if(["/login","/recuperar-senha","/alterar-senha","/sair","/offline","/manifest.webmanifest","/sw.js","/favicon.ico","/apple-icon","/robots.txt","/sitemap.xml","/politica-de-privacidade","/termos-de-uso","/api/auth/resolve","/api/auth/log","/api/health","/api/cotacoes/backup/supabase"].includes(path))return "allow";
 return path.startsWith("/api/")?"retired-api":"home";
}
