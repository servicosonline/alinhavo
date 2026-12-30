# 13 · Medida do resolvedor da Prova (Onda 0)

**Status (15/12/2026):** medida feita, decisão abaixo. Números de um notebook só; refazer num aparelho mais fraco antes de prometer tempo ao cliente.

Pergunta da Onda 0 (relatório `research/notes/final_report_prova-3d-tecido-realista-bb470c.md`, §3.2, §8 e §9.2): com que malha, quantas iterações e qual resolvedor o botão **Acabar** (Onda 2) roda 6 s de simulação, quanto tempo leva, e se passa do gatilho de ~3 min.

## Como medir de novo

`npm run bench -w @alinhavo/cloth` (fora do CI; ~2 h para a grade inteira). Filtros: `BENCH_CASOS=calca,saia,disco`, `BENCH_MALHAS=30,20,15,10`, `BENCH_ITERACOES=2,4,8`, `BENCH_SOLVERS=xpbd,xpbd-lambda,…`, `BENCH_SEGUNDOS=6`. Um JSON por caso em `packages/cloth/bench/resultados/` (fora do git) e a tabela em `packages/cloth/bench/tabela.md`. Código em `packages/cloth/src/benchmark/`.

- **Roupas:** montadas como no Worker (`garmentAtSize`, `meshPiece` com espelho, `placeGarment`, costura 2 s, chão), corpo padrão, em pé, 6 s, quadros de 1/60 s com 20 subpassos.
  - **Calça** de teste (`calca()` de `test-garments.ts`) em **sarja**, de salto 8 cm.
  - **Saia** em **viscose**: a `saia()` de teste estreitada na cintura e no quadril (`saiaVestida` em `benchmark/cases.ts`). A original tem 84 cm de cintura num corpo de 72 cm (foi feita para passar por cima da calça) e cai em todas as malhas.
- **Segura** = o alto da roupa acima do quadril e a menos de 10 cm abaixo da cintura do corpo. "Mexeu no último 0,5 s" diz se assentou.
- **Disco de caimento** como em `docs/10-calibracao-tecidos.md` (`discDrape`).
- **Máquina:** notebook Intel i5-1235U (série U, GPU integrada), um núcleo (a simulação não usa threads), Node 24, carregador ligado. É o "notebook comum" do relatório, talvez um pouco melhor que o de muitas confecções.
- **Tempo:** compare velocidade só dentro da mesma rodada. As linhas de 10 mm, de `xpbd-lambda` e de `xpbd-ordenado` saíram de uma rodada só, em sequência, com o navegador fechado. As de `xpbd` e `xpbd-chebyshev` a 30/20/15 mm saíram antes e podem ter disputado a CPU com outro trabalho.

## Resolvedores testados (contrato `Solver`, `packages/cloth/src/solver.ts`)

- **`xpbd`** (padrão): o de hoje, igual número a número ao de antes da mudança.
  - O refatoramento não deixou a Prévia mais lenta: 20 mm × 4 leva 56 s por 6 s, contra ~70 s medidos antes no relatório.
- **`xpbd-ordenado`**: Gauss-Seidel de cima para baixo, alternando o sentido. **Nenhum ganho** de convergência: segura e estica igual ao `xpbd`. A diferença de velocidade não é conclusiva.
- **`xpbd-chebyshev`**: aceleração de Chebyshev (Wang 2015), ρ = 0,6. Com ρ = 0,9 a calça desabou até o chão.
  - **Ganho pequeno**: com 2 iterações segura onde o `xpbd` não segura (calça e saia a 15 mm).
  - **Mas instável:** a 10 mm × 4 a calça ainda andava 8 mm no último meio segundo.
- **`xpbd-lambda`**: o XPBD do livro (Macklin et al. 2016), com o multiplicador λ guardado durante o subpasso.

### O achado que muda a conta: no `xpbd` de hoje, iteração endurece o tecido

O `xpbd` de hoje zera o λ a cada iteração, sem acumular. Por isso cada iteração a mais deixa o tecido mais duro, e ele tende a rígido.

- Na tira de malha de `solver.test.ts`, a barriga cai 10,8 → 5,2 → 2,6 → 1,3 → 0,6 mm com 1, 2, 4, 8 e 16 iterações.
- Com o λ guardado, ela converge: 10,8 → 6,9 → 5,2 → 4,9 → 4,8 mm.

No disco, a viscose:

| Resolvedor | 30 mm × 2 | 30 mm × 8 | 10 mm × 8 |
|---|---|---|---|
| `xpbd` | 0,13 | 0,61 | 0,81 (vira tecido armado) |
| `xpbd-lambda` | 0,01 a 0,02 em qualquer número de iterações | | ~0,35 a 15 e a 10 mm |

Consequências:

1. **Os 12 tecidos não têm amostra medida** (`calibration/medidas.json` está vazio): são estimativas de valores físicos (comprimento de flexão de Peirce, gramatura, complacência). Nada foi ajustado em 30 × 2.
   - No `xpbd`, o mesmo tecido muda com a malha e as iterações: a viscose vai de 0,13 (30 × 2) a 0,81 (10 × 8). **O Acabamento não pode usar o `xpbd` mais fino sem um segundo jogo de valores.**
2. Com o `xpbd-lambda`, o número de iterações vira só qualidade e tempo, sem mudar o tecido. A malha também converge a partir de 15 mm:
   - viscose 0,36 a 15 mm contra 0,33 a 10 mm;
   - sarja 0,85 a 15 mm contra 0,86 a 10 mm.

   Calibrado nele, o tecido fica igual em qualquer malha a partir de 15 mm e em qualquer número de iterações. No `xpbd`, a calibração vale para uma combinação só.
3. **O `xpbd-lambda` é o mais mole, e é ele que respeita o tecido declarado** (conferido na régua, 15/12/2026):
   - a régua da bancada (`cantileverDrop`) prende só a ponta de trás, e a parte sobre a mesa levanta com o peso do balanço. Com a tira presa sobre a mesa inteira, como no aparelho da ASTM D1388, a fórmula de Peirce devolve **92 a 96% do comprimento de flexão declarado** a 15 e a 10 mm (sarja, c = 38 e 75 mm), igual com 8, 16, 32 ou 64 iterações. Solta, devolve ~82%. (Desde 30/12/2026 a régua da bancada prende a tira até a borda; ver `docs/10`);
   - a energia da flexão num cilindro dá 95 a 101% da da placa contínua a 15 mm, nas duas direções (folha de 300 mm);
   - o `xpbd` a 30 × 2 acerta a régua solta (c = 75 → 76) só porque o endurecimento compensa a tira que levanta.

   Logo, **os 12 tecidos servem no Acabamento como estão**, sem um segundo jogo de valores: o que o `xpbd-lambda` mostra é o tecido declarado. Na roupa ele segura pior que o `xpbd` (a saia escorrega a 15 × 4 e a 10 × 8), porque o esticamento declarado é mais mole que o tecido plano real (`docs/10`, item 2: quem segura é o `maxStretch`). A 15 × 8 calça e saia seguram.

## Tabela completa

Máquina: 12th Gen Intel(R) Core(TM) i5-1235U (12 núcleos)

## Roupas (6 s simulados, quadros de 1/60 s, 20 subpassos)

| Roupa | Resolvedor | Malha | Iterações | Vértices | ms/quadro | s para 6 s | Alto − cintura (mm) | Alto − quadril (mm) | Segura | Mexeu no último 0,5 s (mm) | Esticamento médio / p98 (%) | Costura aberta (mm) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| calca | xpbd | 30 | 2 | 1365 | 30 | 11 | -59 | 139 | sim | 0 | 0,72 / 3,15 | 0.0 |
| calca | xpbd | 30 | 4 | 1365 | 63 | 23 | -62 | 136 | sim | 0 | 0,70 / 3,17 | 0.1 |
| calca | xpbd | 30 | 8 | 1365 | 109 | 39 | -65 | 133 | sim | 0 | 0,69 / 3,44 | 0.1 |
| calca | xpbd | 20 | 2 | 2984 | 79 | 28 | -89 | 109 | sim | 0 | 0,88 / 4,11 | 0.1 |
| calca | xpbd | 20 | 4 | 2984 | 155 | 56 | -58 | 140 | sim | 0 | 0,76 / 3,15 | 0.2 |
| calca | xpbd | 20 | 8 | 2984 | 280 | 101 | -61 | 137 | sim | 0 | 0,75 / 3,38 | 0.2 |
| calca | xpbd | 15 | 2 | 5213 | 157 | 56 | -112 | 86 | **não** | 0 | 1,12 / 5,76 | 0.4 |
| calca | xpbd | 15 | 4 | 5213 | 231 | 83 | -69 | 129 | sim | 0 | 0,82 / 3,16 | 0.2 |
| calca | xpbd | 15 | 8 | 5213 | 462 | 166 | -59 | 139 | sim | 0 | 0,80 / 3,09 | 0.1 |
| calca | xpbd | 10 | 2 | 11523 | 261 | 94 | -757 | -559 | **não** | 10 | 1,59 / 5,03 | 3.0 |
| calca | xpbd | 10 | 4 | 11523 | 514 | 185 | -107 | 91 | **não** | 33 | 1,61 / 6,12 | 0.4 |
| calca | xpbd | 10 | 8 | 11523 | 827 | 298 | -62 | 136 | sim | 0 | 0,90 / 3,17 | 0.2 |
| calca | xpbd-chebyshev | 20 | 2 | 2984 | 87 | 31 | -74 | 124 | sim | 0 | 0,79 / 3,46 | 0.1 |
| calca | xpbd-chebyshev | 20 | 4 | 2984 | 155 | 56 | -59 | 139 | sim | 0 | 0,77 / 3,37 | 0.1 |
| calca | xpbd-chebyshev | 15 | 2 | 5213 | 165 | 60 | -92 | 106 | sim | 0 | 1,03 / 4,44 | 0.4 |
| calca | xpbd-chebyshev | 15 | 4 | 5213 | 232 | 83 | -61 | 137 | sim | 0 | 0,82 / 3,19 | 0.1 |
| calca | xpbd-chebyshev | 10 | 2 | 11523 | 282 | 101 | -130 | 68 | **não** | 1 | 1,47 / 7,46 | 0.4 |
| calca | xpbd-chebyshev | 10 | 4 | 11523 | 505 | 182 | -86 | 112 | sim | 8 | 1,16 / 4,36 | 0.2 |
| calca | xpbd-lambda | 30 | 2 | 1365 | 32 | 12 | -68 | 130 | sim | 0 | 0,64 / 3,17 | 0.0 |
| calca | xpbd-lambda | 30 | 4 | 1365 | 57 | 20 | -63 | 135 | sim | 0 | 0,63 / 3,14 | 0.0 |
| calca | xpbd-lambda | 30 | 8 | 1365 | 92 | 33 | -65 | 133 | sim | 0 | 0,67 / 3,25 | 0.0 |
| calca | xpbd-lambda | 20 | 2 | 2984 | 78 | 28 | -98 | 100 | sim | 0 | 0,88 / 4,70 | 0.1 |
| calca | xpbd-lambda | 20 | 4 | 2984 | 116 | 42 | -79 | 119 | sim | 0 | 0,65 / 3,56 | 0.1 |
| calca | xpbd-lambda | 20 | 8 | 2984 | 213 | 77 | -66 | 132 | sim | 0 | 0,61 / 3,21 | 0.1 |
| calca | xpbd-lambda | 15 | 2 | 5213 | 122 | 44 | -122 | 76 | **não** | 1 | 1,12 / 6,36 | 0.4 |
| calca | xpbd-lambda | 15 | 4 | 5213 | 219 | 79 | -92 | 106 | sim | 1 | 0,79 / 4,35 | 0.5 |
| calca | xpbd-lambda | 15 | 8 | 5213 | 368 | 132 | -71 | 127 | sim | 0 | 0,62 / 3,12 | 0.3 |
| calca | xpbd-lambda | 10 | 2 | 11523 | 277 | 100 | -886 | -688 | **não** | 0 | 1,56 / 5,35 | 3.6 |
| calca | xpbd-lambda | 10 | 4 | 11523 | 473 | 170 | -121 | 77 | **não** | 0 | 1,16 / 6,36 | 0.4 |
| calca | xpbd-lambda | 10 | 8 | 11523 | 837 | 301 | -95 | 103 | sim | 0 | 0,85 / 4,49 | 0.4 |
| calca | xpbd-ordenado | 20 | 2 | 2984 | 65 | 24 | -94 | 104 | sim | 0 | 0,83 / 4,17 | 0.1 |
| calca | xpbd-ordenado | 20 | 4 | 2984 | 113 | 41 | -62 | 136 | sim | 0 | 0,77 / 3,22 | 0.1 |
| calca | xpbd-ordenado | 15 | 2 | 5213 | 131 | 47 | -117 | 81 | **não** | 0 | 1,03 / 5,72 | 0.5 |
| calca | xpbd-ordenado | 15 | 4 | 5213 | 209 | 75 | -72 | 126 | sim | 0 | 0,80 / 3,28 | 0.2 |
| saia | xpbd | 30 | 2 | 782 | 23 | 8 | -81 | 117 | sim | 2 | 1,15 / 6,65 | 0.0 |
| saia | xpbd | 30 | 4 | 782 | 39 | 14 | -60 | 138 | sim | 2 | 0,72 / 4,75 | 0.0 |
| saia | xpbd | 30 | 8 | 782 | 61 | 22 | -45 | 153 | sim | 1 | 0,40 / 2,05 | 0.0 |
| saia | xpbd | 20 | 2 | 1718 | 56 | 20 | -101 | 97 | **não** | 5 | 1,46 / 8,38 | 0.0 |
| saia | xpbd | 20 | 4 | 1718 | 87 | 31 | -71 | 127 | sim | 2 | 0,98 / 6,32 | 0.0 |
| saia | xpbd | 20 | 8 | 1718 | 182 | 65 | -53 | 145 | sim | 0 | 0,57 / 3,56 | 0.0 |
| saia | xpbd | 15 | 2 | 3030 | 100 | 36 | -128 | 70 | **não** | 5 | 1,77 / 10,60 | 0.0 |
| saia | xpbd | 15 | 4 | 3030 | 155 | 56 | -84 | 114 | sim | 5 | 1,24 / 7,08 | 0.0 |
| saia | xpbd | 15 | 8 | 3030 | 244 | 88 | -61 | 137 | sim | 1 | 0,76 / 4,84 | 0.0 |
| saia | xpbd | 10 | 2 | 6758 | 166 | 60 | -930 | -732 | **não** | 0 | 1,21 / 3,87 | 0.0 |
| saia | xpbd | 10 | 4 | 6758 | 300 | 108 | -113 | 85 | **não** | 6 | 1,78 / 10,29 | 0.0 |
| saia | xpbd | 10 | 8 | 6758 | 516 | 186 | -76 | 122 | sim | 3 | 1,18 / 6,50 | 0.0 |
| saia | xpbd-chebyshev | 20 | 2 | 1718 | 57 | 20 | -88 | 110 | sim | 4 | 1,29 / 7,34 | 0.0 |
| saia | xpbd-chebyshev | 20 | 4 | 1718 | 105 | 38 | -64 | 134 | sim | 2 | 0,81 / 5,37 | 0.0 |
| saia | xpbd-chebyshev | 15 | 2 | 3030 | 99 | 36 | -106 | 92 | **não** | 4 | 1,56 / 8,90 | 0.0 |
| saia | xpbd-chebyshev | 15 | 4 | 3030 | 155 | 56 | -75 | 123 | sim | 3 | 1,07 / 6,48 | 0.0 |
| saia | xpbd-chebyshev | 10 | 2 | 6758 | 191 | 69 | -175 | 23 | **não** | 6 | 2,06 / 13,25 | 0.0 |
| saia | xpbd-chebyshev | 10 | 4 | 6758 | 320 | 115 | -96 | 102 | sim | 3 | 1,55 / 8,52 | 0.0 |
| saia | xpbd-lambda | 30 | 2 | 782 | 24 | 9 | -91 | 107 | sim | 2 | 1,32 / 7,60 | 0.0 |
| saia | xpbd-lambda | 30 | 4 | 782 | 34 | 12 | -80 | 118 | sim | 2 | 1,15 / 6,96 | 0.0 |
| saia | xpbd-lambda | 30 | 8 | 782 | 58 | 21 | -74 | 124 | sim | 3 | 1,05 / 6,43 | 0.0 |
| saia | xpbd-lambda | 20 | 2 | 1718 | 47 | 17 | -114 | 84 | **não** | 3 | 1,58 / 9,68 | 0.0 |
| saia | xpbd-lambda | 20 | 4 | 1718 | 78 | 28 | -95 | 103 | sim | 3 | 1,35 / 8,18 | 0.0 |
| saia | xpbd-lambda | 20 | 8 | 1718 | 131 | 47 | -85 | 113 | sim | 3 | 1,21 / 7,13 | 0.0 |
| saia | xpbd-lambda | 15 | 2 | 3030 | 78 | 28 | -150 | 48 | **não** | 5 | 1,80 / 12,14 | 0.0 |
| saia | xpbd-lambda | 15 | 4 | 3030 | 126 | 45 | -110 | 88 | **não** | 4 | 1,50 / 9,88 | 0.0 |
| saia | xpbd-lambda | 15 | 8 | 3030 | 232 | 83 | -95 | 103 | sim | 3 | 1,31 / 8,26 | 0.0 |
| saia | xpbd-lambda | 10 | 2 | 6758 | 154 | 55 | -934 | -736 | **não** | 0 | 1,22 / 4,16 | 0.0 |
| saia | xpbd-lambda | 10 | 4 | 6758 | 287 | 103 | -144 | 54 | **não** | 4 | 1,89 / 12,63 | 0.0 |
| saia | xpbd-lambda | 10 | 8 | 6758 | 519 | 187 | -109 | 89 | **não** | 4 | 1,54 / 10,13 | 0.0 |
| saia | xpbd-ordenado | 20 | 2 | 1718 | 45 | 16 | -104 | 94 | **não** | 4 | 1,42 / 8,91 | 0.0 |
| saia | xpbd-ordenado | 20 | 4 | 1718 | 76 | 27 | -74 | 124 | sim | 3 | 0,95 / 6,40 | 0.0 |
| saia | xpbd-ordenado | 15 | 2 | 3030 | 76 | 27 | -134 | 64 | **não** | 3 | 1,70 / 11,09 | 0.0 |
| saia | xpbd-ordenado | 15 | 4 | 3030 | 132 | 48 | -87 | 111 | sim | 3 | 1,18 / 7,06 | 0.0 |

## Disco de caimento (coeficiente: 1 = armado, 0 = cai reto)

| Tecido | Resolvedor | Malha | Iterações | Coeficiente | Assentou em (s) | Parede (s) |
|---|---|---|---|---|---|---|
| sarja | xpbd | 30 | 2 | 0,90 | 9,50 | 0.8 |
| sarja | xpbd | 30 | 4 | 0,96 | 7,00 | 1.4 |
| sarja | xpbd | 30 | 8 | 0,98 | 6,00 | 3.0 |
| sarja | xpbd | 20 | 2 | 0,92 | 8,00 | 1.8 |
| sarja | xpbd | 20 | 4 | 0,97 | 6,00 | 2.7 |
| sarja | xpbd | 20 | 8 | 0,99 | 3,50 | 2.6 |
| sarja | xpbd | 15 | 2 | 0,94 | 7,50 | 4.2 |
| sarja | xpbd | 15 | 4 | 0,98 | 5,00 | 3.4 |
| sarja | xpbd | 15 | 8 | 0,99 | 4,50 | 7.1 |
| sarja | xpbd | 10 | 2 | 0,93 | não assentou | 16.1 |
| sarja | xpbd | 10 | 4 | 0,97 | não assentou | 30.4 |
| sarja | xpbd | 10 | 8 | 0,98 | 6,00 | 18.0 |
| sarja | xpbd-lambda | 30 | 2 | 0,76 | 10,50 | 1.0 |
| sarja | xpbd-lambda | 30 | 4 | 0,77 | 8,50 | 1.3 |
| sarja | xpbd-lambda | 30 | 8 | 0,76 | 8,50 | 2.7 |
| sarja | xpbd-lambda | 20 | 2 | 0,82 | 9,00 | 1.7 |
| sarja | xpbd-lambda | 20 | 4 | 0,83 | 9,00 | 3.6 |
| sarja | xpbd-lambda | 20 | 8 | 0,84 | 9,50 | 7.1 |
| sarja | xpbd-lambda | 15 | 2 | 0,84 | 9,00 | 3.0 |
| sarja | xpbd-lambda | 15 | 4 | 0,85 | 8,00 | 5.3 |
| sarja | xpbd-lambda | 15 | 8 | 0,85 | 8,00 | 9.8 |
| sarja | xpbd-lambda | 10 | 2 | 0,86 | 9,00 | 7.3 |
| sarja | xpbd-lambda | 10 | 4 | 0,86 | 8,50 | 12.1 |
| sarja | xpbd-lambda | 10 | 8 | 0,87 | 7,50 | 22.2 |
| viscose | xpbd | 30 | 2 | 0,13 | 11,50 | 1.1 |
| viscose | xpbd | 30 | 4 | 0,36 | 12,50 | 3.3 |
| viscose | xpbd | 30 | 8 | 0,61 | 10,00 | 4.4 |
| viscose | xpbd | 20 | 2 | 0,34 | 10,00 | 2.2 |
| viscose | xpbd | 20 | 4 | 0,56 | 8,50 | 3.4 |
| viscose | xpbd | 20 | 8 | 0,75 | 7,00 | 6.9 |
| viscose | xpbd | 15 | 2 | 0,44 | 9,00 | 5.2 |
| viscose | xpbd | 15 | 4 | 0,62 | 9,50 | 6.5 |
| viscose | xpbd | 15 | 8 | 0,78 | 10,00 | 13.3 |
| viscose | xpbd | 10 | 2 | 0,47 | 11,50 | 10.1 |
| viscose | xpbd | 10 | 4 | 0,65 | 10,00 | 16.1 |
| viscose | xpbd | 10 | 8 | 0,81 | 11,00 | 32.6 |
| viscose | xpbd-lambda | 30 | 2 | 0,01 | 13,50 | 1.3 |
| viscose | xpbd-lambda | 30 | 4 | 0,02 | 12,00 | 2.0 |
| viscose | xpbd-lambda | 30 | 8 | 0,02 | 12,50 | 4.1 |
| viscose | xpbd-lambda | 20 | 2 | 0,23 | 11,50 | 2.6 |
| viscose | xpbd-lambda | 20 | 4 | 0,16 | 10,50 | 4.4 |
| viscose | xpbd-lambda | 20 | 8 | 0,19 | 11,00 | 8.9 |
| viscose | xpbd-lambda | 15 | 2 | 0,36 | 10,00 | 4.0 |
| viscose | xpbd-lambda | 15 | 4 | 0,37 | 10,50 | 7.4 |
| viscose | xpbd-lambda | 15 | 8 | 0,36 | 10,00 | 13.5 |
| viscose | xpbd-lambda | 10 | 2 | 0,31 | 11,50 | 10.4 |
| viscose | xpbd-lambda | 10 | 4 | 0,33 | 11,50 | 18.6 |
| viscose | xpbd-lambda | 10 | 8 | 0,34 | 11,50 | 36.0 |


## Leitura

- **30 mm × 2 (a Prévia de hoje)** segura as duas roupas em ~10 s por 6 s. Ela continua como está, com o `xpbd` e os tecidos calibrados nela.
- **A 10 mm, 2 iterações derrubam as duas roupas no chão** (a calça vai ~76 cm para baixo). Com 4, nenhuma segura, e a calça ainda andava 33 mm no último meio segundo: 6 s nem bastam para assentar. **Só com 8 as duas seguram, e a calça leva 298 s (5 min) neste notebook.**
- **15 mm** segura tudo com 4 iterações no `xpbd`: calça 83 s, saia 56 s. No `xpbd-lambda` precisa de 8: calça 132 s, saia 83 s.
  - No disco, 15 mm dá quase o mesmo que 10 mm nos dois resolvedores, com diferença de até 0,03.
- Esticamento p98 acima do limite do tecido (viscose 6%) nas saias com poucas iterações: o limite não é cumprido inteiro perto das costuras.

## Decisão

### 1. O gatilho de ~3 min dispara

O plano do relatório para o Acabamento era 10 mm nas zonas críticas (barra, joelho, cós, gancho, cava, decote), 20 mm no resto e ≥ 4 iterações. Ele não cabe em 3 min no notebook comum.

- A 10 mm só 8 iterações seguram, e a malha mais fina manda no número de iterações da roupa inteira.
- Estimativa do adaptativo, pela linha de 10 mm × 8 (827 ms ÷ 11 523 vértices ≈ **0,072 ms por vértice por quadro**):
  - Com 35% da área da calça a 10 mm: 0,35 × 11 523 + 0,65 × 2 984 ≈ 6 000 vértices.
  - Isso dá ≈ 430 ms por quadro × 360 quadros ≈ **155 s** neste notebook.
- Fatores que levam acima de 3 min:
  - um notebook 1,5× mais lento leva a ≈ 230 s;
  - um look de duas roupas dobra o tempo.
- 10 mm uniforme: 298 s.

**Pelo §9.2 do relatório, vale a bifurcação: WebGPU antecipado ou fila de processamento fora da Vercel.** É decisão do Paulo com o Diretor de TI (custo por cliente). Nada aqui a escolhe.

### 2. Proposta para a Onda 2, dentro do que dá para fazer em CPU

- **Malha uniforme de 15 mm, 8 iterações** (5 213 vértices na calça).
  - Neste notebook leva 132 s (`xpbd-lambda`) a 166 s (`xpbd`) por 6 s, perto de 3 min no limite e acima dele num aparelho mais fraco.
  - O adaptativo 10/20 mm não se paga pelo disco: 15 mm já fica a 0,03 do 10 mm. A barra (ver o que não foi medido) pode mudar isso.
- **Resolvedor `xpbd-lambda`, com os tecidos como estão** (ver o item 3 do achado: ele reproduz o comprimento de flexão declarado).
  - Quando houver amostra medida (Onda 3), o ajuste deve usar a régua com a tira presa sobre a mesa, como no aparelho; a de hoje, solta, puxa o comprimento para baixo uns 15%.
  - Se alguma roupa não segurar a 15 × 8, a saída é o `xpbd` a 15 × 8 com um segundo jogo de valores (166 s).
- **Onde roda:** o Acabamento roda no Worker, com progresso e cancelar, e a Prévia continua ao vivo.
  - Antes de prometer tempo, medir num notebook mais fraco e num Android.
  - Se passar de 3 min, entra a bifurcação do item 1.

### 3. Pré-requisito: o gerador de malha

- Antes de qualquer malha abaixo de 15 mm, o `meshPiece` precisa ser consertado. **(Feito na Fase 13.2: a triangulação exata de `triangulate-exact.ts` cobre o que o Constrainautor recusa.)**
  - A 12 mm e a 8 mm, a peça `costas` da calça quebra no Constrainautor ("Infinite loop: no further intersect after non-convex").
  - A 10 mm a `frente~par` quebrava. Foi resolvido refazendo com a borda deslocada em passos maiores (`TRIANGULATION_NUDGES` em `mesh.ts`).
- A malha adaptativa depende disso.

## Onda 2, primeira parte: o botão Acabar (15/12/2026)

Feito com a proposta do item 2: malha uniforme de 15 mm, 8 iterações, `xpbd-lambda`, 6 s simulados, os 12 tecidos como estão. Roda num segundo Worker; a Prévia pausa enquanto isso. Como funciona na tela: `CLAUDE.md`, bullet "Acabamento".

Medido no navegador deste notebook, no `/experimentar` (manequim, tamanho M, qualidade alta):

| Roupa | Tecido | Tempo do Acabar | Segura? |
|---|---|---|---|
| Calça de exemplo | Sarja | 1 min 58 s | sim, sem costura aberta (vão < 5 mm) |
| Saia-base | Viscose | 1 min 10 s | sim, na cintura |

A sarja no Acabado cai mais reta e armada, com dobras verticais na perna; na Prévia ela fica mais cheia e franze na barra. Capturas na pasta de notas da sessão (`onda2-*`).

Fora desta parte (continuam na Onda 2):

- malha adaptativa (10 mm nas zonas de dobra);
- rugas por compressão na Prévia;
- movimento gravado no Acabado (o movimento roda na Prévia);
- medir as ondas da barra (o teste do §9.2 do relatório);
- tempo num notebook mais fraco e no Android;
- look de duas roupas no Acabar.

## O que não foi medido

- **A barra "em bloco"** (teste do §9.2): o benchmark não mede ondas na barra. Os números dizem que segura e assenta, não se as ondas de 4 a 8 cm aparecem. Medir na Onda 2, com captura.
- Android, GPU integrada no navegador (o benchmark roda no Node), memória.
- Colisão da roupa com ela mesma e looks de duas roupas no Acabamento.
- Moletom sobre chiffon (razão de massa alta, a fraqueza do XPBD apontada no §9.2).
- Calça do conjunto do app: o colapso descrito em `docs/10` não se reproduz com a calça de teste de salto (ela segura a 30 × 2).
