# Milestone 5B · ponto de recuperação

Base Git limpa em `30d937d`. As alterações finais estão no diretório de trabalho, sem commit. A fonte atual é `frontend/src/app` e `backend`. Ignore a cópia intermediária `build/edit5b`. Ela ficou desatualizada durante a integração.

## Fases concluídas

- **Recuperação da 5**. Um teste anterior lia o estado Calculated antes de terminar o debounce. Esperar a requisição correspondente confirmou nove operações no Chrome. Não foi necessário reconstruir o projeto ou reinstalar pacotes.
- **A**. `frontend/src/app/project/` contém Workspace, histórico limitado, formato JSON v1, validação, biblioteca IndexedDB e rascunho. `features/floor-plan/viewport.ts` separa coordenadas físicas da câmera.
- **B**. `features/environment/`, `floor-plan/scene.ts`, `project/geometry.ts` e `project/image.ts` implementam editor de polígonos, paredes, caixas, colunas, materiais, imagens e calibração. As fontes permanecem nos controles reativos.
- **C**. `backend/include/soundfield/`, `backend/src/domain/`, `backend/src/http/`, CMake e testes. Campo livre compatível, modos direct e reflections, mascaramento, diretividade, perdas e consulta de trajetos em `/api/v1/paths`. Limite ponderado antes da alocação.
- **D**. `features/view3d/` implementa WebGL nativo sob demanda. A textura e a cena derivam do mesmo estado do Canvas. Exemplos no menu Projects. Nenhum pacote novo.
- **E**. README, especificação, log e [guia de leitura](MILESTONE_5B_WALKTHROUGH.md) atualizados. Links locais e `git diff --check` verificados.

## Resultados observados em 29/12/2026

- Debug em série, 6/6 executáveis CTest, inclusive HTTP. A rodada final após reutilizar o cálculo livre original incluiu asserções de perda na ida e volta e padrão angular refletido.
- 80/80 testes Angular em cinco arquivos. Build de produção com 339,94 kB iniciais e 7,59 kB no módulo 3D sob demanda.
- Chrome headless com uma aba por execução, frontend estático e API temporária em 8097. Criação, zoom, pan, ouvinte, traçado em L, rotação, parede, caixa, coluna, histórico, reflexões, IndexedDB, referência original, calibração PNG de 20 para 16 m, textura WebGL, órbita, retorno ao 2D e recuperação de HTTP 502 passaram. A consulta em L retornou um caminho direto e quatro reflexões. A largura do documento a 390 px permaneceu em 390 px.
- 6,6 GiB de RAM utilizável, 4 GiB de swap e 16 CPUs lógicas. O kernel registrou OOM de chrome às 09:01:37, antes da implementação. Sem novos registros de processos mortos por OOM na consulta final. Mínimo observado nas amostras de MemAvailable de `build/mem5b.log` de 1.366.288 KiB, sem garantia sobre picos entre leituras.
- Os processos temporários foram encerrados. Os serviços preexistentes nas portas 4200 e 8080 foram preservados.

## Limites e próxima ação

Não há fase de implementação pendente. As alturas 3D são esquemáticas e a acústica é horizontal e ilustrativa. A troca do arquivo de fundo reinicia o histórico. Chrome informou esperas por ReadPixels durante capturas. Sem validação em hardware móvel real, outros motores de navegador ou esgotamento real da cota de armazenamento. Não foram executados testes de estresse.

Reiniciar o backend antigo antes de usar as rotas novas, revisar o diff e os arquivos não rastreados. Para retomar os testes, usar os comandos limitados do README. Não iniciar um segundo servidor Angular.
