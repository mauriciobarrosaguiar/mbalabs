# Acompanhamento — homologação e evolução MBA GeoMap

Base: `812fcc1bf833dea0367ec5e1fe73b442e36d1a75`. Branch `feat/geomap-phase-1`. Nenhum reprocessamento fotogramétrico nesta rodada. Nenhum original, volume ou projeto apagado. Produção, AgroVoo e outros módulos preservados.

## Situação por fase

| Fase | Executado nesta rodada | Homologação / dependência |
|---|---|---|
| 1. Versão publicada | Versão acessada pelo navegador; identificação de login obrigatório. Corrigidas mensagens desatualizadas na Central de processamento e conferência de fotos. | Dashboard, persistência, planos, relatórios e responsividade autenticada dependem de entrada do usuário. Não declarados homologados. |
| 2. GeoStudio | Cálculo elipsoidal WGS84, pontos/UTM, azimute inicial, edição de vértices dos desenhos, seleção/exclusão, desfazer/refazer, nomes/cores, múltiplas camadas, salvamento/recuperação local de vetores e rasters. Exportação ajustada para tamanho CSS/DPR, camadas ocultas e legenda com cores/nomes. | Leitura de metadados do GeoTIFF e comparação numérica com QGIS aprovadas. WebGL, interação, KML/KMZ e PNG/PDF ainda exigem teste visual no navegador com acesso aos arquivos locais. |
| 3. Servidor local | Agente 0.2.0 instalado, identidade UUID persistente, CPU na coleta e endpoint autenticado com somente metadados operacionais. | HTTP real aprovado no notebook. Sem transporte externo, registro Supabase, pareamento, heartbeat ou indicador remoto online. |
| 4. Fluxo unificado | Central de processamento agora encaminha à central de servidores e explica separação de tarefas locais/planos. | Associação GeoMap/WebODM, idempotência entre os dois sistemas e sincronização ainda pendentes. |
| 5. Produtos | Reutilizados ortomosaico e relatório reais existentes; arquivos anteriores preservados. | Nenhum produto pesado novo executado. Catálogo/status integrado permanece pendente. |
| 6. Topografia | Coordenadas geográficas/UTM, distância, área, hectares, perímetro com furos e azimute inicial no GeoStudio. | Sem certificação, perfis, curvas, desníveis, volume ou memorial nesta entrega. |
| 7. 3D | Nenhuma mudança nesta rodada. | Pendente; depende de homologação dos produtos reais e capacidade gráfica. |
| 8. Agricultura RGB | Nenhuma mudança nesta rodada. | VARI, ExG, comparação temporal e inspeção permanecem pendentes. Nenhum NDVI apresentado. |
| 9. Relatórios | Legenda e avisos da exportação de mapa atualizados. | Modelo profissional editável e exportações visuais pendentes. |
| 10. Novo levantamento | Conferência passou a comparar SHA-256 completo em conjuntos de até 60 arquivos e até 25 MiB/arquivo. Fora do limite, suspeita por metadados claramente identificada. | EXIF/GPS continuam locais; ambiente de processamento anterior preservado. Não solicitado novo voo enquanto a homologação visual está pendente. |

## Comparação real com QGIS

Executada integralmente no notebook, usando o ortomosaico de 33.219.477 bytes, 4547 × 4632, EPSG:32722, já concluído. Criado um polígono de comparação de 256 pixels de lado no centro da extensão do raster. Coordenadas e arquivos de teste permanecem em `Configuracao/GeoStudio-QA`; não foram incluídos no GitHub.

Bibliotecas reais: OpenLayers 10.11.0, GeographicLib Geodesic 2.2.0 e QGIS 3.44.15-Solothurn. O mesmo módulo TypeScript de medidas do aplicativo foi executado no notebook por Node, sem processar novamente as fotos.

| Medida | GeoStudio anterior (esfera) | QGIS WGS84 | GeoStudio corrigido (elipsoide WGS84) |
|---|---:|---:|---:|
| Área m² | 164,2785656803 | 163,6123739093 | 163,6123742448 |
| Perímetro m | 51,2687516291 | 51,1644211086 | 51,1644211072 |
| Segmento m | 12,7754839218 | 12,7911052777 | 12,7911052777 |

Diferença anterior de área: +0,4071769%. Após correção: aproximadamente 3,35 × 10⁻⁷ m² de área, 1,46 × 10⁻⁹ m de perímetro e 4,41 × 10⁻¹¹ m de distância, neste caso de teste. São diferenças numéricas entre algoritmos sobre as mesmas coordenadas; **não representam precisão de campo**. Transformação ida/volta EPSG:4326/32722: erro máximo aproximado de 4,02 × 10⁻⁸ graus; também não é acurácia cartográfica.

O GeoTIFF foi lido pelo mesmo `ol/source/GeoTIFF` usado no aplicativo, com adaptação de FileReader para o teste Node. Não foi executada renderização WebGL nesse teste; não confundir leitura de metadados com validação visual. Relatórios locais: `comparison-summary.json`, `comparison.log`, `qgis-reference-private.json`, `comparacao.geojson`, `comparacao.kml`, `comparacao.kmz`.

## Persistência e limites do GeoStudio

- Botão Salvar projeto local grava vetores, Blobs dos rasters, cores, nomes, opacidade, visibilidade, centro e zoom em IndexedDB.
- Recuperar projeto local lê a última versão salva neste navegador e **mesma origem**. URLs diferentes de Vercel Preview têm armazenamento separado. Apagar dados do navegador ou usar navegação privada pode impedir recuperação. Não é backup permanente.
- Recuperar substitui a sessão atual; exportar desenhos antes de recuperar uma versão anterior. Não remove arquivos originais do computador.
- Camadas importadas são somente leitura nesta etapa. Seleção/edição/exclusão e desfazer/refazer aplicam-se aos desenhos.
- Até 32 camadas, 250 MiB por GeoTIFF, 500 MiB de rasters na sessão/projeto. Limites prévios de vetores/KMZ preservados.
- Histórico de desenhos limitado; desenhos grandes demais desabilitam o histórico anterior e exibem aviso.

## Identidade e metadados locais

`operational.py` cria identidade aleatória em `%LOCALAPPDATA%/MBA-GeoMap/device-id`, sem credencial permanente. Arquivo inválido falha em vez de atribuir nova identidade silenciosamente. `/geomap-local/operational` exige sessão WebODM e constrói uma lista explícita de campos: UUID, data real da coleta, versão do agente, CPU, memória disponível, disco livre, motor/versão, quantidade de tarefas e paralelismo.

Não inclui hostname, usuário, nomes/IDs de projetos, GPS, arquivos, produtos, senha ou token. Não existe indicador `online` nesse registro exportado. Não há envio para Supabase ou outro destino. A autenticação do agente com um serviço remoto e o acompanhamento pelo celular **não estão implementados**.

Teste real no notebook: agente 0.2.0, identidade estável em consultas sucessivas, CPU observada 0%, fila 0, HTTP 401 sem sessão e consultas autenticadas bem-sucedidas. Agente permaneceu escutando exclusivamente em 127.0.0.1:8765. Sessão curta de teste removida ao final. Sem alteração da senha ou da sessão pessoal.

## Verificação de software

- 31 testes GeoMap Node aprovados, incluindo novos testes de medidas elipsoidais, polígonos com furos/inversão de orientação, UTM, persistência de Blob em IndexedDB simulado e SHA-256 com limites.
- 10 testes Python do agente aprovados, incluindo identidade estável e exclusão de dados privados da lista operacional.
- TypeScript e build Next.js aprovados; os 136 testes prebuild existentes também aprovados.
- Testes de armazenamento usam fake-indexeddb; não substituem fechamento/reabertura e verificação de cota no navegador real.
- Não foi criado bypass de login nem transferido o ortomosaico para navegador em nuvem para contornar a restrição local.

## Próxima ação indispensável

Autenticar a homologação no navegador disponibilizado para testar os fluxos da aplicação. Para renderizar o GeoTIFF privado, é necessário acesso de interface ao navegador do próprio notebook, ou homologação assistida pelo usuário nesse navegador. Não enviar arquivos privados a um navegador remoto em nuvem.

Referência do método elipsoidal: https://geographiclib.sourceforge.io/html/js/tutorial-3-examples.html . Nenhuma contratação ou API paga.

## Publicação e conferência final

Código: `d087e6d18ec042cb6b8bd038b6157267ec192c8b`. Deployment `dpl_G8XtCTUMhUQph1QBzvgUdVCr1Dww` confirmado **READY**, target preview (null). URL imutável: https://mbalabs-7whq7ap6b-emsgenericosto-3419s-projects.vercel.app/apps/geomap . Endereço estável da branch: https://mbalabs-git-feat-geomap-phase-1-emsgenericosto-3419s-projects.vercel.app/apps/geomap . Recomenda-se manter o mesmo endereço da branch para o armazenamento local do navegador entre versões. Acesso pelo navegador chegou ao login da MBA Labs; não é prova de homologação autenticada.

A conferência dos originais existentes foi executada no notebook com os mesmos módulos TypeScript de EXIF e SHA-256 do aplicativo: **7 JPEGs**, **37.743.564 bytes**, **7 com GPS**, **7 hashes completos**, **0 duplicatas SHA-256** e **0 formatos não reconhecidos**. Nenhum upload ou processamento iniciado. O resultado agregado ficou em `Configuracao/GeoStudio-QA/photo-preflight-acceptance.json`; coordenadas, hashes individuais e nomes dos arquivos permaneceram locais.

## Rodada autenticada de interface

O usuário autenticou pelo formulário seguro do navegador; nenhuma senha foi disponibilizada ao agente. Confirmados pela interface: dashboard autenticado; criação de projeto explicitamente identificado como TESTE VISUAL; recuperação desse projeto após reload; seleção de dois JPEGs sintéticos com EXIF/GPS, detecção de duplicata por SHA-256; resolução 0 bloqueando Continuidade; dependência MDT ao selecionar curvas; gravação de plano no Supabase e sua recuperação na central; download do plano JSON. Nenhum processamento iniciado.

GeoStudio autenticado: ponto, polígono, edição de vértice alterando medidas, exclusão, desfazer/refazer, renomeação, opacidade, visibilidade e recuperação de desenhos após reload aprovados. PNG baixado e inspecionado (794 × 635, desenho/legenda/escala/norte presentes), PDF versão 1.7 baixado e GeoJSON com Point e Polygon confirmado. Foram usados desenhos/arquivos sintéticos, não produtos fictícios apresentados como levantamento.

O teste de GeoTIFF sintético revelou falha de WebGL no navegador, com TypeError lendo canvas nulo e renderização interrompida. Correção preparada: renderer Canvas 2D com RasterSource de OpenLayers, sem dependência de WebGL; preserva georreferenciamento e alfa/nodata; recorta a extensão do raster. A escala gráfica foi simplificada após observar textos sobrepostos. Adicionado Enquadrar camada para retornar à extensão de cada vetor/raster. O reteste visual da correção será registrado abaixo após publicação.
