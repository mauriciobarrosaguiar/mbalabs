import assert from "node:assert/strict";
import test from "node:test";
import {leadPriority,leadPriorityLabel,activeLead} from "../src/app/mba-treinamentos/admin/operations.ts";
test("CRM prioriza retornos vencidos, hoje, novos e ativos; encerrados por último",()=>{
 const now=Date.parse("2026-12-16T16:00:00Z");
 const today="2026-12-16";
 const examples=[
  [{stage:"negociacao",follow_up:"2026-12-16T15:59:00Z"},0],
  [{stage:"contato",follow_up:"2026-12-16T20:00:00Z"},1],
  [{stage:"novo",follow_up:null},2],
  [{stage:"negociacao",follow_up:"2026-12-17T20:00:00Z"},3],
  [{stage:"convertido",follow_up:"2026-12-15T20:00:00Z"},4],
  [{stage:"perdido",follow_up:"2026-12-15T20:00:00Z"},4],
 ];
 for(const [l,p] of examples){assert.equal(leadPriority(l,now,today),p);assert.equal(activeLead(l),p!==4);}
 assert.equal(leadPriorityLabel(0),"Retorno atrasado");
});
