# Engenharia de desempenho no SoundField Lab

Uma requisição para o salão de 160 × 96 levou **44,16 ms** na mediana do primeiro teste HTTP local. Calcular o campo levou 1,89 ms e serializá-lo levou 1,10 ms. Por onde começar?

A resposta depende do que o teste mede. Usando TCP_NODELAY no cliente do próprio benchmark, a mediana inicial caiu para 2,86 ms com o mesmo servidor. Isso muda a interpretação do resultado. A diferença de cerca de 40 ms era sensível à configuração do transporte. Atribuí-la ao motor ou à produção no Render teria levado a uma conclusão incorreta.

## 1. Formular uma hipótese verificável

Um **benchmark** repete uma operação com entradas e critérios definidos. O **profiling** procura onde o programa consome recursos. Um perfil de CPU por amostragem pode apontar pilhas de chamadas dominantes. Um perfil de alocação pode localizar objetos grandes ou de vida longa. Aqui o perf não conseguiu contar ciclos e o Valgrind estava indisponível. A alternativa foi medir etapas e variar uma característica da cena de cada vez.

O [executável](../../backend/benchmarks/benchmark.cpp) usa steady_clock, um relógio monotônico. Há cinco aquecimentos e 41 amostras. Ordenados os tempos, a posição 21 é a mediana e a 39 é o p95 pelo método de posto mais próximo. Os lotes da sala mínima têm mil chamadas. Nesse caso o p95 descreve médias por lote, o que reduz o efeito do relógio e esconde picos individuais. O checksum consome o resultado. Validar a grade inteira é uma tarefa separada.

**Latência** é quanto uma chamada demora. **Vazão** é quantas terminam por unidade de tempo. Com concorrência, entram em cena filas, disputa por CPU e memória. Inverter a mediana de uma requisição isolada não prevê a vazão do serviço público.

| Etapa local | Mediana inicial | Mediana final |
|---|---:|---:|
| Campo livre, duas fontes | 1,890 ms | 0,460 ms |
| Campo livre, 32 fontes | 13,989 ms | 1,181 ms |
| Reflexões na sala côncava | 31,086 ms | 27,543 ms |
| Serialização do salão | 1,096 ms | 0,599 ms |
| HTTP com TCP_NODELAY no cliente | 2,855 ms | 1,679 ms |

A primeira comparação direcional passou de 2,474 para 3,638 ms. Para investigar, recompilamos a base e executamos os dois binários em sequência. A diferença caiu para 2,376 contra 2,400 ms. Não há base para afirmar ganho nesse modo ou atribuir toda a variação ao código. Os [quatro CSVs e o método](../engineering/PERFORMANCE.md) preservam ambas as observações.

## 2. Trocar operações por uma identidade matemática

No campo livre original, para cada par receptor–fonte, o motor calculava a distância, convertia a perda para dB e voltava para energia.

```cpp
const double level_db = source_level_at(receiver, source);
intensity_ratio_sum += std::pow(10.0, level_db / 10.0);
```

A referência de cada fonte permanece constante durante a grade. Pela propriedade dos logaritmos,

$$
10^{(L_1-20\log_{10}(r))/10}=10^{L_1/10}/r^2.
$$

Com o piso de um metro, elevar a distância efetiva ao quadrado equivale a limitar $dx^2+dy^2$ inferiormente a 1. O construtor de Propagation calcula a intensidade uma vez por fonte habilitada. O trecho crítico agora é

```cpp
double sum = 0;
for (const auto& s : free_sources_) {
    const double dx = receiver.x_m - s.position.x_m;
    const double dy = receiver.y_m - s.position.y_m;
    sum += s.intensity / std::max(1., dx * dx + dy * dy);
}
return 10 * std::log10(sum);
```

A lista vazia retorna ausência antes do logaritmo. Os limites de 1000 m por eixo, 120 dB e 32 fontes mantêm a distância ao quadrado até dois milhões e a soma até $32\times10^{12}$. O custo assintótico continua $O(CRS)$ para colunas, linhas e fontes. A mudança reduz o custo por par. Na cena de 32 fontes são 491.520 pares e apenas 32 exponenciações de referência.

No modo com obstáculos pode haver dezenas de perdas elevadas. Converter diretamente todas as contribuições muito fracas em energia pode resultar em zero por subfluxo. O acumulador geral preserva uma referência móvel no caminho de maior nível. Mantivemos esse caminho separado.

A ordem de arredondamento em ponto flutuante mudou. O [teste da grade](../../backend/tests/coverage_test.cpp) compara com o algoritmo pontual e com referências independentes. O [comparador](../../tools/compare-fields.py) examina valores, extremos e máscaras. Nos doze casos o maior desvio foi de cerca de $2{,}84\times10^{-14}$ dB. Uma célula nula no lugar de zero falharia mesmo com tolerância de $10^{-9}$ dB.

## 3. Pré-calcular sem invalidar a geometria

Antes, o laço de reflexão chamava

```cpp
const auto point=reflection_point(a,receiver,m.line);
```

Isso repetia a projeção da fonte sobre a reta. A fonte imagem depende da fonte e do espelho, e a interseção depende também do receptor. Hoje o construtor prepara as imagens e a avaliação usa

```cpp
const auto point = bounce(m.images[index], receiver, m.line, m.axis);
```

Para $M$ espelhos há $O(SM)$ projeções em vez de $O(CRSM)$. Ainda há até $O(CRSM)$ candidatos a interseção, além da visibilidade, da deduplicação e das perdas em cada trecho. Os 56 espelhos e 32 emissores permitem no máximo 1.792 pontos armazenados. Manter índices de fontes desabilitadas evita usar a imagem errada na rota de trajetos. Um teste consulta a segunda fonte com a primeira desabilitada.

Uma estrutura espacial exigiria construir e manter índices, testar casos limítrofes e explicar a invalidação. O limite de 24 objetos e a evidência atual favorecem a solução direta. SIMD, paralelismo interno e cálculo na GPU também aumentariam a complexidade de implantação e reprodução.

## 4. Entender o custo da memória

O objeto local de um std::vector costuma ficar na pilha quando declarado numa função. Seus elementos vivem em armazenamento dinâmico, normalmente no heap. Size representa quantos elementos existem, capacity representa quantos cabem sem realocação. Reserve evita realocações ao preencher um tamanho conhecido. Resize cria os elementos, útil quando a grade inteira precisa nascer com valores ausentes.

Percorrer a grade por linhas e as fontes em sequência favorece a localidade de cache. A leitura do próximo elemento tende a aproveitar a mesma linha de cache. Um cálculo limitado por CPU responde a menos operações caras. Um cálculo limitado por memória pode responder melhor à redução dos bytes transferidos. Sem contadores de hardware, esses mecanismos são hipóteses para interpretar as medições.

Uma cópia de vetor duplica os elementos. Uma movimentação pode transferir o armazenamento. O resultado possui a grade e pode ser movido para a variante de retorno. Uma referência constante evita copiar o pedido. Um std::span leva endereço e tamanho de uma sequência contígua sem assumir sua propriedade. Se o vetor realocar, os antigos spans, ponteiros e iteradores podem ficar inválidos. Por isso o pedido precisa permanecer vivo e imutável durante a avaliação.

RAII associa recursos à vida de objetos. O vetor libera armazenamento ao sair do escopo, inclusive durante uma exceção. O servidor do benchmark vive mais que a jthread, cujo encerramento aciona a parada do listener. Um pico de RSS alto por si só não prova vazamento. Alocadores podem reter páginas depois de liberar objetos. Aqui o pico medido pelo GNU time, com exportação das grades, caiu de 11.088 para 8.240 KiB. Esse total inclui cliente e servidor locais.

## 5. Serialização e fronteira HTTP

A implementação original materializava outra sequência antes de produzir texto.

```cpp
Json::array_t values;
values.reserve(result.values_db.size());
for (const auto& level : result.values_db) {
    values.push_back(nullable(level));
}
```

Agora os metadados continuam na biblioteca JSON. O campo numérico é anexado à saída reservada. O trecho de conversão para números usa

```cpp
const auto [end, error] = std::to_chars(digits.data(), digits.data() + digits.size(),
                                        *level, std::chars_format::general);
if (error != std::errc{}) throw std::system_error(std::make_error_code(error));
body.append(digits.data(), end);
```

A representação textual pode mudar de 90.0 para 90 e continuar representando o mesmo número. O servidor escreve null separadamente. Isso reduz alocações sem introduzir arredondamento para exibição. A análise do pedido pequeno ficou perto de 2,5 microssegundos. Trocar toda a biblioteca de JSON teria atacado uma parcela pequena do tempo observado.

## 6. Investigar o navegador

O Angular acompanha as leituras de Signals durante a avaliação de computed. Uma dependência ampla pode invalidar um valor caro. No editor antigo, esconder o mapa fazia o computed da imagem retornar null. Ao reexibir, o Canvas era criado novamente. Agora a visibilidade envolve um raster independente.

```ts
readonly image = computed(() => this.heatEnabled() ? this.raster() : null);
```

O raster depende da grade e dos limites da escala. Comparar os limites pelos valores evita trabalho ao restaurar um objeto equivalente. O custo é manter uma imagem de até 512 × 512 enquanto oculta. No roteiro de zoom, camadas e desfazer a posição do ouvinte, a contagem de chamadas a putImageData passou de três para uma, incluindo a carga inicial. Alterar a escala gera outro raster sem pedir uma nova simulação.

Uma edição sonora invalida a revisão. O RxJS usa switchMap e takeUntil para cancelar assinaturas anteriores e um temporizador de 350 ms agrupa edições. O servidor pode terminar um cálculo já iniciado. Mover o ouvinte interpola o campo existente. Com Paths ativo, uma consulta separada busca os trajetos após 220 ms.

Para diagnosticar no Chrome, grave um intervalo curto no painel Performance, mova apenas a câmera e confira a aba Network. Compare com uma rotação de caixa acústica. Procure trabalho de script, pintura e transferências de textura. Repita a troca 2D/3D com uma aba só e acompanhe a memória após períodos ociosos. O heap JavaScript não mede toda a memória da GPU. O renderizador libera textura, buffer, programa e shaders e solicita a perda do contexto ao encerrar. O editor fecha ImageBitmap mesmo quando uma decodificação termina tarde. O teste com WebGL por software valida o fluxo funcional, sem garantir desempenho em uma GPU real.

## 7. Reproduzir com segurança

O build Debug facilita investigação e símbolos. Release usa -O3 e -DNDEBUG no ambiente medido. O compilador pode inserir funções em linha, eliminar trabalho sem efeito observável e reorganizar operações permitidas. Consumir resultados e usar a mesma configuração nas duas medições é essencial. Não ativamos fast-math.

O AddressSanitizer procura acessos inválidos e uso após liberação. O UndefinedBehaviorSanitizer detecta classes de comportamento indefinido. A detecção de vazamentos procura alocações que ficaram inacessíveis sem liberação ao término. Os seis executáveis passaram no build combinado com detecção de vazamentos. Instrumentação altera tempo e memória. Use o [roteiro de testes](../engineering/TESTING.md) em diretório separado.

Na integração, o Docker limita o contêiner de teste a uma CPU e 512 MiB. A compilação Angular precede a nativa. O gateway aceita três cálculos simultâneos e preserva a rota de saúde. O teste local concluiu os pedidos aceitos durante o desligamento. O Docker ficou fora da verificação local por indisponibilidade do executável. Medir sobre loopback ajuda a separar custos. A experiência pública também depende da rede, inicialização e carga compartilhada.
