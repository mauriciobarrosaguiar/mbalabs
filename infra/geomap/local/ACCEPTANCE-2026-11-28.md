# Aceitação local — 28/11/2026

## Base e isolamento

Branch `feat/geomap-phase-1`, base `2680d04b59b66b49558295fb35455e5ed992d9c2`. A última homologação Vercel apontava para essa base. Nenhuma alteração de AgroVoo, tabelas Supabase, RLS, R2, produção ou outros módulos.

## Evidências observadas no notebook

- Desktop Commander online, versão 0.3.4; Windows 10 Pro 10.0.19045; Docker Engine 29.9.3; WSL 2.
- Disco livre inicial: 34.719.686.656 bytes. RAM física visível: 8.266.836 KiB; livre inicial: 1.081.232 KiB. A memória varia durante o processamento; nenhum aplicativo pessoal foi fechado.
- WebODM respondeu HTTP 200. API interna do NodeODX: 2.4.0, engine `odx` 3.8.6, maxParallelTasks=1 e taskQueueCount=0 na auditoria inicial.
- Containers existentes preservados: webapp, worker, node-odx-1, db e broker. WebODM publicado apenas em 127.0.0.1:8000; NodeODX sem publicação de porta no host.
- WSL: aproximadamente 3,77 GiB de RAM e 1 GiB de swap já ativos. Não foi necessário reiniciar nem alterar `.wslconfig`.
- Runtime do NodeODX ajustado para 2 CPUs, 3 GiB RAM e 4 GiB RAM+swap; confirmado por `docker inspect` (2000000000; 3221225472; 4294967296).
- Uma tentativa completa está cancelada no WebODM e falhou no motor: `FileNotFoundError` em `opensfm/features/*.features.npz`. Não foi forçada uma retomada a partir desses intermediários incompletos.

## Levantamento anterior recuperado

Tarefa `60cbf882-30d9-4d69-b264-49e8b97a4ef9`, concluída no WebODM, com ortomosaico, MDS, MDT, LAZ e PDF. Registro recuperado tem images_count=0 e processing_time=-1; não deve ser interpretado como registro completo da execução original. `stats.json` informa total_time=194.890717 s e average_gsd=4.781769 cm; isso é metadado do arquivo recuperado, não tempo cronometrado nesta sessão nem comprovação de precisão.

| Produto | Bytes | Dimensão | SRC | Pixel aproximado |
|---|---:|---|---|---|
| Ortomosaico | 22.217.394 | 5328 × 5608 × 4 bandas | EPSG:32722 | 0,05 m |
| MDS | 4.187.835 | 1775 × 1868 × 1 banda | EPSG:32722 | 0,15 m |
| MDT | 5.215.338 | 1776 × 1868 × 1 banda | EPSG:32722 | 0,15 m |
| Nuvem LAZ | 2.518.114 | cabeçalho/produto existente; análise detalhada pendente | — | — |
| Relatório PDF | 7.761.009 | arquivo disponível | — | — |

Rasterio abriu os três GeoTIFFs, leu amostras válidas e recuperou SRC, extensão e bandas. PyQGIS confirmou `isValid=True` para os três e salvou `Alameda-04-Validado.qgz`. QGIS estava aberto no notebook; a sessão pessoal não foi fechada.

Os arquivos foram copiados para `Documents/MBA-GeoMap-Local/Resultados/Alameda-04-Recuperado`. SHA-256 do ortomosaico local e baixado pelo conector: `dff675633fd91ba3853b1519447e00197d8f57f4362b0b9d49fa5d5b0c31cf77`.

Os originais ainda existentes no NodeODX foram preservados também em `Fotos-Originais/Alameda-04`: 7 JPEGs e 7 DNGs emparelhados. São 7 exposições JPEG, não 14 posições independentes.

## Integração real do conector

HTTP 200: página local, diagnóstico autenticado, lista de tarefas, logs e download do ortomosaico completo (22.217.394 bytes). HTTP 401 sem sessão; HTTP 403 com Origin externo ou Host adulterado. POST autenticado criou projeto de teste (201), removido vazio pelo próprio teste via WebODM. Sessão curta de teste removida ao final; senha e sessão pessoal preservadas.

Nova submissão real pelo conector: projeto WebODM 3, tarefa `ff2c2d08-910b-40de-8052-4588e1a8945e`, 7 JPEGs, multipart de 37.745.123 bytes, perfil fast-orthophoto + max-concurrency=1 + auto-boundary + orthophoto-resolution=5. Aceita (201), acompanhada em execução (20) e concluída (40, progresso 100%). Fotografias não saíram do notebook.

Tempo informado pelo WebODM: **317.638 ms (5 min 17,638 s)**. Janela observada pelo monitor, incluindo intervalos de consulta: **330,7 s**. Foram 20 amostras de recursos; maior RAM observada do NodeODX: **1.766,4 MiB (aprox. 1,73 GiB)**, amostragem aproximada a cada 15–20 segundos. Isso não é medição contínua do pico absoluto.

Novo ortomosaico: **33.219.477 bytes**, **4547 × 4632**, 4 bandas, **EPSG:32722**, pixel aproximado **0,05 m**. SHA-256: `e1f30c6e0691dab0f73a1a633c0c2b4026a320762eaf656c0d55c1d59e93f8b2`. Novo relatório PDF: **5.066.279 bytes**, assinatura/trailer PDF conferidos, SHA-256 `b5bbafc6e8d847c25918e239e040d74ef9b32d4b6790749a6acef1404f6c2d16`. Ambos baixados pelo conector. PyQGIS 3.44.15-Solothurn abriu o novo raster e salvou `Resultados/Homologacao-Conector/Homologacao-Conector.qgz`; resultados, JSON de validação e relatório permanecem no notebook.

Depois da conclusão, o agente foi reiniciado para ativar a versão final de proteção de origem, sem interromper o motor. A integração HTTP autenticada foi repetida com sucesso; a navegação da página hospedada para a página pública inicial respondeu 200. O segundo projeto vazio criado pelo teste (ID 4) foi removido pelo teste, preservando o projeto 3 e sua tarefa concluída.

## Verificação de software

- 26 testes Node do GeoMap aprovados, incluindo 5 novos testes de cálculos/projeção/GeoJSON e diagnóstico local.
- 8 testes Python de segurança e integração do proxy aprovados.
- TypeScript aprovado; build Next.js aprovado, incluindo os 136 testes prebuild existentes.
- GeoStudio: implementação experimental com importação local e exportações. A validação visual não foi concluída: navegador remoto recusou conexão ao servidor de QA local. Nenhuma rota de QA será publicada.

## Limites e próximos testes

Não afirmar precisão cartográfica ou qualidade do MDT sem pontos de checagem e avaliação da cobertura vegetal. A nuvem não foi homologada visualmente em 3D. O acoplamento com a Vercel é abrir o companion e conferir um plano/diagnóstico por arquivo; não há heartbeat, envio automático de fotos ou sincronização de tarefas Supabase. Não há bloqueio global de 8 GB no R2 nem política automática de exclusão local. Exportação PNG/PDF e leitura visual de GeoTIFF/KML/KMZ no GeoStudio exigem homologação no navegador do usuário.

## Publicação de homologação

Código: commit `f5e722319d6927c934c7946baabb5d768d246294`, deployment `dpl_7iMYVyEbRKi31tcAQTqgk3ZgW9zq`, estado **READY**, target preview (null). URL: https://mbalabs-n3f7w2idu-emsgenericosto-3419s-projects.vercel.app/apps/geomap/servidores . A verificação HTTP chegou ao login da MBA Labs (200); não é evidência de teste visual autenticado. Produção não foi promovida.
