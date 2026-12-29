# SoundField Lab · leitura guiada da implementação 5B

Este guia acompanha um experimento de engenharia de software. As leituras em dB são **estimativas educativas**. A planta importada fornece escala geométrica. Calibrar a planta com uma distância conhecida não calibra o nível sonoro.

## Ordem de leitura sugerida

1. Execute o [roteiro com pouca memória](../README.md#running-with-limited-ram). Abra **Projects → Reference room** e confira as seis células na tabela **Cell levels**.
2. Siga os dados nos [tipos de domínio](../backend/include/soundfield/types.hpp), em [coverage.cpp](../backend/src/domain/coverage.cpp) e nos [testes de ambiente](../backend/tests/environment_test.cpp).
3. Abra **L-shaped room**. Leia [geometry.cpp](../backend/src/domain/geometry.cpp) com a planta à vista. Depois examine [propagation.cpp](../backend/src/domain/propagation.cpp) com **Reflections** carregado.
4. Acompanhe uma alteração do formulário em [Workspace](../frontend/src/app/project/workspace.ts), [App](../frontend/src/app/app.ts), [SoundfieldApi](../frontend/src/app/core/api/soundfield-api.ts) e [routes.cpp](../backend/src/http/routes.cpp).
5. Leia as seções de histórico e armazenamento. Exporte um projeto e compare o arquivo com o corpo do POST na aba Network.
6. Termine com o Canvas, a textura WebGL e os testes. Tente prever quais operações alteram a revisão acústica antes de testar na interface.

## 1. Arquitetura geral

Há três categorias de informação com tempos de vida diferentes. O projeto contém o que vale a pena guardar. A sessão contém câmera, ferramenta ativa, seleção, rascunho de desenho e histórico. Uma resposta da API é derivada de uma revisão específica do projeto.

```text
LayoutEditor ───┐
Properties ─────┼── Workspace ─── revisão ─── App → SoundfieldApi → HTTP
Tools ──────────┘       │                     ↑                      │
                        │                     └── CoverageResult ← domínio C++
                   projeto atual                    │
                        ├──────── Canvas 2D ←────────┤
                        └──────── WebGL 3D ←─────────┘
```

Considere quatro ações. Arrastar um alto-falante muda as entradas acústicas. Mover o ouvinte muda uma consulta à grade disponível. Mudar a escala de cores muda a imagem. Girar a câmera muda a projeção. Apenas a primeira ação exige outra grade. A opção **Paths** permite uma consulta adicional de um único par fonte–ouvinte.

## 2. Evolução dos tipos em C++

Em `backend/include/soundfield/types.hpp`, `Point` usa metros, `Room` mantém a largura e a profundidade e `GridResolution` usa inteiros com sinal. A sala retangular ainda delimita o domínio amostrado. `Environment::polygon` recorta o piso dentro desse retângulo. O polígono vazio preserva a convenção retangular.

```cpp
enum class Mode { Free, Direct, Reflections };
enum class Kind { Wall, Box, Column };
```

`Surface::extent` contém dois pontos. Para uma parede, são as extremidades. Uma caixa usa cantos opostos. Uma coluna usa centro e ponto da circunferência. Esses três formatos cabem em um tipo pequeno. Uma evolução com curvas e malhas arbitrárias justificaria avaliar `std::variant` com um tipo por forma.

Os novos campos de `Source` têm valores padrão. A inicialização antiga com identificador, posição e nível continua válida. `enabled` determina se a fonte contribui. `beam` vale 360° por padrão. Isso mantém o comportamento dos clientes anteriores.

## 3. Domínio e transporte

Leia [json.cpp](../backend/src/http/json.cpp) e [validation.cpp](../backend/src/domain/validation.cpp) lado a lado. O primeiro verifica se a mensagem tem os tipos certos, se as contagens cabem em `int` e se os arrays respeitam limites antes de copiá-los. O segundo determina se a cena faz sentido para o cálculo. Um número JSON válido ainda pode representar uma parede de comprimento zero.

`calculate_coverage` devolve `std::variant<CoverageResult, ValidationError>`. A rota transforma uma falha esperada em HTTP 400. Em uma resposta de sucesso, cada `std::optional<double>` vazio vira `null`. Um ponto sem caminho válido é um resultado possível. Uma sala autointersectante é erro de entrada. Essa distinção permite exibir regiões vazias sem tratar o projeto inteiro como inválido.

## 4. Decisões de C++20

`enum class` separa os conjuntos de modos e formas. `std::numbers::pi` evita constantes específicas de compilador. `std::lerp` interpola uma coordenada entre dois extremos e também aceita extrapolação. O espelhamento usa essa segunda propriedade.

```cpp
const auto image=along({s,foot},2);
```

O parâmetro 0 representa a fonte, 1 representa sua projeção na reta e 2 representa a imagem especular. Uma projeção pode cair fora do segmento finito. A validação posterior verifica se a reflexão realmente toca a parede.

## 5. Propriedade e RAII

`CoverageRequest` possui vetores de fontes, vértices e objetos. `Propagation` toma uma referência constante ao pedido e possui a lista de refletores. Ao sair de `calculate_coverage`, os vetores temporários são destruídos automaticamente. O vetor do resultado continua existindo dentro do valor devolvido.

```cpp
explicit Propagation(const CoverageRequest& request);
Propagation(CoverageRequest&&) = delete;
```

O construtor apagado impede o uso acidental de um pedido temporário comum como dono dos dados emprestados. A regra continua sendo manter o pedido vivo durante todo o uso do calculador. No caminho HTTP, o pedido temporário passado a `calculate_coverage` dura até o final da expressão que conclui o cálculo.

## 6. Semântica de valor e referências

Passar `Point` por valor copia dois números. Uma cópia de `CoverageRequest` copiaria todos os vetores. Por isso a função principal recebe `const CoverageRequest&`. O apelido `geometry::Polygon` é `std::span<const Point>`. A mesma função consegue percorrer um `std::array` de quatro cantos e um `std::vector` de vértices sem converter nenhum deles.

Uma `span` não prolonga a vida do armazenamento original. Inserir elementos num vetor pode realocá-lo e invalidar a visão. A geometria permanece imutável durante a amostragem.

## 7. Alocação e limites

A resolução é validada antes da conversão para `std::size_t`. A grade tem no máximo 256 × 256 posições. `reserve` aloca capacidade antes de `push_back`. Na ausência de fontes, `resize` cria a quantidade certa de opcionais vazios.

O formato JSON usado pela API tem custo adicional. Durante a serialização podem coexistir a grade, a árvore JSON e o texto final. O frontend recebe o vetor inteiro, embora a tabela mostre apenas 6 × 4 células. A persistência exclui esse vetor. O custo real inclui também o navegador, o servidor de desenvolvimento, compiladores, extensões e memória gráfica.

## 8. Geometria computacional

As coordenadas seguem o Canvas. X cresce para a direita e Y para baixo. Assim, 90° aponta para baixo na planta. Em `geometry.cpp` as funções `subtract`, `dot` e `cross` formam a base das operações.

Para os pontos A, B e P, o determinante é

```text
orient(A,B,P) = (Bx−Ax)(Py−Ay) − (By−Ay)(Px−Ax)
```

O sinal informa o lado da reta. Um valor próximo de zero sugere colinearidade. Para decidir se P pertence ao segmento também precisamos limitar sua posição entre os extremos. `on` usa o produto escalar `(P−A)·(P−B) ≤ ε`.

A área vem da soma dos produtos vetoriais dos vértices sucessivos, em módulo e dividida por dois. O perímetro soma os comprimentos das arestas, inclusive a última que volta à primeira. O exemplo em L ocupa `20 × 12 − 8 × 6 = 192 m²` e tem perímetro de 64 m. A área é a da sala, antes de descontar objetos internos.

## 9. Ponto dentro de polígono

`contains` lança conceitualmente uma semirreta horizontal para a direita. Cada interseção troca um booleano. Um número ímpar de cruzamentos coloca o ponto dentro. A condição `(a.y > y) != (b.y > y)` evita contar o mesmo vértice duas vezes. Arestas horizontais não entram na divisão. A checagem da borda acontece antes e considera a parede parte da sala.

Um receptor fora do polígono ou dentro de um sólido não tem amostra. A etapa de estatística só examina opcionais presentes. Se todas as células forem excluídas, os dois extremos permanecem ausentes.

## 10. Segmentos e visibilidade

Duas arestas se cruzam propriamente quando cada uma separa os extremos da outra em lados opostos. Essa condição basta para aplicar perda a uma parede interna. Para validar um polígono, também é preciso rejeitar contatos entre arestas não adjacentes, sobreposição, retrocesso, arestas menores que 1 mm e área praticamente nula.

Dois pontos internos ainda podem ter a linha de visão interrompida pela reentrância de uma sala em L. `visible` rejeita cruzamentos próprios. Se o caminho passa exatamente por vértices, projeta esses contatos sobre o segmento, ordena os parâmetros e examina um ponto médio de cada intervalo. Assim um raio não pode sair pelo canto e retornar pelo exterior. A função pressupõe extremos já validados.

Para caixas, `intercepts` recorta o intervalo paramétrico do raio nos eixos X e Y. Um intervalo interior positivo representa uma travessia. Entrar e sair da mesma caixa custa uma única perda por trecho. Para colunas, a distância mínima ao segmento deve ser menor que o raio. Tangências, trechos colineares com paredes e contatos nas pontas são tratados como contatos sem perda. É uma convenção explícita do modelo.

## 11. Coordenadas, zoom e calibração

Em [viewport.ts](../frontend/src/app/features/floor-plan/viewport.ts), `fitRoom` fornece o retângulo-base em pixels CSS por meio de `geometry.ts`. `transform` aplica o zoom e a translação. `toRoom` inverte a transformação usando o retângulo já transformado. `getBoundingClientRect` fornece a origem local do ponteiro.

```text
pixel = origem + (metros / dimensão) × tamanho
metros = clamp((pixel − origem) / tamanho, 0, 1) × dimensão
offsetNovo = cursor + (offsetAntigo − cursor) × zoomNovo / zoomAntigo
```

A terceira equação mantém sob o cursor o ponto que já estava ali. No gesto de pinça, o centro dos dedos também se desloca. Aplicamos zoom nesse centro e depois a diferença entre os dois centros. O DPR entra apenas quando alocamos o bitmap e configuramos a transformação do contexto.

Em [image.ts](../frontend/src/app/project/image.ts), `calibrated` ancora o primeiro ponto A. Se a distância medida entre A e B é 5 m e a distância conhecida é 4 m, o fator é 0,8. Uma imagem de 20 m passa a medir 16 m. A origem também muda segundo `O' = A + 0,8(O−A)`. A rotação permanece. Essa calibração supõe escala uniforme e uma planta sem perspectiva.

## 12. Diretividade horizontal

A implementação está em `directional_loss`. A diferença angular δ é a diferença entre a direção do primeiro trecho do raio e o azimute do alto-falante, reduzida por `std::remainder(...,360.)`. Isso torna 0°, 360° e −720° equivalentes.

```text
q = 2δ / B
D(δ) = A × (1 − 2^(−q²)) dB
```

B representa a largura total entre os pontos de meia **perda máxima**. A é o limite de perda fora do eixo. Para B = 90° e A = 24 dB, o centro tem perda zero e as direções ±45° perdem 12 dB. Essa definição difere de catálogos que usam um limiar fixo de −6 dB. A curva é simétrica, suave em função do afastamento e limitada. Uma abertura de 360° seleciona explicitamente o padrão omnidirecional. Na posição da própria fonte, definimos a perda angular como zero.

## 13. Reflexões pelo método da fonte imagem

`reflection_point` projeta a fonte S na reta do refletor AB, obtém o pé F e cria a imagem I. Em seguida resolve a interseção entre a linha de I até o receptor R e o segmento AB.

```text
I = 2F − S
I + t(R − I) = A + u(B − A)
S ──→ P ──→ R          caminho real
I ──→ P ──→ R          construção geométrica
```

Exigimos t e u estritamente internos a (0,1), com margem numérica. Isso descarta extensões infinitas da parede, reflexões de canto e casos rasantes. Os dois trechos reais passam pelo teste de visibilidade. Um ponto de reflexão ocupado por um sólido é descartado. Pontos coincidentes, inclusive de paredes sobrepostas, são contados uma vez por fonte. O perímetro entra primeiro.

O comprimento refletido é `|S−P| + |P−R|`. A diretividade usa S→P. A perda do refletor aparece uma vez, e cada trecho paga separadamente pelas obstruções encontradas. Uma divisória atravessada na ida e na volta tem dois efeitos. A reflexão termina após um salto. **Paths** usa o mesmo avaliador e registra os pontos aceitos para o par escolhido.

## 14. Decibéis e energia

```text
Li = Lref − 20 log10(max(1, comprimento em metros)) − D − perdas
Ltotal = M + 10 log10(Σ 10^((Li−M)/10)), com M = max(Li)
```

`Energy::add` mantém o pico atual e uma soma relativa. Ao chegar um nível maior, a soma anterior é reescalada pelo fator correspondente. Evitamos que uma sequência de grandes perdas zere todas as contribuições por subfluxo numérico. O modo original retangular usa diretamente `level_at` para preservar a implementação anterior.

Um teste independente coloca fonte e receptor no centro de um quadrado de 4 m. A distância direta usa o piso de 1 m. Cada reflexão percorre 4 m. Com 10 dB de perda por parede, a energia relativa de cada reflexão vale `1/(4² × 10) = 1/160`. Para uma fonte de 90 dB esperamos `90 + 10 log10(1 + 4/160)`. Essa conta verifica a soma sem reutilizar a função sob teste.

## 15. Complexidade

Considere N células, S fontes, V vértices, O objetos e R refletores candidatos. A validação de simplicidade custa O(V²) e a duplicidade de IDs custa O(S²). No retângulo original o custo é O(NS). Um trecho comum em sala recortada custa O(V + O). Se o raio encontra muitos vértices, a checagem de intervalos pode chegar a O(V²). Para as reflexões há até R candidatos, dois trechos por candidato e busca linear entre pontos já usados. Um limite conservador para o laço principal é O(NS(1 + R)(1 + V² + O + R)), além da máscara por célula.

O orçamento operacional da [especificação](PROJECT_SPEC.md#10-milestone-5b-extension) usa uma estimativa mais simples e recusa pedidos acima de 12 milhões de unidades antes da alocação. Ele é uma política de admissão, sem garantia de tempo. A grade custa O(N) em memória. O vetor de espelhos é montado uma vez por requisição. Os intervalos e os pontos de reflexão temporários cabem em arrays de tamanho fixo.

## 16. Componentes standalone

A inicialização continua em `frontend/src/main.ts`. Cada componente declara as dependências de seu template. `LayoutEditor` mantém os campos de sala e fontes. [Properties](../frontend/src/app/features/environment/properties.ts) mostra parâmetros globais e os do item selecionado. [ProjectBar](../frontend/src/app/project/project-bar.ts) gerencia a biblioteca local. [FloorPlan](../frontend/src/app/features/floor-plan/floor-plan.ts) traduz eventos da superfície e agenda a renderização. `CoverageResults` conserva a tabela paginada.

O bloco `@defer` só solicita o código de `View3d` quando o usuário pede a visualização. O `@if` externo remove o componente ao voltar ao 2D. Essa diferença é importante. Esconder o elemento com CSS manteria os recursos de GPU e observadores alocados.

## 17. Injeção de dependência

`Workspace`, `Tools`, `ProjectStorage` e `SoundfieldApi` são serviços fornecidos na raiz. O código `readonly w = inject(Workspace)` acessa a mesma sessão nos painéis e no editor. `Tools` mantém a operação transitória e delega alterações duráveis ao estado compartilhado. Em um editor com várias abas independentes, faria sentido fornecer um `Workspace` por aba. Hoje existe uma sessão por aplicação.

## 18. Signals e propriedades derivadas

`Workspace.layout` lê a revisão e depois `form.getRawValue()`. O grupo de controles é mutável. A revisão avisa ao Angular que existe um novo valor a observar, mesmo quando a identidade do grupo permanece. `Tools.stats` deriva área e perímetro do contorno. `FloorPlan.level` depende da grade, do ouvinte, da sala e do estado de validade do resultado.

`computed` é adequado para derivar valores. `effect` entra quando o sistema precisa agir fora desse grafo, por exemplo para desenhar, decodificar uma imagem ou criar uma inscrição. O callback de limpeza de um efeito pode cancelar o quadro anterior antes de agendar outro.

## 19. Coordenação HTTP com RxJS

Siga `Workspace.changes` até `App`. A primeira alteração acústica invalida o resultado em andamento. Alterações sucessivas de um arraste atualizam o formulário e a representação visual. A conclusão do gesto agenda o resultado final. O cálculo automático observa a opção do projeto.

```ts
switchMap(() => timer(350).pipe(takeUntil(this.calculations)))
```

Cada edição substitui o temporizador. Uma submissão manual cancela a espera. A requisição usa outra camada de `switchMap` e `takeUntil(this.w.changes)`. A primeira troca a submissão anterior pela nova. A segunda invalida o pedido mesmo antes de haver uma nova submissão válida. `finalize` libera o indicador de processamento inclusive quando houve cancelamento. `catchError` fica dentro da operação para preservar a capacidade de tentar novamente.

A consulta de trajetos espera 220 ms, lê o índice selecionado e envia somente um pedido de inspeção. O efeito libera a inscrição quando o ouvinte, a seleção ou a revisão muda. Não há transmissão da imagem para o C++. Cancelar o cliente pode deixar um cálculo já iniciado no servidor. Por essa razão o custo também é limitado no domínio.

## 20. Estado autoritativo

Os controles reativos possuem as entradas editáveis da sala e das fontes. Os sinais de `Workspace` possuem ambiente, ouvinte, nome, fundo e preferências. `requestFrom` cria um valor de transporte somente quando a edição está válida. Uma caixa numérica vazia produz `null` durante a digitação. No DTO de resultado, `null` significa ausência de estimativa. Não convém confundir esses dois usos.

A seleção de fonte, vértice ou superfície é mutuamente exclusiva por meio de `select`. A câmera e os pontos ainda não confirmados vivem em `FloorPlan` e [Tools](../frontend/src/app/features/environment/tools.ts). Por exemplo, **Room** acumula pontos em `draft`. Fechar a sala valida o conjunto antes de substituir o contorno. Cancelar descarta o rascunho sem editar a geometria confirmada.

## 21. Desfazer e refazer

`History<T>` possui duas pilhas. Uma nova edição empilha o estado anterior e limpa a pilha de refazer. Ao ultrapassar 40 entradas, sai a mais antiga. `begin`, `changed` e `end` delimitam o gesto. Durante o arraste as mudanças marcam trabalho pendente. Ao soltar, `record` cria um único registro.

Em um exemplo de ramificação, mova A, gire A e desfaça a rotação. Se agora editar a sala, o ramo da rotação antiga desaparece. `travel` restaura os controles sem emissões intermediárias. Ele compara os dados acústicos para decidir se precisa emitir uma mudança. Desfazer uma alteração de cor não exige recalcular a grade.

As entradas compartilham os objetos que permaneceram imutáveis. O código cria novos objetos ao alterar superfícies. O texto da imagem é compartilhado por referência nas preferências de fundo e não é serializado em cada registro. Trocar ou remover a imagem reinicia o histórico para liberar o ativo anterior. Grades, bitmaps, buffers de GPU e elementos DOM ficam fora dos registros. Os atalhos ignoram campos editáveis para preservar o desfazer nativo do navegador.

## 22. Arquivos de projeto e validação em execução

Consulte [project.ts](../frontend/src/app/project/project.ts). `Project` inclui `version: 1`, nome, layout, ambiente, ouvinte, preferências e imagem opcional. `scene` constrói exemplos independentes. `parseProject` verifica versão, limites, unicidade de IDs, números finitos, tipos, geometria e metadados antes de instalar o projeto.

```ts
const p = scene(3);
const recovered = parseProject(JSON.stringify(p));
```

O teste de ida e volta verifica igualdade estrutural. Um teste diferente troca uma contagem inteira por 5,5 e exige rejeição. O compilador não pode conhecer o conteúdo de um arquivo externo. A validação em tempo de execução permanece necessária mesmo com `strict` ativado.

As verificações do cabeçalho PNG ou JPEG leem até 256 KiB antes de solicitar a decodificação. A importação limita bytes e dimensões, reduz a maior aresta a 1536 pixels e normaliza a imagem para JPEG com fundo branco. Essa escolha limita resolução e perde transparência. Uma imagem inválida na abertura gera aviso e pode ser removida. Ao substituir a imagem, o efeito chama `ImageBitmap.close()`. Se uma decodificação antiga terminar tarde, seu resultado também é fechado.

## 23. IndexedDB

[storage.ts](../frontend/src/app/project/storage.ts) abre a base local `soundfield-lab`, com a coleção `projects`. As chaves `project:` seguidas do nome separam os projetos do rascunho `@draft`. Um temporizador de 1,4 s reúne edições antes de gravar o rascunho válido. O botão de restauração deixa a decisão com o usuário.

O sucesso de uma operação individual ainda pode ser seguido pelo aborto da transação. A Promise de gravação é resolvida em `tx.oncomplete` e a conexão fecha no `finally`. A renomeação adiciona a nova chave e remove a antiga dentro da mesma transação de escrita. Uma colisão ao adicionar aborta a mudança. A biblioteca mostra falhas de armazenamento e oferece exportação local.

Dados locais pertencem à origem. Alterar porta ou trocar `127.0.0.1` por `localhost` pode fazer a biblioteca parecer vazia. Crie cópias JSON antes de limpar dados do navegador. Não há sincronização entre dispositivos ou resolução de conflitos entre abas. Consulte o [guia do IndexedDB na MDN](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB).

## 24. Canvas 2D

[scene.ts](../frontend/src/app/features/floor-plan/scene.ts) compõe sala, fundo, campo colorido, grade, superfícies, cones, trajetos, marcadores e pontos de desenho. O Canvas exibe conteúdo imediato. Para selecionar, o controlador converte o ponteiro em metros e testa a distância até os elementos. Um segmento usa a projeção limitada a [0,1]. A posição de um objeto arrastado é obtida do deslocamento em relação à origem do gesto. Isso evita acumular erros de pequenos deslocamentos.

A indexação linear é `linha × colunas + coluna`. Os níveis estão nos centros das células. [geometry.ts](../frontend/src/app/features/floor-plan/geometry.ts) converte uma posição normalizada em `u × colunas − 0,5` e `v × linhas − 0,5`, limita os índices e interpola primeiro em X, depois em Y. Uma amostra ausente com peso positivo torna a leitura indisponível. O mapa usa o mesmo procedimento. Interpolar dB é uma operação de visualização. Somar energia de fontes é uma operação diferente, executada no servidor.

[heatmap.ts](../frontend/src/app/features/floor-plan/heatmap.ts) gera uma imagem limitada a 512 por eixo. Uma mudança na câmera reaproveita essa imagem. `ResizeObserver` acompanha o tamanho CSS. `pixelRatio` limita o fator a 2 e considera um orçamento de 2,5 milhões de pixels e 4096 por eixo. Os manipuladores de ponteiro usam captura para receber o final do arraste mesmo fora do elemento.

## 25. WebGL

O renderizador em [renderer.ts](../frontend/src/app/features/view3d/renderer.ts) usa WebGL nativo e projeção ortográfica. O vertex shader centraliza o piso, normaliza pela dimensão maior, aplica rotação no plano, inclinação, zoom e deslocamento. O fragment shader escolhe a cor do objeto ou amostra a textura. O teste de profundidade decide qual face aparece.

[mesh.ts](../frontend/src/app/features/view3d/mesh.ts) gera as paredes como pares de triângulos. Uma coluna é aproximada por um polígono para desenho. No cálculo C++ a distância radial continua sendo a de um círculo. As alturas dos objetos são proporcionais ao tamanho da cena para facilitar a leitura. Não há terceira coordenada na propagação acústica.

## 26. Texturas, buffers e recursos gráficos

O piso tem dois triângulos com coordenadas de textura proporcionais às dimensões da sala. O Canvas auxiliar de 512 × 512 recorta o campo ao polígono. O shader descarta fragmentos transparentes fora do contorno. Uma textura RGBA8 desse tamanho ocupa 1 MiB de dados brutos, além das cópias e estruturas internas do navegador e do driver.

Cada vértice usa três floats de posição e três de cor, 24 bytes de passo. Uma mudança na densidade acústica não aumenta o número de triângulos. A câmera altera uniforms. `requestAnimationFrame` agenda um quadro conforme a necessidade. Não há laço de renderização permanente.

Ao voltar ao 2D, `DestroyRef` encerra o observador e `dispose` libera buffer, textura e programa. Os shaders são marcados para liberação após a associação. Se o contexto não puder ser criado ou for perdido, a aplicação sinaliza a falha e retorna ao Canvas. O teste simula uma falha ao ligar o programa e verifica as chamadas de limpeza. Veja também as [práticas de WebGL da MDN](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices).

## 27. Comunicação entre cliente e servidor

Na aba Network, observe `GET /api/v1/health`, `POST /api/v1/coverage` e, opcionalmente, `POST /api/v1/paths`. O proxy de desenvolvimento encaminha as URLs relativas. [contracts.ts](../frontend/src/app/core/api/contracts.ts) confere o modelo, a resolução, o tamanho do vetor, os valores finitos e os extremos. No modo avançado, células nulas são permitidas onde a geometria pode mascarar o resultado. O cliente também rejeita respostas de trajetos com coordenadas inválidas.

O serviço antigo pode responder à verificação de saúde sem conhecer os modos novos. Após recompilar, reinicie o executável. Se o cliente observar um modelo de resposta incompatível, mantém o último resultado utilizável e indica erro. Em uma interrupção de rede, as edições continuam locais.

## 28. Desempenho com pouca memória

- Mantenha um único servidor de desenvolvimento e uma aba do planejador. Compile e teste em série. `NG_BUILD_MAX_WORKERS=1` e `VITEST_MAX_WORKERS=1` reduzem concorrência. O limite de heap do Node não cobre o Chrome, buffers nativos nem todos os processos auxiliares.
- Para cenários complexos, comece em 80 × 48 e desative **Automatic calculation**. Dobrar ambos os eixos quadruplica o número de receptores. Aumentar o zoom não tem esse efeito.
- Use `free -h`, `swapon --show` e `/proc/pressure/memory` para observar o sistema. O log de OOM identifica uma intervenção do kernel. Isoladamente, ele não identifica a causa de todos os travamentos.
- A soma de memória residente de processos pode incluir páginas compartilhadas várias vezes. O menor valor de memória disponível observado por amostragem também não equivale a uma medição do pico de um aplicativo.

## 29. Estratégia de testes

| Arquivo | Pergunta |
|---|---|
| `backend/tests/environment_test.cpp` | A sala côncava exclui caminhos externos? O balanço de energia de um quadrado reproduz a derivação independente? |
| `backend/tests/http_test.cpp` | Os modelos antigo e novo sobrevivem ao transporte real? O índice de fonte inválido é recusado? |
| `frontend/src/app/project/project.spec.ts` | O zoom preserva a âncora? O histórico elimina o ramo antigo? A calibração preserva o primeiro ponto? Os recursos são descartados? |
| `frontend/src/app/app.spec.ts` | Um pedido antigo pode sobrescrever a nova cena? O modo manual e a consulta de trajetos respeitam os limites? |
| `frontend/src/app/features/floor-plan/geometry.spec.ts` | A orientação dos eixos, o índice linear e os vizinhos da interpolação estão corretos? |

O navegador real complementa os testes em jsdom. Na verificação integrada, uma cena em L com parede, caixa e coluna retornou um caminho direto e quatro reflexões para o par selecionado. A calibração de 5 m para 4 m produziu largura de 16 m. A captura de tela gerou avisos de leitura de pixels do driver. Esses dados descrevem uma execução observada, sem pretensão de benchmark.

## 30. Limitações, próximos estudos e perguntas de entrevista

A perda de inserção por material é ilustrativa. A geometria usa precisão finita, tolerância absoluta e polígonos simples sem furos. Paredes internas podem transmitir som com uma perda fixa. Uma reflexão usa um único refletor plano. O modelo desconsidera fase, difração, dependência de frequência, múltiplos saltos, ar, absorção distribuída e reverberação. A malha de cores pode suavizar uma transição brusca entre duas células válidas. A leitura do ouvinte depende da resolução. Evite interpretar essas estimativas como previsão profissional ou nível sonoro seguro.

Para estudar melhorias, compare a geometria com predicados robustos em casos quase colineares, meça a distribuição do tempo por consulta e avalie uma estrutura espacial somente com dados de perfil. Uma modelagem de altura exigiria trajetos físicos em três dimensões e novos casos de referência.

**Perguntas para praticar**

1. **Por que uma fonte e um receptor dentro da sala podem não ter visibilidade?** Mostre a reentrância da planta em L e explique o teste de intervalos.
2. **Qual é a diferença entre `std::optional` e `std::variant` aqui?** Uma amostra pode estar ausente em um cálculo válido. Uma requisição inválida produz outro tipo de resultado.
3. **Por que a soma de duas contribuições iguais aumenta o nível em cerca de 3,01 dB?** A energia dobra e `10 log10(2) ≈ 3,0103`.
4. **Como evitar uma corrida de respostas em HTTP?** Explique o cancelamento da inscrição, a revisão do formulário e o custo de um cálculo já iniciado no servidor.
5. **O que evita 65.536 objetos gráficos?** Uma textura compartilha a grade com dois triângulos de piso. A contagem de objetos depende da cena.
6. **Como demonstrar que o histórico está limitado?** Leia o teste que insere 50 estados, desfaz 40 e abre um novo ramo. Identifique o que está fora do snapshot.
7. **O que medir antes de paralelizar?** Latência de cálculo e de serialização, memória disponível, tempo de quadro e número de pedidos efetivamente enviados. A restrição da máquina faz parte da decisão.
