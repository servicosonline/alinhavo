# 20 · Plano: estampa no nível do BlankBuilder (Fase 17, proposta em 22/12/2026)

**Situação:** aprovado pelo Paulo em 22/12/2026, com as cinco decisões como propostas. A 17.1 está feita (branch `fase-17-1-estampa-no-tecido`), conferida na tela do `/experimentar`. A 17.2 está feita (branch `fase-17-2-estampa-ao-vivo`), junto com o arrastar, redimensionar e girar da 17.4, adiantados a pedido do Paulo no mesmo dia. A 17.3 está feita (branch `fase-17-3-molde-schema-9`). A 17.4 está feita (30/12/2026): fecha a primeira entrega. A próxima etapa é a 17.5.

Origem: os dois vídeos do BlankBuilder que o Paulo mandou em 22/12/2026 ([camiseta das serpentes](https://www.facebook.com/reel/2409485816122141) e [Urban Nature](https://www.facebook.com/reel/3917070945107056)). A parte do 3D (estúdio, tecido, bordas e costuras) já foi feita. A estampa tinha ficado para depois.

**O que se copia é o jeito de trabalhar**, não o código, os textos nem as artes deles. Os testes usam arte própria.

## Como eles colocam a estampa

**Visto nos vídeos:**

1. **Tela dividida.** Em cima, a camiseta em 3D. Embaixo, o molde plano com as peças **inteiras** (frente, costas, duas mangas, gola), na cor do tecido, cada uma com nome e medida.
2. **A arte é posta no molde plano.** A pessoa arrasta, puxa os cantos para mudar o tamanho e gira por uma alça no alto. A medida em cm aparece embaixo da arte. O 3D mostra o resultado.
3. **A arte que passa da borda é cortada pela peça.** A faixa da manga e a da barra são mais largas que a peça de propósito.
4. **"Place at" (posicionar em):** peito, logo no peito esquerdo, barra da frente, costas, nuca, manga direita, manga esquerda, etiqueta e etiqueta impressa.
5. **Transformação:** largura, altura, rotação, opacidade, girar 90° e alinhar.
6. **Camadas:** lista com miniatura, nome e olho para esconder. A camiseta das serpentes passa de dez.
7. **Imagem:** espelhar, inverter, cortar (com "tirar bordas vazias"), copiar, matiz, saturação, preencher com uma cor, meio-tom, vetorizar e ampliar. O painel mostra um saldo de créditos junto dos dois últimos.
8. **"Wrap over seams"** (passar por cima das costuras), que às vezes aparece desligado.
9. **No 3D, a arte parece impressa:** acompanha dobras, luz e trama.

**Deduzido, não confirmado:** que "Wrap over seams" continua a arte na peça vizinha, e que os créditos são de IA. O site deles não abriu nas tentativas feitas, então preço e regras não foram conferidos.

**A faixa na barra não depende de passar pela costura.** No vídeo há uma faixa na frente e outra nas costas, alinhadas à mão. O mais difícil da lista pode ficar para o fim.

## O que o Alinhavo já tem, e o que impede

A estampa existe (Acabamentos → + Estampa), presa a um ponto do molde, em mm, e aparece no editor, na Prova e no desenho técnico. Lido no código em `48c982b`:

| Ponto | Hoje | Consequência |
|---|---|---|
| **Aparência** | A estampa é uma malha solta 1,5 mm acima do tecido, com 10 × 10 divisões e material próprio (`decals.ts`, `decal-layer.ts`) | Parece adesivo: não tem a trama nem as rugas, e arte grande corta caminho nas dobras |
| **Borda** | O ponto fora da peça vai para a borda mais perto (`embedPoints`) | A faixa que passa da peça **amassa** na borda, em vez de ser cortada |
| **Colocar** | Números num formulário; o desenho no canvas não recebe clique (`finishes-layer.tsx`) | Não dá para arrastar nem puxar |
| **Peça inteira** | O editor mostra meia frente (dobra) e uma manga (par) | A pessoa não vê a arte inteira nem a outra manga |
| **Manga em par** | A cópia sai espelhada (`mapFinishShape`) | **Texto na outra manga sai ao contrário**, e não há como ter artes diferentes |
| **Ver no 3D** | Toda edição do molde monta a Prova de novo (`prova-side.tsx`, `prova-studio.tsx`) e descarta o Acabado, que leva uns 2 minutos | Mover a arte 1 cm custa uma simulação |
| **Nitidez** | Imagem reduzida a 512 px e cerca de 150 KB | Numa arte de 40 cm, uns 32 pontos por polegada: borra no zoom e não serve à estamparia |
| **Peso** | A imagem é gravada uma vez **por estampa** e em cada versão. O banco aceita 2 MB, mas o salvamento passa por uma Server Action, que o Next limita a 1 MB (sem `bodySizeLimit` no projeto) | Com umas cinco imagens perto do teto, o molde **já não salva** hoje |
| **Mapas** | O decalque aparece em todas as vistas | A arte cobre as cores de Pressão e Folga |

**A base ajuda.** A Prova já sabe o lugar de cada ponto da roupa no tecido, em mm, e já monta um mapa com todas as partes lado a lado (`garmentTrim`, usado nas costuras). A estampa usa a mesma ideia, com um arranjo próprio: o das costuras tem 4,1 m de largura, e numa folha de 4096 pontos daria 1 ponto por mm, pior que hoje.

## Decisões do Paulo (aprovadas em 22/12/2026, como propostas)

1. **Onde fica a imagem.** Em 15/11 você decidiu que o molde continua um arquivo só. **Proposta:** manter uma prévia de até 1024 px dentro do molde, guardada uma vez mesmo se usada em várias estampas, e guardar o **original** à parte, num espaço privado da organização. O molde continua abrindo sozinho, também no `/experimentar`. O original serve à estamparia. Com o limite da 17.3, cabem umas oito artes **diferentes** no teto por molde; repetir a mesma arte não conta.
2. **Tamanho da arte na grade.** **Proposta:** a mesma medida em cm em todos os tamanhos, como hoje, mudando só a posição com a gradação. Medida por tamanho fica para depois, se um cliente pedir.
3. **Mangas em par.** **Proposta:** arte nova sai nas duas mangas **sem espelhar**, para o texto ficar legível, com as opções "espelhar na outra", "só na esquerda" e "só na direita". Estampas já salvas continuam espelhadas, como a pessoa as viu.
4. **O que fica fora da primeira entrega.** **Proposta:** passar por cima da costura, meio-tom, vetorizar e ampliar por IA. Os dois últimos têm custo por uso e precisam do Diretor de TI antes. A primeira entrega é da 17.1 à 17.4.
5. **Em qual plano entra.** Hoje a estampa não tem bloqueio próprio. **Proposta:** continuar assim no lançamento; quem define é o Diretor Comercial.

---

## Onda 1 · A primeira entrega

### 17.1 Estampa impressa no tecido (Opus, grande)
Branch: `fase-17-1-estampa-no-tecido`. Sem mudar o molde nem o banco.

- Pintar as estampas numa **folha de arte** só com as partes que têm estampa, bem juntas. O Worker manda o contorno e a rotação de cada parte, e a tela monta a folha. Numa camiseta (frente, costas e mangas em cerca de 1,3 m), 4096 pontos dão uns 3 por mm, cerca de 80 por polegada (estimativa; medir).
- A folha precisa de um UV próprio na malha, porque muda quando outra parte ganha estampa. Isso não refaz a simulação.
- Cada estampa é desenhada **recortada pelo contorno da parte**, com uma pequena sobra para a borda não ficar clara. O espaço entre as partes na folha precisa caber essa sobra, também nas versões reduzidas da textura (mipmaps).
- `patchFabricShader` mistura a arte na cor do tecido **antes** da trama e do sulco da costura. Luz, sombra e rugas saem de graça.
- Só do lado de fora: pela gola não se pode ver a arte das costas impressa por dentro. As tiras da barra (`rim`) também leem a folha.
- Qualidade "leve" não usa esse shader: ganha um caminho simples, com folha menor.
- Em Pressão, Folga e Fio, a arte some.
- Vale na Prova, na grade, no look, no movimento, nas capturas, no kit e no vídeo.
- Bordado, etiqueta e pedraria continuam como decalque, porque têm volume.

**Testes:** arte dentro, passando da borda e fora da peça; peça na dobra; par; peça com o fio girado; arte de uma parte que não vaza na vizinha; shader falha com erro claro se o three mudar.

**Pronto quando:** na camiseta do `/experimentar`, uma faixa mais larga que a manga é cortada exatamente na costura e na barra; uma arte de 40 cm no peito mostra a trama por cima no zoom; um molde salvo antes abre com a estampa na mesma posição. Medir quadros por segundo antes e depois, em "alta" e "leve".

**Feito (22/12/2026).** Três diferenças do plano:

- O recorte é pelo **retângulo** da parte, com 16 mm de sobra e 12 mm vazios até a vizinha, e não pelo contorno. O corte exato na costura e na barra é o da própria malha. A tira da barra lê até uns 14 mm para lá do contorno, então uma sobra menor a deixaria sem arte.
- O Worker manda onde cada parte está na malha e o fio dela. O contorno não foi preciso.
- A folha só cresce até o dobro da nitidez das imagens. Com a prévia de hoje (512 px), arte grande não gasta os 4096 pontos.

Tempo por quadro na camiseta com quatro estampas (Intel Iris Xe, 627 × 606, mediana, medido com a placa sincronizada):

| Qualidade | Antes | Depois |
|---|---|---|
| Alta | 7,9 ms | 7,3 a 8,4 ms |
| Leve | 5,9 a 6,6 ms | 4,5 a 4,9 ms |

O painel usado no teste limita a tela a 30 quadros por segundo, antes e depois, por isso a comparação é em ms. A medida é anterior ao último ajuste do shader (o brilho do tecido tomar a cor da tinta, poucas contas por ponto, só em "alta"). Não foi medido em celular. A nitidez no zoom ainda é a da imagem de 512 px, que mudou na 17.3, assim como a manga em par sempre espelhada.

### 17.2 A arte muda no 3D sem costurar de novo (Opus, médio)
Branch: `fase-17-2-estampa-ao-vivo`.

- Separar o que muda a **roupa** do que muda só a **arte**. Trocar, mover ou apagar estampa refaz só a folha de arte.
- Vale na Prova ao lado do editor e na Prova. As capturas saem, porque mostram a arte antiga.
- Liberar o botão **Acabar na Prova ao lado**. Hoje ele não existe ali, porque cada edição o descartaria. Mudar a arte mantém o Acabado; mudar o molde continua descartando.
- A arte deixa de ir para o Worker, que hoje a recebe a cada montagem.

**Testes:** mudar estampa não manda `init` ao Worker; mudar um ponto do molde manda; o Acabado continua depois de mover a arte.

**Pronto quando:** com o Acabado na Prova ao lado, mudar a posição da arte pelo formulário a move no 3D, sem "Costurando…" e sem perder o Acabado.

### 17.3 Formato novo do molde: schema 9 (Opus, médio)
Branch: `fase-17-3-molde-schema-9`. **Mexe no banco:** uma migração para a trava de `pattern_versions.document`.

Todos os campos desta fase entram de uma vez:

- **No documento:** lista de imagens (`id`, prévia, tamanho original e caminho do original, se houver). A estampa e o bordado passam a apontar para o `id`.
- **Na estampa:** nome, escondida, opacidade, modo no par (decisão 3) e os ajustes de imagem da 17.6 (corte, espelho, matiz, saturação, cor única). A ordem da lista é a ordem das camadas.
- `migratePattern` junta imagens iguais e marca as estampas antigas de parte em par como espelhadas.
- Prévia de até 1024 px e, no máximo, os 200 mil caracteres de hoje por imagem.
- Imagem com transparência nunca vira JPEG, que deixaria o fundo preto. Isso pode acontecer hoje no navegador que não grava WebP, como o Safari. Nesse caso, reduz em PNG até caber.
- Subir o `bodySizeLimit` das Server Actions para 3 MB (confirmar o limite da Vercel), para o teto passar a ser o do banco. O editor avisa a partir de 1,6 MB, antes da recusa.
- Imagem sem uso sai do documento ao salvar.

**Testes:** migração a partir de cada schema; documento 8 e 9 aceitos no PGlite; `garmentAtSize` nos quatro modos do par; texto legível nas duas mangas.

**Pronto quando:** um molde com a mesma arte em quatro lugares pesa como um molde com uma, e uma versão antiga abre igual.

**Feito (29/12/2026).** O que vale saber antes da 17.4:

- O id da imagem sai do conteúdo dela. Assim duas versões antigas, convertidas cada uma por si, dão o mesmo id à mesma arte, e a comparação de versões não acusa troca onde não houve.
- A seleção do modo no par já entrou no painel de acabamentos ("No par"), só na estampa. O bordado do par continua espelhado, como antes.
- Nome, escondida, opacidade e ajustes de imagem existem no formato e são conferidos, mas **ainda não têm tela nem mudam o desenho**: ficam para a 17.4 e a 17.6. Inverter as cores, da 17.6, ainda não tem campo.
- A imagem sem uso sai a cada edição, não só ao salvar. O Desfazer guarda as imagens de cada passo.
- O limite da Vercel é 4,5 MB por pedido, então os 3 MB cabem.
- **A migração do banco precisa chegar antes do app.** Com o app novo e o banco antigo, salvar um molde é recusado. O jeito seguro são dois PRs: primeiro só a migração (ela aceita 1 a 9, então o app de hoje segue funcionando), depois o app.
- **Voltar o app para trás depois tem custo:** a versão anterior não abre molde já salvo no formato 9. Ela diz "A versão N deste molde não pôde ser lida. Nada foi alterado." e o molde continua inteiro no banco. Também apaga, ao abrir o editor, o rascunho automático que não sabe ler. Por isso, com defeito, o caminho é corrigir e publicar por cima; voltar só se ainda não houver versão salva no 9 (`select pattern_id, number, created_at from pattern_versions where document->>'schema' = '9'`); o primeiro molde salvo, mesmo sem estampa, já conta.
- **Aba do app antigo aberta na hora da publicação:** o que ela salvar é convertido no servidor. Se outra pessoa salvou o molde antes, ela lê "Outra pessoa salvou este molde enquanto você editava. Recarregue a página para ver a versão nova." Se o site novo não reconhecer o pedido dela, lê "Não deu para salvar: sem resposta do servidor. As alterações continuam na tela; tente de novo." No painel Versões, uma versão gravada no 9 pode aparecer como "Versão de documento desconhecida: 9.", sem deixar salvar. Recarregar a página resolve: o rascunho automático volta sozinho, e, se a versão mudou no meio do caminho, o editor pergunta antes. Isto foi lido no código, não visto numa aba de verdade.
- Conferido na tela (camiseta do `/experimentar`): arte legível nas duas mangas, "só na esquerda", troca de imagem com a roupa seguindo sem recosturar, Desfazer e Refazer. O salvamento no painel só foi conferido pelos testes do banco, sem login.

### 17.4 Modo Estampa (Opus para arrastar e converter; Sonnet nas telas; grande)
Branch: `fase-17-4-modo-estampa`. É a tela do vídeo.

- Chave **Molde | Estampa** no editor. Em Estampa, as peças aparecem **abertas e nas duas cópias**, na cor do tecido, com nome e medida. O molde não pode ser alterado ali.
- Pôr a arte: botão, soltar o arquivo sobre a peça ou colar com Ctrl+V.
- **(Feito com a 17.2, no quadro do molde de hoje.)** Arrastar, puxar os cantos (mantém a proporção), girar pela alça e mover pelas setas. A medida em cm acompanha. Cada gesto é um passo do Ctrl+Z.
- A arte aparece cortada pela peça; a parte de fora fica apagada enquanto está selecionada.
- **Posicionar em:** Peito, Logo no peito esquerdo, Barra da frente, Costas, Nuca, Manga direita e Manga esquerda. O botão só aparece se a peça existe, achada por `placement` e `edgeNames`. Medidas iniciais comuns, não norma, revistas com uma modelista.
- Em peça na dobra, a arte sempre se prende a um **ponto da dobra**. Assim a distância até o centro, em cm, é a mesma em todos os tamanhos, nas duas metades. Presa a um ponto da cava, a arte da metade espelhada andaria para o lado contrário na gradação.
- Durante o arrasto, o 3D usa uma folha menor; a nítida entra ao soltar.
- Alinhar na peça (esquerda, meio, direita, alto, baixo), guia no centro e girar 90°.
- **Camadas:** miniatura, nome, esconder, reordenar, copiar e apagar.
- "Copiar para as costas" na faixa da barra, na mesma altura a partir da barra.
- No celular: 3D em cima e molde embaixo, com o dedo.

**Testes:** posição na peça aberta vira ponto + deslocamento e volta igual, nas duas metades da dobra e na cópia do par; cada lugar pronto nos exemplos; peça que não aceita um lugar não o oferece; logo em cada metade da dobra em P, M e G.

**Pronto quando:** a camiseta do vídeo é refeita no `/experimentar`, com arte própria: arte na frente, outra nas costas, artes diferentes nas mangas e faixa na barra da frente e das costas. Nenhum número digitado, e o 3D acompanha o arrasto (meta: até 100 ms por atualização, medida na tela). A camiseta de exemplo não tem gola em peça separada, então a faixa da gola fica fora deste teste.

**Feito (30/12/2026).** O que vale saber:

- Foi num PR só: a conta e a tela dependem uma da outra, e a etapa não mexe no banco nem no formato do molde.
- **O 3D acompanha o arrasto:** 51 ms na mediana e 98 ms no pior de 60 movimentos, do ponteiro até a folha da arte chegar à placa de vídeo (Iris Xe, versão de produção, seis artes na camiseta, na Prévia). Com o Acabado na tela, 51 ms na mediana e 68 em 9 de cada 10, com um pico isolado de 668 ms logo depois do cálculo, com o computador ainda cheio. O Acabado continua na tela depois de arrastar, desfazer, esconder, reordenar, copiar, apagar e trocar de modo.
- **As medidas dos lugares prontos são comuns, não norma, e ainda faltam ser revistas com uma modelista.** Estão em `PRINT_PLACE_MM` (`packages/geometry/src/print-places.ts`): peito até 28 × 36 cm, a 7 cm do decote; costas até 30 × 40, a 10 cm; nuca 7 × 7, a 3 cm; logo 9 × 9, com o centro 19 cm abaixo do ombro e 10 cm para o lado; faixa de até 12 cm de altura, a 3 cm da barra; manga 9 × 9, com o centro 14 cm abaixo do alto da cabeça.
- **A arte tem a mesma medida em todos os tamanhos.** A faixa da barra, por isso, já nasce na largura do maior tamanho, e a peça corta o que sobra nos menores.
- A arte já salva só troca de ponto quando alguém mexe nela. Abrir um molde antigo não muda nada.
- Só a estampa se mexe ali. Bordado e etiqueta aparecem de leve: mexer neles recostura a Prova, então continuam no Molde.
- Com a Estampa aberta, o Desfazer não passa por cima de uma mudança do molde (a tela avisa), e um ajuste vindo da Prova ou de um pedido volta para o Molde antes de entrar.
- Não conferido: aparelho de verdade (o toque foi testado num celular simulado) e o salvamento no painel com login.

## Onda 2 · Para produzir

### 17.5 Original guardado para a estamparia (Opus, médio; decisão 1)
Branch: `fase-17-5-arte-original`. **Mexe no banco.**

- Bucket privado `estampas`, por organização e molde. PNG, JPEG ou WebP, até 10 MB. Mesmas regras de acesso do molde, com testes.
- O original não é apagado enquanto o molde existir, porque uma versão antiga pode usá-lo.
- Aviso de nitidez pela medida escolhida: "Esta arte tem 90 pontos por polegada em 40 cm; para estampar, o comum é 150 ou mais". Confirmar o número com uma estamparia.
- O Diretor de TI estima o espaço por cliente antes de publicar.

**Pronto quando:** o arquivo baixado é idêntico ao enviado, e outra organização não consegue abri-lo.

### 17.6 Ajustes de imagem (Sonnet, médio)
Branch: `fase-17-6-ajustes-de-imagem`.

- Cortar, tirar bordas vazias, espelhar, inverter cores, matiz, saturação, opacidade e cor única com conta-gotas.
- Tudo no navegador e reversível: o molde guarda o ajuste, não uma imagem nova.
- Se a arte vem com fundo branco sólido, oferecer "tirar o fundo branco".

**Pronto quando:** "Voltar ao original" devolve a imagem intacta, e o editor, o 3D e a ficha mostram a mesma cor.

### 17.7 Estampa na ficha técnica (Sonnet, médio)
Branch: `fase-17-7-estampa-na-ficha`. É o que o BlankBuilder não mostrou nos vídeos, e o que importa para quem produz.

- Uma linha por estampa: peça, lado, largura × altura em cm, distância até o decote ou a barra e até o centro, e miniatura.
- Na tela, no PDF e no `.xlsx`, com o arquivo original para baixar.
- A imagem também no desenho técnico, no lugar do retângulo.
- Aviso quando a arte passa da borda: a peça precisa ser estampada **antes** de costurar.

**Pronto quando:** as medidas da ficha batem com as do modo Estampa em P, M e G.

## Onda 3 · Só se houver pedido

### 17.8 Passar por cima da costura (Opus, grande)
Continuar a arte na peça vizinha, pela costura (`seams`), como na lateral entre frente e costas. Só faz sentido em costura quase reta. Na cava e em bordas com curvas diferentes a arte rasga ou se sobrepõe, então o botão ficaria desligado, como parece ser no deles.

### 17.9 Meio-tom, vetorizar e ampliar
O meio-tom cabe no navegador. Vetorizar e ampliar pedem biblioteca ou serviço: conferir a licença (nada de GPL) e o custo por uso antes de decidir.

### 17.10 Texto digitado
O BlankBuilder tem uma ferramenta de texto. Precisa de fontes com licença para uso comercial. Até lá, o texto entra como imagem.

---

## Riscos

| Risco | Como reduzir |
|---|---|
| A folha de arte pesa na placa de vídeo (4096 × 4096 usa uns 85 MB) | Medir na 17.1; folha menor em "leve" e na grade inteira |
| Nitidez limitada quando uma folha só cobre a roupa toda | Medir com arte de 40 cm em zoom; se borrar, uma folha por parte estampada |
| O shader do three muda numa atualização | Teste que falha com erro claro, como o das rugas |
| Arte ou marca de terceiros enviada por cliente | Regra nos termos de uso, com o Diretor Jurídico |
| Kit e aprovação de hoje mudam de aparência | Só nas capturas novas; as já enviadas são imagens guardadas |

## Ordem

17.1 → 17.2 → 17.3 → 17.4 é a primeira entrega, em pilha. A 17.5, a 17.6 e a 17.7 vêm depois, cada uma por si, menos o download do original na ficha, que depende da 17.5. A 17.1 vem primeiro porque melhora todo molde que já tem estampa, sem mexer no banco.

Cada etapa tem a sua branch e o seu PR e termina com `npm run check` passando e conferência na tela.
