# Benchmark da Prova (gerado por `npm run bench -w @alinhavo/cloth`)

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
