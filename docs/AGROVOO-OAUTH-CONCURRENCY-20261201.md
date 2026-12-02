# Concorrência da RPC OAuth — 01/12/2026

Código testado: e3a93f292bc80341ea5df6b6399385551b5d44f0 (PR #210). Nenhuma falha funcional comprovada; função/callback não alterados nesta missão.

Reutilizado `scripts/qa/agrovoo-oauth-concurrency.py`, com modo opt-in `--transactional` e os mesmos processos independentes psql. O modo original continua disponível, mas não foi executado. Os 15 testes aprovados não foram repetidos. Não foi necessário modificar o workflow existente ou disparar a suíte completa.

Servidor PostgreSQL real 16.11, descartável e restrito a loopback, banco `agrovoo_oauth_ci`; cliente psql 17.12. Binários temporários fora do repositório. O teste recusa outro banco/host. Fixture mínima local compatível com as colunas usadas pela RPC; sem execução de migrations do repositório. SQL exato da função e do índice propostos carregado somente nessa fixture. service_role nas duas chamadas concorrentes; o SECURITY DEFINER usa a função real, sem mocks.

Comando reproduzível na infraestrutura existente, com PGHOST=127.0.0.1, PGDATABASE=agrovoo_oauth_ci e demais parâmetros apontando para seu serviço descartável:

```sh
python3 scripts/qa/agrovoo-oauth-concurrency.py --transactional
```

## Evidências

[Resultados sanitizados](evidencias/agrovoo-oauth-concurrency-20261201/results.json): 8/8 cenários aprovados, quatro antes do índice e quatro depois. São seis corridas reais e dois casos de falha induzida. Uma terceira conexão observa o bloqueio/visibilidade; as duas conexões em disputa têm PIDs distintos, confirmados em pg_stat_activity. O teste exige wait_event=advisory e pg_blocking_pids contendo o PID da primeira conexão; não presume concorrência apenas pela ordem das respostas.

| Cenário (executado sem e com índice) | Evidência e resultado |
| --- | --- |
| Duas empresas tentam a mesma identidade | Segunda conexão espera lock; primeira confirma; segunda recebe 23505; apenas um proprietário persiste. |
| Duas chamadas usam a mesma autorização | Segunda espera lock; após primeiro commit, rejeita Stale transfer; somente uma transferência e dois eventos de auditoria (origem/destino). Credenciais da origem limpas; históricos e pastas conservam proprietário. |
| Primeira transferência faz rollback | Segunda espera; observador ainda vê snapshot original enquanto a primeira não confirma; rollback libera autorização para a segunda concluir. Apenas os eventos da transferência confirmada persistem. |
| Erro após liberar a identidade na origem | UUID inválido na escrita do destino causa 22P02; snapshot completo de conexões/arquivos/pastas/eventos é idêntico ao anterior. A mesma autorização ainda pode concluir depois, pois a tentativa falha não a consumiu. |

O teste de grant presume autorização já validada/decifrada pelo callback, como no contrato da RPC service_role. Não simula ataque com acesso à chave de criptografia ou à service_role. Validação HTTP/criptografia/sessão segue coberta pelos 15 testes anteriores, não repetidos.

Ao terminar, fixture e função foram removidas do banco descartável e o servidor foi parado. Não houve acesso ou mudança em produção, conexões Google existentes, variáveis ou migrations.

## Sequência segura de publicação — não executada

1. Autorizar separadamente e provisionar somente a função de `AGROVOO-OAUTH-BIND-PROPOSAL.sql`, com seus grants restritos. Não aplicar o índice nem executar transferências de contas nessa etapa. A instalação da função é aditiva; os dados existentes permanecem intactos.
2. Autorizar e publicar o código compatível da PR (incluindo 23505 e callback via RPC). Impedir novas autorizações durante a troca e drenar callbacks em andamento de versões antigas; confirmar que todos os endpoints/Previews que escrevem no mesmo banco usam código compatível ou deixaram de aceitar novas escritas. O advisory lock protege chamadas da RPC, não escritores legados que a ignorem. Não publicar o novo callback antes da função: sem RPC ele falha fechado.
3. Confirmar a revisão publicada, existência/permissões da RPC, reconexão própria e ausência de duplicidades. Só depois, com autorização específica, aplicar o índice pelo SQL proposto com lock_timeout=3s e statement_timeout=30s. Rechecar duplicidades dentro da transação; conflito/timeout exige rollback sem deduplicar ou mover dados. Confirmar índice válido e vínculos preservados antes de encerrar a janela de troca.

Rollback de publicação: preservar a função aditiva e as linhas/históricos; não remover índice ou restaurar callback legado automaticamente após ativar o novo fluxo. Qualquer reversão estrutural requer autorização específica e compatibilidade verificada. Não há autorização de publicação ou DDL produtivo nesta missão.

Este resultado complementa a limitação de concorrência documentada em AGROVOO-OAUTH-TRANSFER-20261201.md. Permanecem os limites funcionais já registrados: a origem transferida conserva catálogo, mas perde acesso remoto pelo aplicativo; não se transfere propriedade de arquivos Google. Os ensaios não constituem homologação OAuth real em produção.
