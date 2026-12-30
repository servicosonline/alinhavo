# Prova 3D do Alinhavo: não é o motor, é o regime

**Resumo executivo.** Nenhuma troca de motor resolve a Prova 3D *de uma vez por todas*: nem Blender, nem WebGPU, nem skill de agente, nem IA de tecido. O que separa o Alinhavo de CLO, Browzwear e Style3D é um regime de trabalho que esses fornecedores documentam e que cabe no navegador com a família de solver atual, desde que o Acabamento compre iterações e convergência, em três peças. Primeira, uma **prévia grossa ao vivo** mais um **passe de Acabamento** fino, adaptativo, gravado e depois tocado: a CLO edita a 20 mm em qualidade *Normal* e acaba a 5 mm em *Complete* [[hilow-resolution-garment-how-can-we-help-you]], e seu visualizador web só mostra geometria pré-simulada [[github-jindiliclosetviewerjs-closet-3d-viewer-github]]. Segunda, **tecido medido de forma barata e calibrado no próprio simulador**, sobretudo flexão e gramatura, porque o parâmetro certo é o que reproduz o tecido no solver que vai usá-lo [[learning-based-bending-stiffness-parameter-estimation-by-a-drape]]. Terceira, **render calibrado por tecido**, com o modelo de brilho de fibra que o three.js já implementa [[meshphysicalmaterial-threejs-docs]]. *Resolver de uma vez* passa a significar um critério de pronto mensurável, com teste cego de estilistas em vídeo, e rótulo de indicativo no que nem os líderes acertam (pressão, tecidos rígidos ou extremos). O roteiro tem cinco ondas: medir o solver; consertar o render; criar o Acabamento a 10 mm adaptativo; calibrar os tecidos contra ele; trazer movimento de captura real gravado pelo Acabamento. Um solver que converge melhor faz parte do plano desde a Onda 0, atrás de uma interface; WebGPU e VBD (*Vertex Block Descent*) entram condicionados a medida.

## 1. Diagnóstico: por que a Prova 3D atual ainda não serve à estilista

### 1.1 O que a estilista decide com a Prova

A Prova substitui decisões que hoje custam peças-piloto: segundo um analista de produto 3D da Audaces, uma roupa complexa pode passar por "três a quatro peças-piloto", e trocar o tecido porque o fornecedor esgotou o estoque "muitas vezes implica na criação de uma nova peça-piloto" [[tom-igor-costa-albano]]. São quatro decisões:

- **Comprimento e proporção**: molde e costura, que o Alinhavo já resolve;
- **Silhueta e caimento**: resolução da malha e flexão do tecido;
- **Movimento**: estabilidade do simulador;
- **Aparência para a cliente aprovar**: render.

### 1.2 O screenshot, sintoma a sintoma

Os sintomas da calça reta de sarja que motivou o pedido se separam em duas colunas, malha e render, e essa separação organiza o roteiro.

| Sintoma | Causa no código | Camada que conserta | Decisão afetada |
|---|---|---|---|
| Barra em bloco, perna em tubo | Malha de 30 mm: nenhuma dobra com comprimento de onda abaixo de ~6–12 cm existe | Acabamento | Silhueta, caimento |
| Sem rugas no joelho, cós e barra | Mesma malha, 2 iterações, sem camada de rugas | Acabamento + rugas por compressão | Caimento, aparência |
| Corpo flutuando | `normalBias` de 0,012 m; sem sombra de contato | Render (dias) | Aparência, confiança |
| Listras repetidas | Mesclado: 64 faixas em 80 mm, 24% de variação de cor (sarja, 20%) | Render (dias) | Aparência |
| Brilho leitoso, dobras pintadas | `sheenColor` branco em todos os tecidos; roupa não recebe sombra; sem oclusão | Render (dias) | Aparência |
| Sarja genérica | Sem scan; trama só no relevo, sub-pixel de longe | Textura | Aparência |

A coluna da malha é aritmética: uma dobra precisa de dois a quatro vértices por comprimento de onda, e a 30 mm nada abaixo de 6 a 12 cm aparece. A pesquisa da Style3D formaliza: a malha deve ser "smaller than or comparable to the smallest wavelength" das rugas, e malhas grossas mostram "low-quality wrinkles with noticeable locking artifacts" [[physics-inspired-estimation-of-optimal-cloth-mesh-resolution]]; o travamento (*locking*) é a perna em tubo. A coluna do render coincide com uma receita de material de tecido para three.js: "near-white `sheenColor` blows out to a milky rim" e, sem sombra recebida e oclusão, "valleys light up like the crests and the folds look painted" [[3d-cloth-material-skills-mengto-skills-registry-tessl]].

Corrigir só o render melhora o que se vê de longe e não muda nenhuma decisão de silhueta ou caimento. Uma calça bonita que erra o caimento da sarja é pior que a feia de hoje, porque convida a confiar no que não deveria, num mercado em que já existe "um sentimento de desconfiança por parte dos profissionais e tomadores de decisão dentro das empresas no que diz respeito ao 3D" [[tom-igor-costa-albano]].

### 1.3 A calça de sarja reta é o pior caso, até para o CLO

Num teste de tração no CLO comparado com escaneamento 3D, a maior distância entre malha simulada e escaneada ocorreu **com o tecido em repouso** (0,70 cm a 0% de estiramento, contra 0,17–0,24 cm esticado), e a fase dinâmica dos dois primeiros segundos foi a menos acertada [[a-comparative-study-of-3d-simulation-and-scanning-technologies]]. Em 30 sedas de Hanbok, a diferença entre drapeado real e virtual no CLO **cresceu com a rigidez de flexão**: o grupo mais fluido teve 94,5% de semelhança, sem diferença estatística, e os mais rígidos divergiram significativamente [[investigating-parameters-affecting-the-real-and-virtual-drapability-of-silk-fabr]]. Uma calça reta de sarja pendurada no corpo junta as duas condições; é inferência, não medida. Como sarja e jeans são centrais na confecção brasileira, o critério de pronto precisa de um caso fluido (saia de viscose) e um rígido (calça de sarja), com metas diferentes.

### 1.4 Nem o CLO diferencia tecidos sem o passe de acabamento

Num fio de suporte da CLO, uma modelista com 36 anos de profissão reclama que não vê "great difference applying different fabrics". O suporte responde que os tecidos "can seem almost the same" sem a qualidade *Complete Nonlinear*, que entra "when the garment is fully finished" [[how-accurate-are-virtual-fabrics-how-can-we-help-you]]; o manual do Hi-Res diz que o *Complete* "shows more realistically accurate length and wrinkles", mas é mais lento [[hi-res-garment-how-can-we-help-you]]. Isso decide a ordem (§4.7).

### 1.5 O que já está certo

A Prova já roda XPBD (*Extended Position-Based Dynamics*: partículas cujas posições são corrigidas por restrições com complacência) em Web Worker, com 20 subpassos × 2 iterações, flexão de Bergou independente da malha, atrito de Coulomb, colisão de camadas e `MeshPhysicalMaterial` com sheen [[threejssrcmaterialsmeshphysicalmaterialjs-at-dev-mrdoobthreejs-github]], só mal calibrado. Tem a infraestrutura de **gravar e tocar** (`packFrames`, vídeo 360°, `/aprovar`) e o tecido em grandezas físicas, com script de calibração. Faltam uma passada fina com mais iterações (§3.2), tecidos medidos e um render que respeite o tecido.

## 2. Como as melhores plataformas fazem o 3D (Audaces, CLO, Browzwear, Style3D e outras)

Todo CAD 3D de vestuário costura o molde 2D em volta de um avatar, transforma o tecido numa malha de partículas com propriedades físicas, calcula o assentamento com um solver e desenha o resultado. Os fornecedores diferem em como medem o tecido, em quanta resolução usam e em onde o cálculo roda. O padrão é revelar o fluxo de trabalho e esconder o solver; marketing vale como alegação de fornecedor.

### 2.1 CLO 3D / Marvelous Designer

A CLO tem a documentação mais transparente. Sobre o tamanho da malha (*Particle Distance*), o manual manda "set the value at 20mm when making a Garment and dressing it on an Avatar for faster working process, and set it under 5mm to enhance the Garment quality once it is completed" [[particle-distance-setting-how-can-we-help-you]]. Dois presets empacotam a troca: *Low-Res* (20 mm, colisão de 2,5 mm, afastamento de 3 mm, *Normal*) e *Hi-Res* (5 mm, 1 mm, 0 mm, *Complete*) [[hilow-resolution-garment-how-can-we-help-you]]: a passada de Acabamento com nome e botão. O tecido vem do *Fabric Kit*, com flexão na trama, no urdume e, desde a versão 5.1, no viés [[adjust-bending-weftwarp-how-can-we-help-you]]; a empresa afirma "90% of accuracy", sem método publicado [[how-accurate-are-virtual-fabrics-how-can-we-help-you]]. Na web, o CLO-SET carrega um ZRest, "a file format containing 3D geometry and material information only", gerado no servidor [[github-jindiliclosetviewerjs-closet-3d-viewer-github]]: a qualidade sai de um passe caro fora da tela, e a web toca o resultado.

### 2.2 Browzwear VStitcher / Lotta

A Browzwear simula sobre uma grade por peça de 1 cm por padrão, entre 0,2 e 2 cm [[understanding-the-grid-browzwear-help-center]]. Desde a versão 2025.1, o *Grid Subdivision* refina só junto a uma borda ou linha, até ×5 e com piso de 0,1 cm; o exemplo do manual é a calça ("Set Depth to 20 cm (to cover a bit beyond the waistband)"), porque refinar só onde precisa "speeds up the simulation" [[refining-grid-details-with-grid-subdivision-browzwear-help-center]]. É o precedente comercial da malha adaptativa. O tecido vem do *Fabric Analyzer* (FAB), que mede espessura, esticamento e flexão [[fab-20-manual-browzwear-help-center]], no formato aberto U3M criado com a Vizoo [[u3m-browzwear-help-center]].

### 2.3 Style3D (Linctex)

A Style3D é a mais transparente em ciência, porque o cientista-chefe, Huamin Wang, ex-professor da Ohio State, publica [[huamin-wang]]. Os artigos cobrem:

- **malha adaptativa** pelo comprimento de onda das rugas, com ganho de "2−10x" no cálculo e "2−4x" na colisão contra malha uniforme de 2,5 mm [[physics-inspired-estimation-of-optimal-cloth-mesh-resolution]];
- um **solver de GPU** por dinâmica projetiva (PD, método implícito que alterna projeções locais e uma solução global) com barreiras, que roda 340 mil vértices a 4,8 FPS com Δt = 1/200 s, sem penetração, 12 vezes mais rápido que o PD-IPC numa RTX 3090 [[efficient-gpu-cloth-simulation-with-non-distance-barriers-and]];
- **rugas submilimétricas** sobre malha grossa de 28 mil vértices, "under one second per frame" [[gpu-based-simulation-of-cloth-wrinkles-at-submillimeter-levels]];
- **flexão estimada** pela imagem do drapeado, com rede treinada em 618 tecidos medidos [[learning-based-bending-stiffness-parameter-estimation-by-a-drape]].

### 2.4 Audaces: ausência auditada

As páginas oficiais falam de um motor que "calcula fisicamente como o tecido interage com o corpo, levando em conta o peso, a densidade e a elasticidade" e da integração com o Audaces Moldes [[audaces-3d-simulação-virtual-realista-de-roupas]] [[audaces-3d-realistic-virtual-garment-simulation]], sem dizer solver, resolução ou método de medida. A fonte mais concreta é a dissertação de Albano: o Audaces 3D foi desenvolvido internamente; a versão 2.6 tem "cerca de vinte e cinco pré-definições de propriedades físicas"; "a comunicação entre o Audaces 3D e o Audaces Moldes ainda precisa de melhorias"; um cliente destacou o uso "em computadores menos potentes" e outro questionou "a confiabilidade das propriedades físicas dos tecidos cadastrados" [[tom-igor-costa-albano]]. Infere-se que a Audaces compete por integração com o 2D e por rodar em máquina modesta, não por solver superior: o mesmo terreno do Alinhavo. Seu lançamento de 2026, o LooksMaker, é IA generativa que promete "90% em otimização de tempo no processo de criação" [[multinacional-de-sc-lança-ia-que-faz-roupas-em-minutos-e-promete-reduzir-em-90-o]]: tempo de criação, não precisão de caimento.

### 2.5 Optitex, Tukatech, Lectra e Gerber

A Optitex afirma, segundo a mesma dissertação, "uma simulação 95% precisa", com avatares do DAZ 3D [[tom-igor-costa-albano]]: alegação sem método. A única fonte sobre o Modaris 3D Fit da Lectra só se propõe a analisar como a flexão medida afeta sua simulação [[the-investigation-of-bending-rigidity-of-textile-materials]]. Sobre Tukatech e Gerber AccuMark 3D, nenhuma fonte técnica foi lida.

### 2.6 Tabela comparativa

| Plataforma | Rascunho → acabamento | Simulação (público) | Tecido | Render | Movimento | Evidência |
|---|---|---|---|---|---|---|
| CLO 3D | 20 mm *Normal* → 5 mm *Complete* | Não publicada | Fabric Kit, 3 direções; 90% (alegação) | Embutido; exporta ao Blender | Grava quadro a quadro, roupa presa | Manuais: alta |
| Browzwear | 1 cm + subdivisão local até ×5 | Não publicada | FAB; `physics.json` | U3M/PBR; Blender | Poses, gravação | Manuais: alta |
| Style3D | Adaptativa, ref. 2,5 mm | PD com barreiras em GPU | ASTM D1388; estimativa por drapeado | Próprio | Gravada; soft body pintado | Artigos: alta |
| Audaces 3D | Densidade ajustável, sem números | Não publicada | ~25 pré-definições | Boa qualidade (relato) | Não documentado | Baixa |
| Optitex, Lectra, Tukatech, Gerber | Não documentado | Não publicada | Optitex: 95% (alegação); Lectra aceita flexão medida | Integrado (Optitex); demais não lidos | Avatares DAZ 3D (Optitex) | Baixa ou ausência |
| Alinhavo hoje | 30 mm sempre | XPBD em CPU, 20 × 2 | 12 presets estimados | Sheen branco, sem AO | 7 clipes de quadro-chave | Código: alta |

### 2.7 O que a tabela ensina

O motor do líder não decide sozinho: nas 30 sedas, o drapeado virtual do CLO 7.1 só foi útil "when the bending stiffness of the actual fabric was less than 0.089 gf·cm2/cm and the elasticity was more than 1.03%" [[investigating-parameters-affecting-the-real-and-virtual-drapability-of-silk-fabr]].

## 3. A tecnologia por trás: simulação, malha, colisão e corpo

Um simulador de tecido tem quatro peças. A malha divide cada parte do molde em triângulos; quanto menor o lado, mais detalhe e mais custo. O solver calcula, a cada passo, para onde cada vértice vai sob gravidade, esticamento, flexão e costura. A colisão impede que o tecido atravesse o corpo e as outras camadas, e costuma ser a parte mais cara. O corpo é a superfície contra a qual tudo colide.

### 3.1 Resolução primeiro

Os líderes acabam em malha fina (§2); o Alinhavo trabalha a 30 mm e não acaba. Por estimativa própria, uma calça tem cerca de 1,2 m² de tecido, e uma malha triangular de lado *d* tem aproximadamente 1,2/(0,87·*d*²) vértices: cerca de 1,5 mil a 30 mm, 3,4 mil a 20 mm, 14 mil a 10 mm e 55 mil a 5 mm. A Prova roda o número de vértices de um retalho. A malha ótima é a "critical resolution where further increases yield minimal accuracy gains", e, segundo os mesmos autores, um vestido franzido exige resolução abaixo de 1 mm, que custa vários segundos por quadro mesmo com GPU [[physics-inspired-estimation-of-optimal-cloth-mesh-resolution]]. As rugas de poucos centímetros da barra e do joelho de uma sarja não cabem em 30 mm com nenhum solver.

### 3.2 O solver: não é o primeiro gargalo, mas passa a pesar

O VBD melhora convergência e estabilidade, não graus de liberdade: "maintains its stability even with a single iteration per time step and large time steps" [[vertex-block-descent-2]], mas sobre 1,5 mil vértices não dobra uma barra que a malha não representa. Quando a resolução sobe, o solver passa a pesar: uma comparação em Unity achou diferença "negligible" com poucos nós, mas "the VBD algorithm consistently outperforms the PBD algorithm as the node count increases", e com passo de 0,02 s o PBD "exhibited sagging" [[performance-comparison-of-vertex-block-descent-and-position-based-dynamics-algor]]; foi contra PBD simples, não contra XPBD com subpassos pequenos.

O amolecimento do XPBD em malha fina já foi medido no próprio Alinhavo (`docs/10-calibracao-tecidos.md`, 16/11/2026). A 20 mm com 2 iterações, a calça do conjunto de salto desaba na fase de costura e termina a 216 mm do chão, contra 994 mm a 30 mm; com 3 iterações segura (~140–200 ms por quadro), com 4 também (~390 ms), contra 48 ms a 30 mm × 2. No disco, o caimento converge perto de 20 mm (malha de 0,20 para 0,45, viscose de 0,13 para 0,34). Mais arestas em série convergem menos com poucas iterações, e o SOCP-PBD descreve o mesmo mecanismo: solvers locais "inherently suffer from visually undesirable slack and stretching artifacts under anchored boundary conditions" [[socppbd-suppressing-slack-in-position-based-cloth-simulation-via-second-order-co]], e roupa presa no cós e nos ombros é contorno ancorado.

Logo, o solver não é secundário quando a malha afina: o regime dos líderes é resolução **mais** iterações e convergência, o que o *Complete* da CLO compra com tempo. O Acabamento nasce com o solver atrás de uma interface (`createSimulation` vira uma implementação de um contrato `Solver`), e a Onda 0 compara saídas baratas (Gauss-Seidel por cor, passo de Chebyshev, ordem das restrições) antes de um protótipo VBD.

### 3.3 Malha adaptativa: detalhe onde a estilista olha

A Style3D usa resoluções finas onde há compressão, franzido ou costura e grossas no resto [[physics-inspired-estimation-of-optimal-cloth-mesh-resolution]]; a CLO mantém partes pequenas abaixo de 5 mm "for more stable simulation" [[hilow-resolution-garment-how-can-we-help-you]]. Na calça, isso é fino na barra, no joelho, no cós e no gancho, e grosso na coxa e na canela. Um Acabamento a 10 mm uniforme custaria cerca de nove vezes os vértices de hoje; o adaptativo (10 mm nas zonas de dobra, 20 mm no resto) fica bem abaixo e refina justamente o que a estilista olha.

### 3.4 Rugas por compressão sobre a malha grossa

Gillette e colegas fazem "real-time dynamic wrinkling of coarse animated cloth" pelo tensor de estiramento [[real-time-dynamic-wrinkling-of-coarse-animated-cloth]]; Müller e Chentanez prendem uma malha de rugas à malha grossa e a resolvem quase-estaticamente, porque "wrinkles do not oscillate in typical scenarios" [[eurographics-acm-siggraph-symposium-on-computer-animation-2010]]; o *wrinkle map* de Oat é um mapa de normais somado por pesos animados [[advanced-real-time-rendering-in-3d-graphics-and-games-course-siggraph-2007]]. Como o Alinhavo já calcula `vertexStretch`, um mapa de rugas dirigido pela compressão dá vinco no joelho e na cintura **na prévia ao vivo**, sem treino. Não corrige a silhueta, porque não acrescenta vértices, e herda a regularidade de que até a Style3D se queixa: rugas sintetizadas "look more regular and structured" que as reais [[gpu-based-simulation-of-cloth-wrinkles-at-submillimeter-levels]]. É complemento do Acabamento, nunca substituto.

### 3.5 Colisão e camadas: onde o tempo real morre

O único benchmark publicado de tecido colidindo com superfície complexa no navegador mostra o custo. Contra o Armadillo de 50 mil triângulos, os autores chegaram a 30 fps com um pano de 10 mil nós, e a 65,5 mil nós caíram para 3,05 fps; contra o Dragon, de 100 mil triângulos, o pano mais fino possível tinha 16,3 mil nós, a 7,47 fps, numa RTX 4070 Ti e com massa-mola sem costura, camadas, atrito ou autocolisão [[real-time-cloth-simulation-using-webgpu-evaluating-limits-of-high-resolution-c-3]]. O método de rugas submilimétricas só tem colisão aceitável "in single-layered and simple double-layered cases" [[gpu-based-simulation-of-cloth-wrinkles-at-submillimeter-levels]]. Com o teto em ~10 mil nós a 30 fps em placa de topo e ~14 mil vértices para uma calça a 10 mm (conta própria), o acabamento ao vivo não cabe no notebook típico de uma confecção, com GPU integrada, costura e duas camadas; tem de ser gravado, como a CLO concluiu no desktop.

Falta ainda a autocolisão: a Prova não tem colisão de uma roupa com ela mesma, o que a 30 mm não aparece, mas a 10 mm as dobras da barra e do joelho se tocam; e, quando o solver fica barato, "Self-collision detection has become the dominant computational bottleneck in GPU-accelerated cloth simulation" [[efficient-self-collision-culling-for-real-time-cloth-simulation-using-discrete-c]].

### 3.6 Corpo e costura: a ponte que o Alinhavo já construiu

Transformar molde em roupa ainda é problema aberto: o GarmentCode (2023) propõe a primeira linguagem para moldes paramétricos porque "little-to-no computational tools provide support for bridging the gap between high-level construction goals and low-level editing of pattern geometry" [[230603642-garmentcode-programming-parametric-sewing-patterns]]. O Alinhavo já tem essa ponte (molde versionado, gradação, costuras por segmento, dobra, cortar par, posicionamento no corpo), e qualquer troca de motor teria de reconstruí-la. Os líderes vendem controle manual: a forma-alvo pintada no soft body da Style3D "requires manual configuration for each garment type" [[style3d-atelier-top-5-features-for-real-time-physics-style3d-blog]]; no corpo, o MakeHuman (CC0) do Alinhavo, com 15 medidas, gestante, salto e poses, já cobre o que a estilista decide. Os modelos neurais de roupa mais citados dependem do SMPL, e o HOOD manda baixar "the SMPL models" [[github-dolorousrturhood-code-for-cvpr2023-paper-hood-hierarchical-graphs-for-gen]]; com o SMPL vetado, a física a partir do molde continua sendo o caminho.

## 4. Caimento real: como o tecido é medido e vira parâmetro físico

Caimento é o modo como o tecido se acomoda ao corpo sob o próprio peso. No simulador, poucos números o governam: gramatura, flexão (resistência a dobrar), esticamento e cisalhamento por direção, espessura e atrito. O ensaio clássico de flexão é a régua de Peirce (ASTM D1388, cantiléver): uma tira avança sobre a borda de uma mesa até tocar um plano inclinado, e o balanço dá o comprimento de flexão. O coeficiente de drapeado mede a sombra de um disco de tecido pendurado.

### 4.1 O que os líderes medem

O *Fabric Kit* da CLO usa três tiras de 220 × 30 mm (trama, urdume, viés), calibre de espessura, flexão nas três direções e esticamento com "a minimum of 3 sets and a maximum of 5 sets" de pares comprimento-força por tira [[fabric-kit-manual-how-can-we-help-you]]. O `physics.json` v3.0 da Browzwear exige só `mass`, define `bend`, `stretch` e `hysteresis` como pares largura/comprimento, tem o erro de digitação `"firction"` no próprio schema e não declara unidades [[physics_v3_0json-browzwear-help-center]]. A Style3D propõe ASTM D1388, gramatura, espessura e drapeado; o comprimento de flexão "can be converted into flexural rigidity, typically expressed as a function of bending length and fabric weight" [[standardizing-fabric-testing-for-accurate-3d-simulation-in-apparel-style3d-blog]]. A CLO aceita constantes de 0 a 1.000.000.000 sem unidade física [[physical-property-detail-setting-how-can-we-help-you]].

O Alinhavo já fala a língua do ensaio: `bendingLength` em mm e rigidez = gramatura × g × c³, a fórmula que o estudo lituano escreve como B = W·C³·9,807·10⁻⁶ [[the-investigation-of-bending-rigidity-of-textile-materials]]. Um parâmetro em milímetros sai de uma régua; o dos líderes, só do kit do fornecedor.

### 4.2 O que pesa no drapeado: flexão e gramatura

Um estudo no VStitcher com três algodões concluiu que "the desired changes in fabric behavior are best achieved by modifying bending stiffness and mass per area, while changes in thickness, elongation, and shear stiffness have a minimal effect"; só a flexão levou o coeficiente de drapeado de 0,2 para 0,5 [[evaluating-material-parameter-influence-on-drapability-using-vstitcher]]. Nas 30 sedas, o coeficiente correlacionou com a flexão do Fabric Kit (0,431) e, negativamente, com a gramatura (−0,418), e "the bending property was the most determining parameter for the drape coefficient"; entre Kit e KES-FB (sistema Kawabata, de laboratório), a gramatura correlacionou 0,964, a espessura 0,787 e a flexão 0,518 [[investigating-parameters-affecting-the-real-and-virtual-drapability-of-silk-fabr]]. O kit concorda com o laboratório no peso, e a flexão já depende do instrumento. Logo: **régua e balança primeiro**; esticamento por tira com peso depois, só para malhas e elastano.

### 4.3 A tese mais forte do campo: calibrar no próprio simulador

A Style3D escreve que medir os parâmetros de tecidos não lineares e anisotrópicos "is difficult yet unnecessary, due to the persistent existence of numerical errors in simulation technology", por isso "we estimate the simulation parameters to minimize the discrepancy between reality and simulation", já que "even if the measurement is perfect, the simulated behavior can still be far from reality"; a rede reduz a aquisição "from 15 minutes to under 3 minutes" [[learning-based-bending-stiffness-parameter-estimation-by-a-drape]]. Um estudo de Zagreb sustenta a lógica: a mesma sarja, roupa e avatar simulados no CLO3D com parâmetros do KES-FB, do Fabric Kit e do SEDDI Textura deram diferenças médias de deformação de 2,58%, 6,02% e 0,40% contra roupas reais, e os autores atribuem o erro do KES ao instrumento, cuja força máxima de 490,35 N/m "ensures that the testing is limited to the linearity range" [[analysis-of-woven-fabric-mechanical-properties-in-the-context-of-sustainable-c-2]].

É um tecido só; os "thousands of fabrics" de treino são afirmação do revendedor [[seddi-textura]]; e a IA depende de bases medidas que o Alinhavo não tem. O que se transfere é que o erro dominante mora na tradução da medida para o simulador. Opor medida a estimativa por IA é falsa dicotomia; a pergunta é se o parâmetro reproduz o tecido no solver que vai usá-lo.

### 4.4 A medida em casa é ruidosa: guardar o método

Dois grupos de modelistas mediram a flexão dos mesmos tecidos pela BS 3356 (cantiléver a 41,5°), e a diferença "for plain chiffon it reached nearly 50%"; a rigidez muda ainda entre direito e avesso e entre trama e urdume [[the-investigation-of-bending-rigidity-of-textile-materials]]. Em poliéster costurado, o método circular "had no or low correlation" com cantiléver e heart-loop [[comparison-of-cantilever-heart-loop-and-circular-bending-test-methods-in-determi]]. Isso não derruba a medição; muda o que se guarda: valor, método, direção, face, data e repetições, com a interface distinguindo medido, importado e estimado.

### 4.5 Onde a prova virtual é confiável, e onde não é

| Decisão | Confiável? | Evidência |
|---|---|---|
| Comprimento sob tração | Sim | 0,38% a 2,59% no comprimento dos lados, simulação × scan [[a-comparative-study-of-3d-simulation-and-scanning-technologies]] |
| Forma em repouso | Menos | Maior distância a 0% de estiramento: 0,70 cm [[a-comparative-study-of-3d-simulation-and-scanning-technologies]] |
| Caimento fluido | Sim | Sedas fluidas: 94,5% de semelhança [[investigating-parameters-affecting-the-real-and-virtual-drapability-of-silk-fabr]] |
| Caimento rígido | Não | Diferença significativa, crescente com a rigidez |
| Por fibra | Viscose, algodão, linho, poliéster bons; náilon ruim | 71 tecidos no CLO, 30 avaliadores [[a-sustainable-framework-for-realism-evaluation-and-optimization-of-virtual-fabri]] |
| Pressão | Não | Acima de 11 kPa onde o modelo de referência previa ~5 kPa [[advanced-virtual-fit-technology-for-precision-pressure-application-in-medical-co]] |
| Tecidos especiais | Não medíveis nem pelo CLO | Renda aberta, amassado, elástico em faixa [[non-testable-fabrics-for-clo-fabric-digitization-service-how-can-we-help-you]] |

Três detalhes contrariam o senso comum:

- **O erro tem direção**: nas sedas, o coeficiente de drapeado virtual médio foi 0,6735 contra 0,7619 no real [[investigating-parameters-affecting-the-real-and-virtual-drapability-of-silk-fabr]]; o virtual cai mais mole, e uma sarja pode parecer ter mais caimento do que terá, o que justifica um aviso de que *este tecido é mais armado do que o 3D mostra*.
- **O problema não é só a sarja**: em 71 tecidos, mesmo com Fabric Kit, sete de oito índices de drapeado diferiram estatisticamente, o coeficiente com efeito grande (d de Cohen = 0,973) [[a-sustainable-framework-for-realism-evaluation-and-optimization-of-virtual-fabri]].
- **A pressão não é confiável em ninguém**: numa malha a 20% de estiramento, a pressão nativa do CLO3D passou de 11 kPa onde o modelo de Youn previa cerca de 5 kPa, e a deformação local simulada foi 38,93% contra 28,67% medida [[advanced-virtual-fit-technology-for-precision-pressure-application-in-medical-co]]. O mapa de pressão do Alinhavo continua, rotulado como indicativo e sem kPa.

### 4.6 O que a estilista percebe: rigidez, em movimento, mais nos tecidos moles

Sigal e colegas (Disney Research, SIGGRAPH 2015) mediram o menor passo visível de cada parâmetro, uma "perceptual unit", e acharam que "changes in stiffness are more perceivable in softer materials", com saias num personagem "performing a runway walk cycle" [[a-perceptual-control-space-for-garment-simulation]]. Bi e colegas (pré-print do bioRxiv, sem revisão por pares) mostram que rigidez percebida e simulada "were highly correlated", e que embaralhar os quadros reduz a correlação: "multi-frame motion plays an important role" [[estimating-mechanical-properties-of-cloth-from-videos]]. Logo, a calibração fina de flexão rende mais em viscose, crepe e chiffon, onde o simulador acerta e o olho percebe; na sarja, o ganho da malha fina é ruga e silhueta, não coeficiente de drapeado (§4.7). Rigidez julgada em imagem parada é julgada mal, por isso o critério de pronto inclui vídeo. Ficam duas ausências auditadas: nenhum limiar de diferença perceptível (JND) de flexão transferível entre simuladores e nenhuma tabela pública de comprimento de flexão por tecido.

### 4.7 A receita e a ordem

A receita é a dos líderes sem o aparelho caro: medir pouco (balança de 0,1 g, espessura, régua de Peirce no fio e na trama, tiras com peso, disco de drapeado), registrar o método e ajustar `bendingLength` e `maxStretch` até régua e disco **simulados no próprio solver** baterem com os reais, com o script que já existe. Estimativa por foto ou IA é valor inicial marcado como estimado; os campos seguem um subconjunto do `physics.json`, mais `method` e `measuredAt`. Como rigidez efetiva e travamento mudam com a resolução [[physics-inspired-estimation-of-optimal-cloth-mesh-resolution]], e no Alinhavo o disco simulado da viscose vai de 0,13 a 30 mm para 0,47 a 10 mm enquanto jeans e sarja quase não mudam (medição do próprio repositório, `docs/10-calibracao-tecidos.md`), a ordem é fixa: primeiro o Acabamento, depois a calibração contra ele.

## 5. Textura real: digitalização de tecido, materiais PBR e render

Render PBR (*physically based rendering*) descreve o material por mapas que um modelo de luz fisicamente plausível consome: cor de base, rugosidade, mapa de normais (relevo fino sem geometria) e, para tecido, um lóbulo de *sheen*, o brilho aveludado de borda das fibras. A dois ou três metros, a trama vira menos de um pixel; o que faz um material ler como tecido é um sheen pequeno e colorido, vales mais escuros que as cristas e cor sem repetição visível.

### 5.1 O padrão dos líderes é aberto e cabe no three.js

O U3M, de Browzwear e Vizoo, é um formato aberto que reúne num só arquivo os dados de propriedades físicas e os mapas de textura, com o `physics.json` "calculated physics data from the FAB"; suporta PBR, e o U3MA é a versão compactada [[u3m-browzwear-help-center]]. O schema U3M 1.0 define só a aparência, com 21 ou mais canais por face [[u3m_schema_1_0json-browzwear-help-center]], a mesma separação que o Alinhavo tem entre `FabricLibrary` e `fabrics.ts`. A extensão `KHR_materials_sheen` do glTF segue a distribuição "Charlie", "a common technique used in Physically-Based Rendering to represent cloth and fabric materials" [[gltfextensions20khronoskhr_materials_sheenreadmemd-at-main-khronosgroupgltf-gith]], mais suave que o veludo de Ashikhmin-Shirley [[production-friendly-microfacet-sheen-brdf]]. O `MeshPhysicalMaterial` expõe `sheenColor` (padrão preto), `sheenRoughness` (padrão 1,0) e anisotropia [[threejssrcmaterialsmeshphysicalmaterialjs-at-dev-mrdoobthreejs-github]].

### 5.2 Quatro correções, e a skill que já foi meio adotada

A busca por skills já rendeu: a `3d-cloth-material` (MengTo, MIT), receita de material para three.js com 13 regras, cada uma com a falha que previne [[3d-cloth-material-skills-mengto-skills-registry-tessl]]. Ela usa `normalBias 0.012` e `bias −0.0004`, os mesmos valores da Prova: parte dela já entrou, e as regras que não entraram são as que explicam o screenshot.

1. **Sheen por tecido.** "Sheen is the fabric, and it must be small": `sheen` 0,5–1,0, `sheenRoughness` de 0,28 (seda) a 0,82 (lã) e `sheenColor` igual à cor clareada × 0,62; o sheen nunca cruza zero em execução, porque "crossing zero recompiles the program and hitches 200+ ms" [[3d-cloth-material-skills-mengto-skills-registry-tessl]]. O exemplo oficial de tecido WebGPU do three.js usa `sheenColor: 0xffffff` [[threejsexampleswebgpu_compute_clothhtml-at-dev-mrdoobthreejs-github]], provável origem do hábito.
2. **Oclusão de dobra.** "Fold occlusion is not optional". O caminho barato é oclusão por vértice calculada no Worker pela folga e curvatura, que `maps.ts` já mede, mais receber sombra. O GTAO (oclusão de ambiente calculada na tela) alcança a referência "in just 0.5 ms on a PS4 at 1080p" [[practical-realtime-strategies-for-accurate-indirect-occlusion]], número de console; fica na qualidade alta.
3. **Corpo assentado.** Sombra de contato como no exemplo do three.js, que renderiza a profundidade vista de baixo do chão, desfoca e projeta num plano [[threejsexampleswebgl_shadow_contacthtml-at-dev-mrdoobthreejs-github]]. A redução do `normalBias` para algo como 0,003–0,005 m é estimativa própria a validar no print.
4. **Mesclado sem periodicidade.** "Bake interlacement, not noise", porque "a tiled noise normal map reads as stucco or leather". A trama do Alinhavo já é a certa; o problema é o mesclado repetido a cada 8 cm. A correção é reduzir a amplitude, alongar o período e deslocar o UV por peça, mantendo o UV em metros de material (senão "weave shimmers and crawls" [[3d-cloth-material-skills-mengto-skills-registry-tessl]]), o que o `garmentUv` já garante.

As constantes da skill vêm de um demo com três tecidos e autoavaliação de 6,5/10 [[3d-cloth-material-skills-mengto-skills-registry-tessl]]: ponto de partida, não medida.

### 5.3 Digitalização: foto da confecção sim, scanner não

Os líderes digitalizam com scanners (Vizoo, X-Rite TAC7) e entregam U3M ou AxF. O TAC7 fotografa a amostra sob luz controlada em muitos ângulos e grava um AxF, uma SVBRDF com mapa de normais, parâmetros de brilho que variam no espaço e albedo calibrado [[scanner-de-materiais-tac7-x-rite]] [[x-rite-incorporated]]; o preço não aparece em nenhuma fonte reunida.

Para uma confecção pequena, a foto do tecido já vira o mapa de cor, repetido a cada `texture_cm`. O passo seguinte é derivar normal e rugosidade da foto no navegador por um filtro de luminância (Sobel), sem licença; funciona em trama lisa e falha em estampa, hipótese a testar. Ferramentas melhores ficam fora do app: o DeepBump é add-on do Blender sob GPL [[github-hugotinideepbump-normal-height-maps-generation-from-single-pictures-githu]], e o Substance 3D Sampler gera "Normal, Height and Roughness maps" de uma foto, por assinatura [[image-to-material-adobe-substance-3d-sampler]]; servem para escanear os presets (sarja, tricoline, crepe, moletom) num dia de trabalho. Da IA de tecido e dos scanners comerciais, o Alinhavo aproveita um **importador de U3MA**: mapas para o material e `mass`, `thickness`, `bend` e `stretch` como valores importados a calibrar.

## 6. Movimento real: avatar, animação e desfile

Movimento de roupa em CAD é vestir um avatar que se move e simular o tecido quadro a quadro sobre ele. A animação vem de quadros-chave escritos à mão (como os sete clipes atuais do Alinhavo) ou de captura de movimento (mocap), em que marcadores num ator são gravados por câmeras. O movimento é onde a estilista lê a rigidez.

### 6.1 Os líderes gravam, não simulam ao vivo

No *Record* da CLO, "Simulation turns on automatically and it is now being recorded in frames", com uma *Transition Animation* que estabiliza a passagem da pose inicial ao movimento [[record-animation-how-can-we-help-you]]. O guia de animação é um manual de acabamento: 20 mm nas camadas de dentro, 10 mm nas de fora e 5 mm onde se quer ruga; prender ombros e laterais, porque sem isso "the garment moves drastically around the avatar due to collision"; 5 FPS na transição "to stabilize the simulation"; gravar em *Complete*, porque *Complete* e *Normal* "give clearly different results in expressing reality" [[garment-animation-making-how-can-we-help-you]].

O Alinhavo já tem metade: `createMotionRun` simula quadro a quadro, `packFrames` empacota roupa e corpo, e a cena toca a 30 FPS. Falta o *Complete*: malha fina e iterações extras durante a gravação.

### 6.2 A roupa neural: o melhor caso e a falha

O melhor caso já está num motor comercial: o ML Cloth do Unreal Engine 5.8 "provides higher fidelity than the traditional physics-based model by using a trained dataset that can be used in real-time to produce results that were previously only achievable with offline simulation" [[machine-learning-cloth-simulation-overview-unreal-engine-58-documentation-epic-d]]. O HyperBones roda "at 300+ FPS on a commodity GPU" [[hyperbones-realtime-bone-driven-neural-garment-simulation-with-hypernetwork-cond]]; o HOOD (CVPR 2023, código MIT) promete generalizar para roupas novas e, desde 2023, inferir a partir de qualquer pose [[github-dolorousrturhood-code-for-cvpr2023-paper-hood-hierarchical-graphs-for-gen]].

A falha num CAD é o treino: o Unreal deforma uma malha-base fixa e treina com poses simuladas uma a uma ("we recommend 5000 poses for a humanoid character"), o HyperBones "supports a fixed set of garments", e cada edição de molde é uma roupa nova; o HOOD depende do SMPL e de PyTorch com CUDA, fora do navegador. A Adobe avisa ainda que "The only research application Mixamo content can't be used in is training machine-learning models" [[mixamo-faq-licensing-royalties-ownership-eula-and-tos-community]]. Do neural sobra a ideia de duas escalas, já presente nas rugas por compressão, sem rede e sem treino.

### 6.3 Mocap com licença limpa

A base de licença mais clara é a da Carnegie Mellon: "The motion capture data may be copied, modified, or redistributed without permission"; Vicon a 120 Hz, ASF/AMC, e o aviso "We do not guarantee the quality of the data" [[carnegie-mellon-university-cmu-graphics-lab-motion-capture-library]]. O Mixamo é "royalty free for personal, commercial, and non-profit projects" [[mixamo-faq-creative-cloud]], mas a tabela comunitária da Adobe veda distribuir os arquivos brutos de animação [[mixamo-faq-licensing-royalties-ownership-eula-and-tos-community]]; embutir clipes Mixamo num SaaS é zona cinza e pergunta para o advogado. Como o AMC contém só ângulos de junta, um script fora do app converte cada clipe em `PoseAngles` a 30 FPS para os 13 grupos, com filtro passa-baixa e limite de velocidade angular; a leitura não foi testada, e se o pé deslizar mais de 1–2 cm sem cinemática inversa, o custo sobe.

### 6.4 Por que o movimento vem depois do Acabamento

O mocap tem velocidades muito acima das curvas de quadro-chave, e a Prova já sofreu com menos: sem o `surfaceStep`, a calça caía 74 cm correndo. A 30 mm com 2 iterações, correr e dançar com captura real tendem a abrir costura e atravessar o corpo; é hipótese sem medição publicada, mas é o caso para o qual a CLO prescreve o regime de §6.1. Logo, o movimento usa a gravação do Acabamento, depois do tecido calibrado, começando por clipes lentos (andar, girar na passarela, sentar, acenar) com rampa de 1 a 2 s. A memória é vértices × quadros × 32 bytes com normais: 19 MB para 10 mil vértices × 60 quadros e 77 MB para 20 mil × 120, este só para aparelhos intermediários [[vertex-animation-toolkit-vat-vab-blender-extensions]]. O Acabamento animado deve ser curto (4 a 6 s), quantizado e só da roupa, o que protege o `/aprovar` no celular.

## 7. Blender, skills e outras ferramentas: o que serve ao Alinhavo

O Blender é um programa livre de modelagem e animação 3D, com simulador de tecido, o renderizador Cycles e automação por Python. Uma *skill* de agente é um pacote de instruções e código que ensina um agente de IA uma tarefa; um servidor MCP (*Model Context Protocol*) deixa o agente comandar uma ferramenta externa, como o Blender.

### 7.1 O melhor caso do Blender

Montado inteiro, parece uma linha de produção pronta:

- o `bpy` está no PyPI "for use in studio pipelines, web services, scientific research, and more" [[bpy-pypi]];
- um MCP headless oferece 41 ferramentas e física de tecido [[github-sandraschiblender-mcp-headless-blender-automation-via-fastmcp-41-portmant]];
- uma skill descreve o fluxo da malha da roupa até assar o cache [[cloth-sim-arjun988blender-skills]];
- um add-on assa animação em VAT para WebGL2 e WebGPU [[vertex-animation-toolkit-vat-vab-blender-extensions]];
- o Blender 5.3 ganhou *Cloth Dynamics* sobre XPBD [[cloth-dynamics-blender-53-manual]];
- o Cycles é Apache-2.0 desde 2013 [[cycles-render-engine-released-with-permissive-license-blender-developers-blog]].

### 7.2 Onde ele quebra

A quebra decisiva é a entrada, não a licença. O pano do Blender não sabe o que é molde: as "sewing springs" são molas em arestas soltas de uma malha já montada [[shape-blender-53-manual]], e o Alinhavo teria de reescrever do outro lado o que `garmentAtSize`, `meshPiece` e `placeGarment` já fazem. O solver é da mesma família: o *Cloth Dynamics* "is an experimental feature and may change significantly in the future. Some features are currently missing, such as self-collision" [[cloth-dynamics-blender-53-manual]]; trocar um XPBD por outro não compra fidelidade. E Blender por pedido exige servidor, contêiner de centenas de MB (as wheels do `bpy`, GPL-3.0, chegam a ~430 MB [[bpy-pypi]]), fila e GPU, contra o invariante de cálculo no navegador.

A licença é o argumento mais fraco. A GPL "only applies to the Blender application and not the artwork you create with it" [[about-free-software-and-the-gpl-blender-42-lts-manual]]; pela FAQ da GNU, "the output of a program is not, in general, covered by the copyright on the code of the program", e processos que conversam por "pipes, sockets and command-line arguments" são normalmente programas separados [[frequently-asked-questions-about-the-gnu-licenses-gnu-project-free-software-foun]]. A GPL veta `import bpy` dentro do app; um processo Blender separado que devolve imagens, vídeos ou caches é seguro. Os MCPs pedem alerta: no `blender-mcp` mais popular, "anyone who can reach that port can run Python inside Blender" [[readmemd-2]]; pela regra de que nada sai do computador, só rodam em `localhost`, longe de dados de cliente.

### 7.3 Skills: o que existe e para que serve

A skill mais útil não é de Blender: é a `3d-cloth-material`, que cobre a onda de render e avisa: "It is not a cloth simulation: for a character's flowing cape or a flag that collides, simulate (Verlet or Blender cloth) and bake" [[3d-cloth-material-skills-mengto-skills-registry-tessl]]. O veredito por item:

- `3d-cloth-material` (MengTo, MIT): **instalar agora**, para a Onda 1 em `weave.ts` e `fabric-materials.ts`.
- `webgpu-claude-skill` (dgreenheck): three.js WebGPU, TSL, *compute shaders* e WGSL, sem código de tecido [[readmemd]]; **instalar quando começar a onda WebGPU** ou VBD em WGSL.
- `threejs-skills` (cloudai-x): referência genérica de three.js [[threejs-skills-for-claude-code-docsearch-mcp]]; **opcional**.
- `cloth-sim` (arjun988): fluxo textual de tecido no Blender, instalável com `npx skills add https://github.com/arjun988/blender-skills --skill cloth-sim` [[cloth-sim-arjun988blender-skills]]; **só para a bancada**.
- `blender-mcp-server` (djeada): roda por stdio ligado a um add-on autenticado, com política para o Python [[blender-mcp-server-by-djeada-glama]]; **o MCP da bancada, só em `localhost`**.
- `blender-mcp` (ahujasid, GPLv3): **não instalar**, porque abre porta sem autenticação [[readmemd-2]].

Nenhuma skill ou MCP lido traz calibração de tecido real, simulação a partir de molde ou benchmark de caimento: skills aceleram quem resolve o problema, não o resolvem.

### 7.4 Outras ferramentas: Newton/Warp, Gaia, Houdini, Omniverse

O Newton, projeto da Linux Foundation sobre o NVIDIA Warp, sob Apache-2.0, reúne VBD, XPBD e um solver de tecido por dinâmica projetiva "Developed by Style3D": o motor dos líderes mais próximo disponível, e falha limpo no navegador, porque exige "NVIDIA GPU (Turing or newer), driver R580 or newer (CUDA 13)" [[github-newton-physicsnewton-an-open-source-gpu-accelerated-physics-simulation-en]]. Um projeto de saia em XPBD sobre o Warp mostra outro limite: "simulation quality depends heavily on the match between proxies and the actual body model mesh" [[real-time-skirt-simulation-with-extended-position-based-dynamics-on-gpu]]. Houdini Vellum e Omniverse não foram investigados em fonte primária; são ferramentas de efeitos visuais ou de GPU NVIDIA e herdariam os problemas do Blender e do Newton.

### 7.5 O filtro: cinco restrições para qualquer motor novo

Cada alternativa passa pelo mesmo filtro: (a) aceita roupa que nasce do molde 2D, diferente a cada edição; (b) roda no navegador sem servidor; (c) entra no app sem GPL e sem SMPL; (d) tem medida com corpo, costura e camadas em hardware comum; (e) dispensa base de treino que o Alinhavo não tem.

| Alternativa | (a) molde | (b) navegador | (c) licença | (d) medida real | (e) sem treino | O que aproveitar |
|---|---|---|---|---|---|---|
| WebGPU ao vivo | sim | sim | sim | **não**: teto com colisão em placa de topo | sim | Tocar o Acabamento; acelerar depois de medir |
| VBD (Gaia) | sim | se portado | Apache-2.0 | não, no navegador | sim | Candidato condicionado do Acabamento |
| Newton / Style3D | sim | **não**: CUDA | sim | não, em roupa de molde | sim | Referência; servidor só se o navegador falhar |
| Blender | **não**: malha pronta | **não** | **não** no app: GPL | não | sim | Bancada e render Cycles à parte |
| IA de tecido (Textura) | n/a | n/a | comercial | um tecido só | **não** | Importar U3MA |
| Roupa neural | **não**: roupas fixas | depende | **não**: SMPL | não | **não** | Rugas em duas escalas, sem treino |

Nenhuma alternativa passa como motor da Prova; todas deixam uma peça útil. Do Blender sobram três usos fora do app:

- **segunda opinião do solver**: a saia de teste e o disco comparados com `packages/cloth`, sabendo que concordar com outro XPBD não prova realismo;
- **render de catálogo em lote** com Cycles num contêiner separado, a partir da malha do Acabamento, gerando foto de verdade sem inventar a roupa como uma IA de imagem;
- **cenários de referência**.

O Blender é a melhor bancada que o Alinhavo pode ter e o pior motor que poderia escolher.

## 8. O que é possível no navegador (WebGPU, three.js) e sob as restrições de licença

O WebGPU é a API moderna de GPU dos navegadores: diferente do WebGL, permite *compute shaders*, programas de cálculo geral na placa de vídeo, que é o que uma simulação de tecido precisa. O three.js já o suporta.

### 8.1 Disponível, mas não medido para roupa

O WebGPU é "oficialmente compatível com Chrome, Edge, Firefox e Safari" desde novembro de 2025, mas Linux, Firefox no Android e em Mac Intel e iOS antes do 26 ainda estão em andamento [[o-webgpu-agora-é-compatível-com-os-principais-navegadores-blog-webdev]], o que mantém o Worker de CPU como base; buffer de armazenamento padrão de 128 MB [[gpusupportedlimits-web-apis-mdn]]. O massa-mola em WebGPU de Sung e colegas mantém "60 frames per second (fps) even with up to 640K nodes", teto que é "the limit of 128MB of memory" [[real-time-cloth-simulation-using-webgpu-evaluating-limits-of-high-resolution-c-3]], mas sem colisão; com ela, cai ao teto do Armadillo. O repositório declara "Spring-centric method without Self-Collision" [[github-nakjuncloth-simulation-webgpu-cloth-simulation-with-webgpu-compute-shader]], e os autores listam como trabalho futuro integrar solvers como PBD, dinâmica projetiva e VBD [[real-time-cloth-simulation-using-webgpu-evaluating-limits-of-high-resolution-c-3]].

A busca por benchmark publicado de XPBD ou PBD em JS, WASM ou WebGPU a ~10 mil vértices com colisão e costura não achou nada. É a ausência auditada mais importante da pesquisa: não prova impossibilidade, mas apostar a arquitetura nisso hoje é apostar num número que ninguém mediu, em hardware que o cliente não tem.

### 8.2 O que já é possível sem WebGPU, e onde ele entra

O Acabamento compra qualidade com tempo, como o *Hi-Res* da CLO, mais lento e só para acabar [[hi-res-garment-how-can-we-help-you]]; minutos num Worker são aceitáveis para quem hoje espera dias por uma piloto. A conta, estimativa própria sobre a medição do repositório (§3.2): 6 s a 30 FPS são 180 quadros; a 20 mm × 4, ~0,39 s por quadro, dá ~70 s; a 10 mm uniforme, com ~4 vezes os vértices e mais iterações, vários minutos, salvo o que a malha adaptativa e um solver mais convergente cortarem. Tocar é barato: quadros empacotados viram atributos de posição por quadro, como o `packFrames` já faz.

O WebGPU entra como acelerador detectado do mesmo cálculo, conferido contra a referência em CPU nas mesmas cenas de teste e dentro de tolerância: portar para a GPU troca a ordem das iterações, então a igualdade número a número não vale; o paralelismo por coloração de vértices do VBD foi desenhado para GPU [[vertex-block-descent]]. Seu papel imediato é tocar: um desenvolvedor no fórum do three.js já porta para WGSL as VAT (*vertex animation textures*, a animação gravada numa textura que a GPU lê) do Houdini [[houdini-vertex-animation-textures-vat-30-for-wgsl-resources-threejs-forum]]. Como simulador da prévia, só entra se um protótipo com corpo, costura e duas camadas fizer ao menos 10 mil vértices a 30 fps numa GPU integrada.

### 8.3 Licenças: o que pode entrar no app

| Componente | Licença | Uso no Alinhavo |
|---|---|---|
| three.js (sheen, sombra de contato, VAT) | MIT | No app |
| Skill `3d-cloth-material` | MIT | Referência de desenvolvimento |
| Gaia, Newton | Apache-2.0 | Referência de algoritmo |
| Mocap CMU | Redistribuição explícita | Dados pré-processados no app |
| Mixamo | *Royalty free*; distribuição vedada (fonte comunitária) | Só com parecer do advogado |
| Quaternius [[quaternius-free-game-assets]] | Não confirmada | Plano B após conferência |
| Blender / `bpy`, DeepBump | GPL | Só fora do app |
| Cycles | Apache-2.0 | Render offline; standalone imaturo |
| HOOD, ContourCraft | MIT, dependem do SMPL | Fora |
| U3M / `physics.json` | Formato aberto | Formato interno e de troca |

## 9. Solução recomendada para o Alinhavo: arquitetura e roteiro

### 9.1 A arquitetura: três camadas e um tecido medido

| Camada | Decisão | Como | Onde roda | Tempo-alvo |
|---|---|---|---|---|
| **Prévia** (o *Low-Res* da CLO) | Montar, trocar tamanho e pose, ajustar costura; tecido só para cor e ajuste grosso (comparar caimento é no Acabamento) | XPBD atual, 30 mm × 2 (20 mm × 3 só na qualidade alta), rugas por compressão e render calibrado | Worker (CPU) | Interativo |
| **Acabamento** (*Hi-Res + Complete*, *Grid Subdivision*) | Silhueta, caimento, rugas, movimento | Botão Acabar: 10 mm em barra, joelho, cós, gancho, cava e decote, 20 mm no resto; ≥ 4 iterações e solver de convergência melhor (§3.2); colisão de 1 mm; assentamento ≥ 6 s | Worker, solver atrás de interface; WebGPU depois | Meta fixada na Onda 0; gatilho de decisão em ~3 min |
| **Vitrine** | Aprovar com a cliente, catálogo | Quadros do Acabamento tocados com material calibrado | Prova, vídeo 360°, `/aprovar`; Cycles em lote opcional | Reprodução em tempo real |
| **Tecido** | Alimenta as três | Subconjunto do `physics.json` com `method`, `measuredAt` e estado medido/importado/estimado | Banco (`fabrics`) | — |

O Acabamento fica guardado por versão do molde, tamanho, tecido e pose, e é tocado como o ZRest da CLO: a estilista vê a prévia enquanto ajusta e o Acabamento quando decide. A malha de 5 mm fica reservada a desktop, depois de medida.

### 9.2 As objeções mais fortes, em força total

**Objeção técnica: copiar a resolução da CLO sem copiar o solver seria copiar a metade errada.** A Style3D integra a malha adaptativa com Newton implícito e gradiente conjugado pré-condicionado em GPU [[physics-inspired-estimation-of-optimal-cloth-mesh-resolution]] e roda 340 mil vértices sem penetração [[efficient-gpu-cloth-simulation-with-non-distance-barriers-and]]. Os autores do VBD afirmam que as aproximações da formulação do XPBD o fazem divergir da solução do Euler implícito e podem degradar o realismo, sobretudo com passos grandes e poucas iterações, e que ele "particularly struggles with high mass ratios" [[vertex-block-descent]]. O guia do Newton diz que a informação anda "one ring per iteration", e que "refining the mesh by a factor of two doubles the number of rings across the object and so, roughly, the iterations needed for the same convergence" [[vbd-tuning-newton-physics]]. Descer de 30 para 10 mm triplica os anéis e as iterações sobre nove vezes mais vértices: cerca de ×27 de custo, e o XPBD em CPU entregaria uma calça mole e lenta.

A resposta tem quatro passos:

1. A Prova usa passos pequenos (20 subpassos), e Macklin e coautores mostraram que "performing a single large time step with n constraint solver iterations is less effective than computing n smaller time steps, each with a single constraint solver iteration" [[small-steps-in-physics-simulation]].
2. A medição do repositório (§3.2) confirma metade da objeção: a 20 mm, 2 iterações não seguram a calça e 4 seguram; o Acabamento compra essas iterações com tempo, como o *Complete* da CLO.
3. A resolução é pré-requisito de qualquer solver: o *locking* da malha grossa aparece até no simulador implícito da Style3D.
4. O solver fica atrás de uma interface, e a Onda 0 mede as saídas de convergência; a fraqueza com razões de massa altas (moletom sobre chiffon num look) entra no mesmo benchmark.

**O teste que derruba a tese:** se a barra continuar em bloco a 10 mm com 8 iterações e Gauss-Seidel por cor, a alavanca é o solver e o VBD sobe para a Onda 2; se o Acabamento passar de ~3 min no notebook comum, entra WebGPU antecipado ou o processador em fila descrito abaixo.

**Objeção de produto: rótulo é rendição.** Na melhor forma: o Paulo pediu tecido real, não um 3D com asteriscos; as plataformas sérias medem com kit, simulam em GPU e renderizam por ray tracing; o certo seria licenciar CLO ou Style3D, ou portar tudo para WebGPU. Os ganhos anunciados são enormes: até 80% menos amostras físicas e 70% menos custo de protótipo [[style3d-atelier-top-5-features-for-real-time-physics-style3d-blog]], 90% menos tempo de criação [[multinacional-de-sc-lança-ia-que-faz-roupas-em-minutos-e-promete-reduzir-em-90-o]]. Prometer menos seria perder o cliente para quem promete mais.

A resposta vem dos próprios líderes. Eles também têm rótulos, só não os imprimem: o CLO medido erra tecido rígido, superestima a pressão e lista o que não mede; licenciar o motor compraria os mesmos limites, sem poder avisar. Os números de 70–90% trazem a ressalva no mesmo texto: a Style3D escreve que a ideia de que o 3D elimina amostras "is not supported by data", que o fluxo típico é "70% digital sampling with 30% physical validation" e que o fabricante citado "still produce 1–2 physical samples for final approval" [[style3d-atelier-top-5-features-for-real-time-physics-style3d-blog]]; o 90% da Audaces é IA generativa. A adoção falha também por treino e confiança, não só por física: no único caso documentado, um cliente da Audaces não tirou proveito do 3D depois de um treinamento de "três horas on-line", e outro questionou "a confiabilidade das propriedades físicas dos tecidos cadastrados" [[tom-igor-costa-albano]]. Um 3D que acerta dentro do que promete, com tecido medido, e avisa fora dele ataca essas duas causas.

Quanto à GPU: o XPBD com 30 subpassos drapeia 150 mil partículas a 13,5 ms por quadro [[small-steps-in-physics-simulation]], mas em placa de mesa, sobre um obstáculo rígido, sem costura, camadas ou atrito contra corpo em movimento; nada disso foi medido em WebGPU numa GPU integrada (§8.1).

**Objeção contrária: basta consertar o render.** Na forma forte: render calibrado, rugas dirigidas pelo `vertexStretch` e a prévia ao vivo baixada para 20 mm, a resolução de edição da CLO, cobririam quase tudo o que a estilista percebe, sem Acabamento separado. Três fatos a derrubam. A 20 mm com 2 iterações a calça desaba, e com 3 custa de 3 a 4 vezes o quadro de hoje (§3.2), o que deixa de ser ao vivo; a 20 mm, nem a CLO diferencia tecidos sem o *Complete* (§1.4); e rugas por compressão não acrescentam vértices, logo não mudam a silhueta nem as ondas de 4 a 8 cm da barra (§3.4). O render vai primeiro porque é barato, não sozinho.

**Objeção de arquitetura: acabar no servidor.** O CLO-SET gera o ZRest no servidor (§2.1), o `packages/cloth` é TypeScript puro e a fila `nest_jobs` já é o contrato para um processador fora da Vercel: o Acabamento rodaria numa fila, sem depender do notebook do cliente, o risco principal de §10.1. A resposta é custo e regra: no navegador, servir o Acabamento custa zero por cliente, e cálculo pesado no navegador é invariante do projeto. A fila fica como saída pronta, acionada pelo gatilho de ~3 min medido na Onda 0, não como arquitetura de partida.

### 9.3 Roteiro em ondas (6 a 12 meses)

| Onda | O quê | Por que nesta ordem | Pronto quando |
|---|---|---|---|
| **0. Medida** (1–2 semanas) | Benchmark na calça de sarja e na saia de viscose: 30/15/10 mm × 2/4/8 iterações; tempo por quadro, tempo para assentar 6 s, memória, comprimento de onda das rugas; desktop com GPU dedicada, notebook com GPU integrada, Android médio; autocolisão na barra e no joelho. Gauss-Seidel por cor, Chebyshev e ordem das restrições antes do VBD. Fotografar calça e saia reais | Estende a medição de `docs/10` (até 20 mm) a 10 mm; todas as ondas dependem dela | Tabela em `docs/` com decisão escrita: espaçamento, iterações e solver |
| **1. Render** (1–2 semanas) | Sheen por tecido; oclusão por vértice e sombra recebida; sombra de contato e `normalBias` em mm; mesclado sem periodicidade; scan de sarja, tricoline, crepe e moletom | Barato e independente da malha | Mesma calça antes e depois: sem listra a 3 m, pés na sombra, vales escuros, Leve no mesmo custo; comunicação fala em aparência |
| **2. Acabamento** (4–8 semanas) | Malha adaptativa no `meshPiece`; contrato `Solver`; botão Acabar; resultado tocado na Prova, vídeo 360° e `/aprovar`; rugas por compressão na Prévia | Peça central; vem antes da calibração | Barra sem degrau, rugas de 2–5 cm no joelho e no cós; tempo dentro da meta da Onda 0; `garments.test.ts` passando no Acabamento |
| **3. Tecido medido** (4–6 semanas) | Protocolo de casa; recalibrar os 12 presets contra o Acabamento; `method`/`measuredAt`; importador U3MA; avisos de faixa | Antes da Onda 2, o trabalho seria jogado fora | Presets com amostra medida; `calibration.test.ts` reproduzindo-as no Acabamento; sem medida = estimado |
| **4. Movimento** (4–8 semanas) | CMU → `PoseAngles` 30 FPS; andar, girar, sentar, acenar; rampa de 1–2 s; gravação no Acabamento | Depende do Acabamento e do tecido calibrado | Quatro clipes sem costura aberta nem atravessamento, pé deslizando ≤ 1–2 cm |
| **Depois** | VBD em WGSL; WebGPU na prévia; Cycles de catálogo; fila em servidor só acima de ~3 min | Só com medida e demanda | Decisão com o Diretor de TI e custo por cliente |

### 9.4 O critério de pronto

Pronto não é igual à CLO, porque nem a CLO é igual à realidade. É o que os líderes entregam:

- comprimento, proporção e silhueta corretos;
- rugas onde o tecido comprime;
- diferença visível entre sarja, viscose e malha no mesmo molde;
- movimento lento crível;
- honestidade na tela.

Os limiares são proposta própria, inspirada no método do estudo de 71 tecidos (índices objetivos mais escala de 5 pontos) [[a-sustainable-framework-for-realism-evaluation-and-optimization-of-virtual-fabri]] e no achado de que a rigidez se julga em movimento [[estimating-mechanical-properties-of-cloth-from-videos]]; nenhum vem de fonte, e todos serão revistos após a primeira rodada.

| # | Teste | Medida | Meta proposta |
|---|---|---|---|
| P1 | Disco de drapeado | Coeficiente simulado no Acabamento × medido em casa | ≤ 10% em fluidos e médios; rígidos registrados com aviso |
| P2 | Saia de viscose e calça de sarja | Barra ao chão, largura, volume de quadril × piloto em 3 vistas | ≤ 1 cm no comprimento; ≤ 5% na largura |
| P3 | Silhueta | Contorno 3D sobre foto da piloto | Sem bloco na barra, sem perna em tubo |
| P4 | Movimento | Três passos de passarela, viscose × sarja | 5 estilistas distinguem às cegas em ≥ 80% |
| P5 | Aparência | Escala de 5 pontos, 3 vistas e vídeo 360° | Média ≥ 4,0 nos tecidos com scan |
| P6 | Honestidade | Rótulo em pressão e em tecido rígido, extremo ou estimado | 100% |
| P7 | Desempenho | Acabamento da calça com GPU integrada | Fixada na Onda 0 (~70 s a 20 mm × 4 é o piso medido); acima de ~3 min, decisão |

O P2 tem apoio no 0,38–2,59% de diferença de comprimento entre simulação e scan [[a-comparative-study-of-3d-simulation-and-scanning-technologies]]. O P4 é o mais importante: mede se a estilista lê o tecido no 3D, a decisão que ela não consegue tomar hoje.

## 10. Riscos, custos e perguntas em aberto

### 10.1 Riscos técnicos

- **Acabamento lento no notebook do cliente.** É o risco principal: 20 mm × 4 já leva ~70 s por passada de 6 s (§8.2), e 10 mm deve passar do gatilho de ~3 min se o adaptativo e o solver não cortarem o custo. Aí a escolha é entre WebGPU antecipado e a fila fora da Vercel (§9.2), custo a levar ao Diretor de TI.
- **XPBD mole a 10 mm.** Já observado a 20 mm × 2 (§3.2). Saídas em ordem de custo: mais iterações, Gauss-Seidel por cor ou Chebyshev, e o VBD, semanas de trabalho sem impacto na interface, com risco próprio: o Gaia foi testado só em Windows com Visual Studio [[github-ankachangaia-gaia-physics-engine-github]].
- **Memória e camadas.** Clipes longos ou looks inteiros estouram o orçamento do celular; e os métodos de ruga fina só tratam uma ou duas camadas simples, então um look de três peças pode exigir camadas internas mais grossas, como faz a CLO [[garment-animation-making-how-can-we-help-you]].
- **Autocolisão no Acabamento** (§3.5). Uma repulsão com poda nas zonas refinadas fica fora do orçamento de tempo até a Onda 0 medir se é necessária.

### 10.2 Riscos de expectativa

- **Calibração ruidosa e sarja rígida divergindo mesmo medida.** Protocolo escrito, três repetições e método registrado; aviso na tela e P2 com tolerância maior para rígidos.
- **Render melhor, confiança pior.** Se a Onda 1 for anunciada como tecido real, a primeira piloto que não bater desfaz a confiança. Nenhum número de acurácia no marketing sem medida própria; os 90% da CLO [[how-accurate-are-virtual-fabrics-how-can-we-help-you]] e os 95% da Optitex [[tom-igor-costa-albano]] não são régua. Isso é com o Diretor de Marketing, seguindo o Comercial.
- **Licenças.** Mixamo e Quaternius terminam numa pergunta ao advogado, escrita pelo Diretor Jurídico.

### 10.3 Custos (estimativas a validar com o Diretor de TI e o Financeiro)

- **Engenharia:** custo dominante; as Ondas 0 a 4 somam, por estimativa própria, de 4 a 6 meses de trabalho focado, sem licença nova.
- **Infraestrutura:** o custo de servir não muda enquanto o cálculo ficar no navegador; os quadros gravados vão para o Storage do Supabase, a estimar depois da Onda 2.
- **Bancada:** balança de 0,1 g, paquímetro, régua de flexão a 41,5° e disco de drapeado, na ordem de centenas de reais, sem cotação; nenhuma fonte lida publica preço de SDK dos fornecedores.

### 10.4 Perguntas em aberto

1. Quanto o `createSimulation` leva a 10 mm adaptativo com 4 e 8 iterações num notebook com GPU integrada, a calça segura e a barra em bloco some? (Onda 0, a partir de `docs/10`.)
2. Qual erro de flexão a estilista percebe? Nenhum limiar transferível foi publicado [[a-perceptual-control-space-for-garment-simulation]]. Experimento barato: a mesma saia em 5 rigidezes, comparação em pares com 5 estilistas; se ±30% for imperceptível, os presets bastam.
3. Qual a conversão entre comprimento de flexão em mm e as escalas da CLO e da Browzwear? Não publicada [[physics_v3_0json-browzwear-help-center]] [[adjust-bending-weftwarp-how-can-we-help-you]]; o importador terá de calibrar, não converter.
4. As rugas por compressão a 30 mm são aceitas como prévia ou lidas como pintadas? Teste lado a lado na Onda 1.
5. O que a Audaces usa por baixo? Um teste com a mesma calça, se houver acesso a uma licença, vale mais que qualquer inferência.
6. Qual formato de gravação: atributos por quadro, textura de animação de vértices ou *morph targets* glTF? Depende do tamanho medido na Onda 2.

### 10.5 O que mudaria a recomendação

Três sinais, a acompanhar nos próximos 12 a 24 meses, fariam a hipótese original de trocar de motor deixar de ser errada:

- um solver de roupa (VBD ou XPBD por Jacobi) com corpo, costura e camadas medido em WebGPU numa GPU integrada a ao menos 10 mil vértices e 30 fps;
- o solver projetivo da Style3D, hoje no Newton sob Apache-2.0, chegando a um backend portátil sem CUDA;
- um modelo de rugas aprendido que dispense treino por roupa, o oposto do "fixed set of garments" de hoje [[hyperbones-realtime-bone-driven-neural-garment-simulation-with-hypernetwork-cond]].

Se os três chegarem, Prévia e Acabamento se fundem e a Prova acaba ao vivo. Há ainda uma tendência a favor do Alinhavo: se U3M e `physics.json` se firmarem entre fornecedores de tecido [[u3m-browzwear-help-center]], a confecção vai receber o tecido pronto para 3D junto da amostra física, e quem guarda a física em unidades de ensaio lê esse arquivo melhor do que quem usa escalas sem unidade. É assim que se resolve *de uma vez por todas*: não apostando hoje no motor de amanhã, mas construindo a Prova de modo que o motor de amanhã encaixe nela sem refazer o resto.
