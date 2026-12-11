// Inventário somente leitura. Não apaga, não desativa e não modifica o banco.
import { execFileSync } from "node:child_process";
const root=execFileSync("git",["rev-parse","--show-toplevel"],{encoding:"utf8"}).trim();
const ref=process.argv[2]||"HEAD";
const git=(args)=>execFileSync("git",args,{cwd:root,encoding:"utf8",maxBuffer:64*1024*1024});
const modules=[
 ["LavaGestor",/lavagestor|lava-?gestor/i],
 ["BikeComanda",/bike-?comanda/i],
 ["Portal Associativo",/portal[-_]associativo|\bassoc_/i],
 ["LexGestor",/lex-?gestor/i],
 ["MBA Conteúdo IA",/conteudo[-_]ia/i],
 ["MBA Escola",/mba[-_]escola|\bescola_/i],
 ["Elshaday Gestão",/elshaday|\bigreja_/i],
 ["Google Empresas",/google[-_]empresas|\bgmb_/i]
];
const base=git(["ls-tree","-r","-l","-z",ref]).split("\0").filter(Boolean).map(line=>{
 const tab=line.indexOf("\t"),meta=line.slice(0,tab).trim().split(/\s+/);
 return {path:line.slice(tab+1),bytes:Number(meta[3])||0};
});
const protectedPath=/^(packages\/shared\/|supabase\/migrations\/|infra\/supabase\/|\.github\/)|(?:^|\/)(?:package(?:-lock)?\.json|next\.config\.[^/]+|vercel\.json|proxy\.ts|middleware\.ts|app-registry\.ts|core-data\.ts|site-config\.ts|RouteThemeController\.tsx)$/i;
const report=modules.map(([module,pattern])=>{
 const named=base.filter(f=>pattern.test(f.path));
 let referenced=[];
 try{referenced=git(["grep","-I","-l","-i","-E","-e",pattern.source.replace(/\\b/g,""),ref,"--","apps","packages","supabase","infra","docs"]).split("\n").filter(Boolean).map(p=>p.startsWith(ref+":")?p.slice(ref.length+1):p);}
 catch(e){if(e.status!==1)throw e;}
 const names=new Set(named.map(f=>f.path));
 return {module,matchedFileCount:named.length,matchedBytes:named.reduce((s,f)=>s+f.bytes,0),candidatePaths:named.filter(f=>!protectedPath.test(f.path)).map(f=>f.path),protectedPaths:named.filter(f=>protectedPath.test(f.path)).map(f=>f.path),externalReferences:referenced.filter(p=>!names.has(p))};
});
console.log(JSON.stringify({ref,commit:git(["rev-parse",ref]).trim(),warning:"Bytes de blobs da árvore atual, não espaço real do Git. Correspondência de nomes não autoriza exclusão. Referências dinâmicas e integrações precisam de revisão.",modules:report},null,2));
