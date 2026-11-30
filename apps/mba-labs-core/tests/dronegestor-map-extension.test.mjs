import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

test("rota documental reconhece extensões KML/KMZ reais e não exige barra invertida",()=>{
 const source=readFileSync(new URL("../src/app/api/dronegestor/documentos/route.ts",import.meta.url),"utf8");
 const m=source.match(/const mapGeometryFile = (\/[^\n]+\/i)\.test\(file\.name\);/);
 assert.ok(m,"expressão de extensão não localizada");
 const regex=new RegExp(m[1].slice(1,-2),"i");
 for(const name of ["boundary.kml","mapa.KMZ","mapa.KmL"])assert.ok(regex.test(name),name);
 for(const name of ["mapa.png","mapakml","mapa.kml.exe"])assert.equal(regex.test(name),false,name);
 assert.ok(source.includes("await validateMapEvidenceFile(file.name, bytes)"));
});
test("seleção de KML/KMZ sugere categoria correta sem remover validação",()=>{
 const ui=readFileSync(new URL("../src/app/apps/dronegestor/documentos/AgroDocDocuments.tsx",import.meta.url),"utf8");
 assert.ok(ui.includes(String.raw`if (nextFile && /\.(?:kml|kmz)$/i.test(nextFile.name)) setType("mapa_aplicacao")`));
 assert.ok(ui.includes("KML/KMZ devem ser enviados na categoria Mapa da aplicação."));
});
