# Laboratório operacional isolado — AgroVoo, 02/12/2026

Base: PR #210, a48688b. Escopo autorizado: validação offline das etapas posteriores ao início de uma aplicação; nenhum novo modo de liberação de voo, endpoint, configuração de produção, migration ou credencial.

## Executar

Com as dependências originais do repositório instaladas, a partir de `apps/mba-labs-core`:

```sh
node --experimental-transform-types --test tests/dronegestor-operational-isolated.test.mjs
```

Opcional: `DRONE_QA_OUTPUT` aponta para um diretório dedicado de evidências; escreve somente JSON agregado, sem PDF, identidade oficial ou dados privados. No notebook foi criada uma cópia separada em AgroVoo-QA/operacional-isolado-a48688b, sem alterar o checkout existente. Sintaxe do novo roteiro conferida. A instalação local das dependências originais parou em ETARGET para PGlite 0.5.17; não substituir versões do projeto. Execução funcional depende da validação do CI.

## Isolamento e limites

Três bancos PGlite descartáveis e independentes. O código usa handlers reais, com sessão e transporte SQL de teste injetados pelo mesmo ponto de entrada da suíte existente. Fetch externo proibido durante cada cenário. O banco é fechado/reaberto para verificar persistência, e removido no final. Não lê variáveis de acesso, cookies, Supabase, Google Drive ou cadastros reais. O PDF é construído e conferido somente em memória; não é gravado, compartilhado nem submetido ao MAPA.

Cada teste de etapas posteriores parte de um estado histórico artificial, previamente definido na sua própria base descartável. Não modifica uma OS cuja decolagem foi recusada para forçar sua continuidade. Identificações e referências são explicitamente HOMOLOGACAO/SEM-VALIDADE. Metadados de documentos/autorizações no cenário positivo representam apenas uma hipótese de dossiê histórico conferido; nenhum documento oficial, voo ou aprovação física existe. A validação contínua da decolagem e retomada legítimas permanece separada e bloqueada para placeholders.

| Cenário | Critérios de aprovação |
| --- | --- |
| Parcial | 8/20 ha, 2 cargas, 80 L, 12 ha restantes; recuperação em disco; revisão desatualizada e duplicata modificada recusadas; retry idêntico reconhecido; retomada fictícia, conclusão prematura e pacote final recusados; OS preservada |
| Complementação sem documentação | Recusa substituição de carga anterior; conclusão sem autorização documental recusada; estado e ausência de finalização preservados após reabrir |
| Histórico sintético retomado | Complemento de 12 ha, total 20 ha/200 L/5 cargas; sincronização e conclusão idempotente, histórico e recuperação; piloto não encerra tecnicamente; RT encerra; pacote PDF parseável em memória; outra empresa sem acesso |

Nenhuma dessas verificações é homologação de voo real, continuidade integral pela UI autenticada, RLS/PostgREST, documento oficial, XLSX MAPA ou integração real com o provedor Drive. Não repetir a suíte anterior de bloqueio por identificação fictícia. O resultado deste novo roteiro deve ser confirmado pela execução, e não apenas pela sua existência.
