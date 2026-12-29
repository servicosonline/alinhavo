# Medidas próprias (28/12/2026)
Intel Iris Xe (notebook do Paulo), three 0.187, WebGLRenderer, Chromium do app, 900×1200, tempo de GPU por EXT_disjoint_timer_query_webgl2,
variantes intercaladas, mediana de 20 a 30 rodadas. Cena de teste sintética (saia de 86 mil triângulos, corpo de cápsulas, duas sombras 2048+1024,
ambiente PMREM), FORA do app: a simulação da Prova não roda junto. Valem as proporções, não os ms absolutos.

| Variante | extra sobre a base (ms) | vezes a base |
|---|---|---|
| base (sem pós) | 0 (7,0–7,8 ms) | 1 |
| outputBufferType HalfFloat (base do pós) | 1,2–1,4 | 1,18 |
| roughnessMap | −0,4 a 0,3 (ruído) | 0,95–1,03 |
| diffuseRoughness (EON) | 0,3–0,5 | 1,04–1,07 |
| transmission 0,3 na roupa | 7,5–9,4 | 2,2 |
| GTAOPass 16 amostras, tela cheia | 17,5–19,3 | 3,5 |
| GTAOPass 8 amostras, tela cheia | 15,6–17,2 | 3,0–3,2 |
| GTAOPass 8 amostras, meia resolução | 9,1 | 2,1 |
| UnrealBloom | 5,5–6,3 | 1,8 |
| LUTPass (inclui a base HalfFloat) | 3,3–3,9 | 1,5 |
| Reflector 512 (4 amostras) | 1,4–1,9 | 1,2 |
| Reflector 1024 | 4,9 | 1,7 |
| 2000 partículas (Points) | 0,2–0,3 | 1,03 |

Soma de quadros (luz principal num disco de 0,55 m + meio pixel de câmera), 900×1200: 16 = 143 ms, 32 = 283 ms, 64 = 534 ms (relógio, CPU+GPU, inclui a cópia).
Penumbra que cresce com a distância e silhueta lisa (olho). Cor conferida em ponto flutuante, linear: média do retalho de tecido em 1 quadro [0,48275 0,09568 0,06798] e em 32 quadros [0,4822 0,09556 0,06789], cerca de 0,1% de diferença.
Prova real em http://localhost:3000/experimentar/prova (worktree fase-19-a, versão um pouco anterior): 29 quadros/s em 627×606, com a simulação rodando, painel do navegador em segundo plano.

# Achados no código do three 0.187
- WebGLRenderer({outputBufferType: HalfFloatType}) + setEffects([...]): cena em alvo com 4 amostras (antialias), efeitos em HalfFloat, tone mapping e sRGB no fim (WebGLOutput.js). Dispensa EffectComposer e OutputPass.
- Cuidado: WebGLBackground põe toneMapped=false no fundo sRGB; com WebGLOutput o tone mapping é da tela toda, então o fundo do estúdio e a cor de limpeza passam a sofrer o Neutral (tira até 0,04 linear e comprime acima de 0,76). Compensar a cor do fundo.
- PCFShadowMap: 5 amostras em disco de Vogel com ruído (cada uma 4 taps), raio FIXO shadow.radius × texel. Penumbra não cresce com a distância. PCFSoftShadowMap removido.
- lights_physical_fragment: soma à rugosidade só a variação da normal GEOMÉTRICA; o mapa de normais não entra.
- MeshPhysicalMaterial.diffuseRoughness / diffuseRoughnessMap (EON) existe em 0.187 (0 = Lambert).
- roughnessMap lê o canal G.
- transmission: desenha os objetos opacos de novo num alvo com ≥4 amostras e mipmaps; a luz direta por trás da roupa não entra na conta (só o que está atrás, na tela).
- GTAOPass desenha a cena de novo com MeshNormalMaterial (ignora o mapa de normais); esconde Points e Lines.
- Existem para WebGPU/TSL e não para WebGL: MotionBlur, GodraysNode, SSGINode, SSSNode, TRAANode.
