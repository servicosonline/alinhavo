# Como deixar o 3D da Prova mais realista: as 12 técnicas, uma a uma

## 1. O que muda primeiro

**O maior ganho está na luz e na sombra, e a parte cara só precisa rodar com a imagem parada.** Hoje a sombra atrás do corpo é dura, o pé não parece encostado no chão e o contorno das peças não recebe a penumbra que uma luz de estúdio daria. O tecido já está mais adiantado: trama, mesclado, rugas e brilho rasante existem.

A ordem que recomendo:

1. **Sombra de contato no chão e foto de estúdio acumulada.** Nas capturas, no kit e na roupa parada, somar dezenas de quadros com a luz em posições um pouco diferentes. Dá sombra suave de verdade e contorno liso.
2. **Mapa de rugosidade tirado da própria trama.** Quase não custa e corrige o brilho do tecido visto de longe.
3. **Luz que atravessa o tecido fino**, no lugar da transmissão atual, que mais que dobrou o tempo do quadro no meu teste.
4. **Reflexo no chão, partículas e luz volumétrica**, só como opções de cenário para divulgação.

Três limites valem para tudo:

- **A cor do tecido não pode mudar**, porque a cliente aprova pela captura.
- **Pressão, Folga, Fio e Grade ficam na luz neutra**, sem efeito nenhum por cima.
- **O modo Leve fica como está** até haver medida num celular. Não medi nenhum.

| Técnica | Já existe? | Tempo do quadro no teste* | Onde usar | Veredito |
|---|---|---|---|---|
| Ruído procedural | Sim | não medido | Sempre | Manter, com um ajuste |
| Mapa de normais | Sim | não medido | Sempre | Manter |
| Mapa de rugosidade | Não | sem diferença mensurável | Modo Alta | **Fazer** |
| Oclusão de ambiente | Só por vértice | 2,1 a 3,5× | Parado | **Testar no parado**, não ao vivo |
| HDRI | Ambiente gerado | não medido | Estúdio | Melhorar o gerado; arquivo só se faltar |
| Sombras suaves | Parcial | 0,28 s por imagem de 32 quadros | Parado e capturas; contato no chão também ao vivo (não medido) | **Fazer primeiro** |
| Reflexo planar | Não | 1,2× (512 px) | Estúdio | Opcional |
| Dispersão de luz | Transmissão | 2,2× a atual | Tecidos finos | **Trocar o método** |
| Partículas | Não | 1,03× (2.000) | Divulgação | Opcional |
| Luz volumétrica | Não | não medido | Divulgação | Fora por enquanto |
| Desfoque de movimento | Não | não medido | Só no vídeo | Depois |
| Correção de cor | Curva Neutral | 1,5× (com tabela de cor) | Divulgação | Manter a Neutral na aprovação |

*Medidas minhas numa Intel Iris Xe, a 900 × 1200, numa cena de teste fora do app. Valem como proporção, não como tempo da Prova real.

## 2. O que o 3D já faz hoje

A Prova roda no three.js 0.187 com o `WebGLRenderer`, sem nenhum efeito depois do desenho. Da lista pedida, já tem:

- **Tecido:** trama no tamanho real, mesclado que não se repete, rugas por tecido e brilho rasante (*sheen*) com a cor do fio.
- **Sombra:** luz principal com mapa de 2048 px, uma segunda luz no estúdio e escurecimento das dobras calculado por vértice.
- **Luz:** ambiente de estúdio gerado por código, com painéis em tons de cinza, e fundo com persiana ou folhagem.
- **Cor:** curva Neutral, feita para manter a cor do produto.

O brilho rasante segue o caminho certo. A documentação do Filament mostra que um material comum deixa o denim com aspecto rígido, quase plástico, e por isso usa um modelo próprio para tecido [[physically-based-rendering-in-filament]]. O modelo do three é da família *Charlie*, criada na Sony Imageworks [[production-friendly-microfacet-sheen-brdf]] [[threejs-r187-physical-material-shaders-geometric-roughness-sheen-specular-occlus]].

**O que ainda denuncia o 3D**, olhando a Prova na tela (numa versão um pouco anterior à atual):

- a sombra tem a mesma nitidez perto e longe do corpo;
- o pé, a barra e a cintura quase não escurecem no contato;
- a parede não conversa com o chão;
- a pele tem um brilho só e parece plástico.

O estudo anterior do projeto já pedia a sombra de contato, que não foi feita. Os outros pedidos principais dele, como o brilho por tecido e a oclusão nas dobras, foram.

Vale investir na aparência. Num experimento com sete tecidos planos, ela pesou mais que o movimento para reconhecer o tecido, menos nos casos de movimento muito característico, como a seda [[sackcloth-or-silk-the-impact-of-appearance-vs-dynamics]].

**Mas exagero engana.** Um estudo de 2026 com calças plissadas no CLO 3D achou diferenças entre o real e o virtual, e os leigos foram os mais levados por efeitos de superfície exagerados. Li só o resumo desse estudo [[15589250261449994]]. Para uma ferramenta de aprovação, isso pede efeito discreto.

## 3. Tecido: ruído procedural, mapa de normais e mapa de rugosidade

### Ruído procedural

- **O que já existe:** trama, mesclado, rugas e fundos do estúdio saem de ruído gerado por código, sem arquivo de terceiros.
- **Como aplicar:** usar o mesmo ruído para variar a rugosidade em manchas de poucos centímetros, com amplitude pequena. A mesma função pode quebrar a uniformidade da pele.
- **Custo:** a textura é gerada uma vez. Por quadro, é só uma leitura a mais.
- **Risco:** variação forte parece sujeira ou defeito do tecido.
- **Veredito:** manter e estender à rugosidade. Não trocar por textura escaneada.

### Mapa de normais

- **O que já existe:** o relevo da trama e o das rugas, somados no shader.
- **Como aplicar:** a soma atual usa inclinações. O método *Reoriented Normal Mapping* preserva melhor o detalhe ao combinar dois mapas, por cerca de 8 instruções [[blending-in-detail]]. Só compensa onde ruga forte e trama grossa se encontram, como no moletom e no jeans.
- **Custo:** poucas instruções por ponto. Não medi.
- **Risco:** o shader já é alterado em dois lugares, e cada mudança precisa do teste que avisa quando o three muda.
- **Veredito:** manter. A troca é um refinamento de baixa prioridade.

### Mapa de rugosidade

- **O que já existe:** um número por tecido, de 0,60 a 0,95. Não há mapa.
- **Como aplicar:** há dois ganhos.
  - *Fio e vão:* o alto do fio um pouco mais liso, o vão mais áspero.
  - *Distância:* ao afastar a câmera, o relevo da trama vira uma média e some, e o brilho fica mais concentrado do que deveria. A NVIDIA mostrou como recuperar isso: quanto mais as normais variam dentro do ponto, mais áspero ele deve ficar [[technical-brief]].
- **Detalhe do three:** ele já alarga a rugosidade pela curvatura da malha, mas não pelo mapa de normais [[threejs-r187-physical-material-shaders-geometric-roughness-sheen-specular-occlus]]. Como a trama é gerada por código, dá para calcular essa variação em cada nível de redução da textura e gravá-la no mapa. O princípio é o mesmo dos filtros de brilho usados em jogos, que somam a variância à rugosidade ao quadrado (alfa², e não ao número que o three recebe), com um teto [[improved-geometric-specular-antialiasing]].
- **Custo:** ficou dentro do ruído da medida (0,95 a 1,03×).
- **Risco:** o mapa só consegue baixar o número do tecido. Esse número passa a ser o máximo, e a média precisa voltar ao valor de hoje. Como nossos tecidos já são ásperos, o ganho será sutil na malha e no linho e maior nos mais lisos.
- **Veredito:** **fazer**.

**Há um complemento barato:** o `diffuseRoughness`, já presente nesta versão [[threejssrcmaterialsmeshphysicalmaterialjs-at-r187-mrdoobthreejs-github]]. Ele troca a difusão ideal por um modelo de superfície áspera que conserva energia [[journal-of-computer-graphics-techniques-vol-14-no-1-2025]]. No teste custou de 4% a 7%. Como muda a resposta da cor à luz, só deve entrar depois de comparar os 12 tecidos com e sem ele.

## 4. Luz: HDRI, oclusão de ambiente, sombras suaves e dispersão de luz

### HDRI

- **O que já existe:** um estúdio gerado por código, que faz o papel do HDRI (a foto de 360° usada como luz).
- **Como aplicar:** primeiro melhorar o gerado, com uma *softbox* grande, uma faixa lateral para o contorno e um chão mais claro. Um arquivo só entra se o gerado não bastar.
- **Cor:** o HDRI tem de ser neutro. A própria documentação da curva Neutral recomenda luz em tons de cinza para reproduzir a cor do produto [[pbr-neutral-tone-mapping]]. O `model-viewer`, do Google, usa por padrão um ambiente neutro e iluminado por igual, calibrado para ficar perto da cor original [[model-viewer-lighting-environment]].
- **Licença:** os HDRIs da Poly Haven são CC0, com uso comercial e sem crédito obrigatório. O site proíbe coleta automática, então o arquivo se baixa à mão e a origem vai para o documento de licenças [[license-poly-haven]].
- **Custo:** o three converte qualquer ambiente para o mesmo formato interno, então espero custo por quadro parecido. O que pesa é o download. Não medi.
- **Risco:** HDRI de pôr do sol ou de loja tinge o tecido.
- **Veredito:** melhorar o gerado. HDRI externo só em cinza e só no estúdio.

### Oclusão de ambiente

- **O que já existe:** escurecimento das dobras por vértice, só na roupa. Falta o contato entre peças, corpo e chão.
- **Como aplicar:** não ao vivo, só na imagem parada.
  - *Luz acumulada:* parte dos quadros pode pôr a luz espalhada numa cúpula, o que escurece os cantos sem efeito de tela. Isso é uma dedução minha do método das sombras acumuladas e precisa de teste.
  - *Plano B, o **N8AO**:* roda em WebGL, tem licença CC0, modo de meia resolução e acumulação com a câmera parada [[github-n8pythonn8ao-an-efficient-and-visually-pleasing-implementation-of-ssao-wi]].
- **Custo:** com o `GTAOPass` do three, medi 3,5× em tela cheia com 16 amostras e 2,1× em meia resolução com 8. O artigo original relata 0,5 ms num PS4 a 1080p, com uma implementação otimizada [[practical-realtime-strategies-for-accurate-indirect-occlusion]]. A versão do three nesta placa ficou muito longe disso.
- **Risco:** quatro.
  - A luz da cúpula tem de *substituir* parte da luz ambiente. Se for somada, clareia a cena e muda a cor.
  - **O `GTAOPass` sai do three na versão 188**, junto com os outros passes de oclusão para WebGL [[migration-guide-mrdoobthreejs-wiki-github]]. Construir sobre ele seria retrabalho.
  - Esse passe escurece a imagem final inteira, inclusive onde a luz bate direto [[threejsexamplesjsmpostprocessinggtaopassjs-at-r187-mrdoobthreejs-github]].
  - Ele se soma ao escurecimento das dobras que já existe.
- **Veredito:** **testar só na imagem parada**, na etapa 2. Ao vivo fica a versão por vértice.

**Um cuidado de cor:** em tecido claro, a luz rebate dentro da dobra e ela não fica cinza. O three passou a tratar isso na versão 188. Com oclusão de 0,5, o branco escurece para 0,9, e não para 0,5 [[meshstandardmaterial-use-multi-bounce-ambient-occlusion-by-mrdoob-pull-request-3]]. Nossa oclusão por vértice merece a mesma correção.

### Sombras suaves

- **O que já existe:** o filtro `PCFShadowMap`, com raio fixo. A borda é igualmente macia em toda parte [[threejssrcrenderersshadersshaderchunkshadowmap_pars_fragmentglsljs-at-r187-mrdoo]].
- **O que falta:** na luz real, a penumbra cresce com a distância entre o objeto e a sombra. É a conta do método PCSS [[percentage-closer-soft-shadows]].
- **Como aplicar:** em duas partes.
  - *Ao vivo, sombra de contato:* o three tem um exemplo pronto, que desenha a profundidade vista de baixo e a desfoca no chão [[threejsexampleswebgl_shadow_contacthtml-at-r187-mrdoobthreejs-github]]. Com a roupa parada, basta calcular uma vez.
  - *Parado, luz acumulada:* desenhar de 16 a 64 quadros com a luz sorteada dentro de um disco e a câmera deslocada menos de um pixel, e tirar a média. A ideia já é usada em bibliotecas do three para sombras de chão [[progressive-shadows-a-vanilla-js-implementation-of-r3f-accumulativeshadows-showc]]. A diferença é acumular a imagem inteira, o que também suaviza a sombra sobre a roupa.
- **Custo:** 143 ms com 16 quadros, 283 ms com 32 e 534 ms com 64. Com 32 quadros, que é o padrão que sugiro, o kit de três fotos ficaria em 0,9 s. Nos tecidos com `transmission`, a estimativa sobe para cerca de 2 s, e com 64 quadros passaria de 3 s. A sombra de contato não foi medida.
- **Risco:** a média precisa ser feita antes da curva de cor, em ponto flutuante. Assim, a cor média de um retalho de tecido mudou só cerca de 0,1% entre 1 e 32 quadros. Testei uma cor só, então os outros tecidos ainda precisam de conferência. Ao vivo, a soma tem de recomeçar quando a câmera ou a roupa se mexe.
- **Veredito:** **fazer primeiro**. É a maior diferença visual, e a cor se manteve no teste.

### Dispersão de luz

- **O que já existe:** `transmission` na viscose (0,2), no linho (0,3) e no chiffon (0,6). A pele não tem nada.
- **O problema:** esse recurso mostra o que está atrás da roupa na tela. Ele não deixa a luz de trás acender o tecido, que é o que se vê numa saia de linho contra a janela.
- **Um defeito no código:** em `fabric-materials.ts`, a espessura do tecido é convertida de milímetro para metro, e o three a reduz de novo pela escala da cena. Ela fica mil vezes menor do que deveria, e a cor de absorção escolhida para cada tecido quase não aparece. Vi isso no código, sem comparar imagens. O efeito é pequeno, porque essas cores são quase brancas.
- **Como aplicar:** somar uma *transmissão difusa*, em que a luz que chega por trás sai espalhada pela frente, com a cor do tecido.
  - *No three:* com WebGL, isso entra pelo shader do tecido, que o projeto já altera.
  - *Referências:* é o que a extensão do glTF descreve para folhas e papel [[gltfextensions20khronoskhr_materials_diffuse_transmissionreadmemd-at-main-khrono]]. Um modelo de pesquisa da SIGGRAPH trata a transmissão como essencial nos tecidos finos, tanto pelos fios quanto pelos vãos. Ele roda em renderização offline, então serve de referência e não de receita [[a-realistic-surface-based-cloth-rendering-model-zhu-et-al-siggraph-2023]].
- **Pele:** a luz difusa que avança um pouco sobre a sombra, com tom quente, é a aproximação barata que o Filament usa em tecidos [[physically-based-rendering-in-filament]]. A mesma conta pode tirar o ar de plástico do corpo.
- **Custo:** a `transmission` de hoje levou o quadro a 2,2×. A transmissão difusa é uma conta por luz, e espero custo próximo de zero. Não medi.
- **Risco:** três.
  - *Corpo:* atrás do tecido, ele tem de bloquear a luz, senão a roupa inteira brilha.
  - *Cor:* a energia que atravessa sai da que reflete, então a cor precisa ser recalibrada.
  - *Chiffon:* ainda precisa da transparência para mostrar o corpo.
- **Veredito:** **trocar** na viscose e no linho; no chiffon, combinar as duas.

## 5. Cena: reflexo planar, partículas e luz volumétrica

### Reflexo planar

- **O que já existe:** nada. O chão é fosco, ou só recebe a sombra, no estúdio.
- **Como aplicar:** um piso de estúdio levemente polido, com reflexo fraco, desfocado e que some com a distância. O `Reflector` do three desenha a cena de novo por uma câmera espelhada [[threejs-r187-reflectorjs-source]]. Ele é um espelho puro. O desfoque precisa ser escrito, e o `MeshReflectorMaterial` serve de referência de parâmetros [[meshreflectormaterial-drei]].
- **Custo:** 1,2× a 512 px e 1,7× a 1024 px. No teste, o espelho entrou no lugar do chão com sombra, então os dois juntos devem custar mais.
- **Risco:** espelho nítido chama mais atenção que a roupa e aumenta o que se vê por baixo da saia.
- **Veredito:** opcional, como mais um piso do estúdio, desligado por padrão.

### Partículas

- **O que já existe:** nada solto no ar. A pedraria já usa pontos em tamanho real.
- **Como aplicar:** poeira fina na luz, com `Points` e tamanho que diminui com a distância [[threejssrcmaterialspointsmaterialjs-at-r187-mrdoobthreejs-github]]. O componente `Sparkles` mostra os controles que importam: quantidade, tamanho, velocidade e opacidade [[sparkles-drei]].
- **Custo:** 2.000 pontos ficaram em 1,03×.
- **Risco:** na captura, um ponto claro sobre o tecido parece defeito ou fiapo. Também é preciso parar com a opção de reduzir movimento.
- **Veredito:** opcional e só para divulgação, nunca na aprovação. Aqui as fontes são só documentação.

### Luz volumétrica

- **O que já existe:** a persiana e a folhagem no fundo, que já sugerem a janela.
- **Como aplicar:** se um dia fizer falta, há dois caminhos.
  - *Falso:* faixas claras e transparentes pintadas entre a janela e o corpo.
  - *Verdadeiro:* o `three-good-godrays`, que calcula a luz pelo mapa de sombra em 60 passos por padrão [[readmemd]] e tem licença que permite uso comercial [[three-good-godrays-0122-license]].
- **Custo:** não medi. Um tutorial de referência baixou de 250 para 50 passos com ruído, para caber no tempo do quadro [[on-shaping-light-volumetric-lighting-with-post-processing-and-raymarching-maxime]].
- **Risco:** a névoa clareia e tira contraste do tecido, justamente o que a cliente precisa ver. A biblioteca também exige outro sistema de efeitos, o `postprocessing`.
- **Veredito:** fora por enquanto. Para uma peça de divulgação, começar pelo falso.

## 6. Câmera e acabamento: desfoque de movimento e correção de cor

### Desfoque de movimento

- **O que já existe:** nada. O vídeo 360° e os movimentos saem com quadros nítidos.
- **Como aplicar:** só no arquivo de vídeo. Em cada quadro, somar algumas posições intermediárias do giro ou do movimento, com o mesmo acumulador das fotos. Na versão instalada do three, o `MotionBlur` pronto só existe para o `WebGPURenderer`.
- **Custo:** depende do método.
  - *Somar posições:* por extrapolação das medidas, 8 posições por quadro dão perto de 70 ms, ou uns 21 s de cálculo para 10 s de vídeo a 30 quadros.
  - *Filtro em tempo real:* é mais leve. Um artigo de 2013 relata cerca de 3 ms a 720p numa GTX 480 [[a-fast-and-stable-feature-aware-motion-blur-filter]], e um autor mediu 0,49 ms numa GTX 1660 Ti a 1080p [[notes-on-motion-blur-rendering-blog]]. Não achei medida de nenhum dos dois em WebGL.
- **Risco:** hoje a gravação é em tempo real. Somar posições exige gerar o vídeo quadro a quadro, por outro caminho. E desfocar o tecido esconde o caimento.
- **Veredito:** depois das fotos, e fraco. Nunca com a pessoa girando a roupa na tela.

### Correção de cor

- **O que já existe:** a curva Neutral. Ela preserva a cor na faixa de 0,08 a 0,8 (linear), sem mudar o matiz [[tonemappingpbr_neutralreadmemd-at-main-khronosgrouptonemapping-github]].
- **Como aplicar:** na aprovação, só acertar exposição e branco pela luz. Para divulgação, um acabamento com contraste e temperatura, guardado como tabela de cor (LUT). A LUT comum espera a cor já pronta para a tela, então entra depois da conversão final feita pelo `OutputPass` [[threejs-r187-lutpassjs-source]] [[threejs-r187-outputpassjs-source]].
- **Custo:** 1,5×, já com a base de efeitos.
- **Risco:** qualquer tabela muda a cor aprovada. Preto profundo e cores muito saturadas já ficam fora da faixa exata da Neutral, e merecem conferência à parte.
- **Veredito:** **manter a Neutral** na aprovação. Não trocar por ACES ou AgX, que perdem saturação [[pbr-neutral-tone-mapping]]. O acabamento de cor fica restrito às imagens de divulgação, com aviso.

## 7. A base: como encaixar o pós-processamento

**Recomendo não ligar nenhum efeito de tela ao vivo agora.** O acumulador para imagem parada resolve o que mais falta e não pesa enquanto a pessoa mexe na roupa. Ele teria quatro passos:

1. Desenhar a cena num alvo de meia precisão (*half-float*) com suavização de bordas.
2. Somar os quadros, com a luz e a câmera deslocadas.
3. Tirar a média.
4. Aplicar a Neutral e a conversão para a tela uma vez, no fim.

**Atenção ao fundo.** Hoje o three não aplica a curva de cor ao fundo do estúdio. No caminho novo ela pega a tela inteira [[threejssrcrendererswebglwebgloutputjs-at-r187-mrdoobthreejs-github]], então a parede e a cor de limpeza mudam se não forem compensadas.

Se um efeito ao vivo for aprovado depois, o próprio renderizador do three 0.187 aceita efeitos por `setEffects`, sem montar um `EffectComposer` [[threejssrcrendererswebglwebgloutputjs-at-r187-mrdoobthreejs-github]]. A LUT é a exceção, pela ordem da cor.

**Ficar no `WebGLRenderer`.** O `WebGPURenderer` traz efeitos prontos, mas o manual do three ainda o chama de experimental, e ele não aceita `onBeforeCompile` [[threejs-r187-manual-webgpurenderer-source-page]]. A trama, as rugas, as costuras e a estampa da Prova dependem disso e teriam de ser reescritas.

**A versão 188 do three pede cuidado.** Além dos passes de oclusão, ela remove o `ProgressiveLightMap` e muda um pouco os materiais ásperos sob luz ambiente [[migration-guide-mrdoobthreejs-wiki-github]]. O acumulador próprio não depende de nada disso. A atualização deve vir separada, com fotos de antes e depois.

### As medidas

| Variante | Tempo extra | Vezes a base |
|---|---|---|
| Base | 7,0 a 7,8 ms no total | 1 |
| Base para efeitos (*half-float*) | 1,2 a 1,4 ms | 1,18 |
| Mapa de rugosidade | dentro do ruído | 0,95 a 1,03 |
| `diffuseRoughness` | 0,3 a 0,5 ms | 1,04 a 1,07 |
| `transmission` 0,3 | 7,5 a 9,4 ms | 2,2 |
| `GTAOPass`, 16 amostras, tela cheia | 17,5 a 19,3 ms | 3,5 |
| `GTAOPass`, 8 amostras, meia resolução | 9,1 ms | 2,1 |
| LUT, com a base de efeitos | 3,3 a 3,9 ms | 1,5 |
| Reflexo de 512 px | 1,4 a 1,9 ms | 1,2 |
| Reflexo de 1024 px | 4,9 ms | 1,7 |
| 2.000 partículas | 0,2 a 0,3 ms | 1,03 |

São medianas numa única máquina, com uma saia de 86 mil triângulos e um corpo simplificado. A simulação do tecido não rodava junto. Uma placa dedicada ou um celular podem dar proporções diferentes.

## 8. Ordem de aplicação e como conferir

| Etapa | O que entra | Pronto quando |
|---|---|---|
| **1. Foto de estúdio** | Acumulador nas capturas e no kit, só na vista Tecido; sombra de contato no chão, também só nela | Num retalho iluminado, sem sombra nem dobra, a cor varia no máximo 0,5% contra a captura de hoje, e o kit sai em até 3 s |
| **2. Roupa parada** | O mesmo acumulador na tela, quando a simulação pausa ou no Acabado; some ao mexer. Teste da oclusão pela cúpula, com o N8AO de reserva | Girar a câmera continua tão fluido quanto hoje, e a barra e a cintura escurecem no contato sem mudar o retalho iluminado |
| **3. Tecido** | Mapa de rugosidade, variação por ruído e teste do `diffuseRoughness` | Os 12 tecidos lado a lado, de perto e de longe, sem cintilar e sem mudar de cor |
| **4. Tecido fino e pele** | Correção da espessura em `fabric-materials.ts`; transmissão difusa na viscose e no linho; luz difusa na pele | A luz por trás acende a saia, mas não onde o corpo bloqueia |
| **5. Estúdio** | Ambiente gerado melhor e ligação entre parede e chão; piso polido opcional | As vistas de medida continuam idênticas |
| **6. Divulgação** | Vídeo com desfoque leve, acabamento de cor, poeira | Nada disso aparece em captura, kit ou link de aprovação |

Os limites de 0,5% e 3 s são propostas minhas, com folga sobre o que medi.

**A etapa 1 vem antes porque melhora o que a cliente recebe sem mexer no material.** Se algo der errado, a captura antiga continua disponível.

Em todas as etapas, conferir:

- **Cor:** o mesmo retalho nos 12 tecidos, mais branco, preto e um vermelho saturado, antes e depois.
- **Vistas de medida:** Pressão, Folga, Fio e Grade iguais ponto a ponto.
- **Velocidade:** na Prova real, com a simulação rodando, neste notebook e em pelo menos um celular comum.
- **Olho de quem entende:** comparar com a foto de uma peça real, no mesmo tecido e com luz parecida. Nenhuma fonte que li isola quanto a rugosidade ou a sombra pesam para uma modelista, então essa comparação decide.

**O que mudaria esta ordem:** se a foto acumulada não parecer claramente melhor que a atual numa comparação lado a lado, a etapa 3 passa para a frente. E se a cena real num celular já estiver no limite, a etapa 2 fica só no computador.
