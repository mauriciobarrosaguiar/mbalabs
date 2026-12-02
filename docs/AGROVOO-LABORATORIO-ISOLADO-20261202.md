# Laboratório operacional isolado — AgroVoo, 02/12/2026

Base: PR #210, a48688b. Escopo autorizado: validação offline das etapas posteriores ao início de uma aplicação; nenhum novo modo de liberação de voo, endpoint, configuração de produção, migration ou credencial.

## Executar

Com as dependências originais do repositório instaladas, a partir de `apps/mba-labs-core`:

```sh
node --experimental-transform-types --test tests/dronegestor-operational-isolated.test.mjs
```

Opcional: `DRONE_QA_OUTPUT` aponta para um diretório dedicado de evidências; escreve somente JSON agregado, sem PDF, identidade oficial ou dados privados. No notebook foi criada uma cópia separada em AgroVoo-QA/operacional-isolado-a48688b, sem alterar o checkout existente. Sintaxe do novo roteiro conferida. A instalação local das dependências originais parou em ETARGET para PGlite 0.5.17; não substituir versões do projeto. A segunda instalação, consultando o registro atualizado, obteve as versões originais e permitiu executar a validação local.

## Isolamento e limites

Três bancos PGlite descartáveis e independentes. O código usa handlers reais, com sessão e transporte SQL de teste injetados pelo mesmo ponto de entrada da suíte existente. Fetch externo proibido durante cada cenário. O banco é fechado/reaberto para verificar persistência, e removido no final. Não lê variáveis de acesso, cookies, Supabase, Google Drive ou cadastros reais. O PDF é construído e conferido somente em memória; não é gravado, compartilhado nem submetido ao MAPA.

Cada teste de etapas posteriores parte de um estado histórico artificial, previamente definido na sua própria base descartável. Não modifica uma OS cuja decolagem foi recusada para forçar sua continuidade. Identificações e referências são explicitamente HOMOLOGACAO/SEM-VALIDADE. Metadados de documentos/autorizações no cenário positivo representam apenas uma hipótese de dossiê histórico conferido; nenhum documento oficial, voo ou aprovação física existe. A validação contínua da decolagem e retomada legítimas permanece separada e bloqueada para placeholders.

| Cenário | Critérios de aprovação |
| --- | --- |
| Parcial | 8/20 ha, 2 cargas, 80 L, 12 ha restantes; recuperação em disco; revisão desatualizada e duplicata modificada recusadas; retry idêntico reconhecido; retomada fictícia, conclusão prematura e pacote final recusados; OS preservada |
| Complementação sem documentação | Recusa substituição de carga anterior; conclusão sem autorização documental recusada; estado e ausência de finalização preservados após reabrir |
| Histórico sintético retomado | Complemento de 12 ha, total 20 ha/200 L/5 cargas; sincronização e conclusão idempotente, consulta do registro finalizado e recuperação; piloto não encerra tecnicamente; RT encerra; pacote PDF parseável em memória; outra empresa sem acesso |

Nenhuma dessas verificações é homologação de voo real, continuidade integral pela UI autenticada, RLS/PostgREST, documento oficial, XLSX MAPA ou integração real com o provedor Drive. Não repetir a suíte anterior de bloqueio por identificação fictícia. O resultado deste novo roteiro deve ser confirmado pela execução, e não apenas pela sua existência.

## Resultado confirmado — 02/12/2026

- Commit dos testes: 99735fd8c250f7c9dd795fcedccb53303bf9932d.
- CI 46896665312: concluído com sucesso; os três subtestes novos constam como ok 290, 291 e 292. Suíte: 432 casos, 431 aprovados, zero falhas, um ignorado. Os trabalhos financeiros e OAuth descartáveis também concluíram com sucesso pelo CI já configurado; não houve implantação.
- Notebook: Next 16.3.3, PGlite 0.5.17 e pdf-lib 1.17.1 confirmados pelo lock local. Execução direcionada: 3/3 aprovados, zero falhas/ignorados, exit 0. Evidência agregada em AgroVoo-QA/operacional-isolado-a48688b/evidencias/operacional-isolado.json.
- Cenário parcial: 8 ha, 2 cargas, 80 L, 12 ha restantes; recuperação, proteção de revisão e retry idêntico aprovados. Alteração da duplicata, retomada fictícia e conclusão prematura recusadas com 409.
- Cenário sem documentação: carga adulterada recusada com 409; falta de autorização recusada com 400; nenhuma finalização persistida.
- Cenário histórico independente: 8 + 12 = 20 ha, cinco cargas, 200 L; conclusão e encerramento RT aprovados em dados simulados; PDF parseável de 6.875 bytes e duas páginas, somente em memória; empresa externa recusada. A consulta do registro finalizado foi exercitada, não a paginação/exportação da lista histórica pela interface.

O laboratório está preparado e executado com sucesso, sem credenciais, chamadas externas durante os cenários, alteração no código de voo, banco de produção ou documento oficial. A autorização e a retomada de voo reais, relatório MAPA original, implantação OAuth, testes UI restantes e revisão visual continuam pendentes. A simulação histórica positiva não comprova uma autorização de decolagem nem substitui homologação real.
