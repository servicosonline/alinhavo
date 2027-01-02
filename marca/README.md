# Sartelia · Manual de marca (v3, 02/01/2027)

> **Prove antes de cortar.**

As imagens estão em `imagens/` (15 pranchas, 1600 × 1000), os logos em `logo/` e o manual visual em `manual.html` (abre com dois cliques). Para gerar as imagens de novo depois de mexer no HTML: `bash gerar-imagens.sh`.

**O que mudou na v3 (decisão do Paulo, 02/01/2027):** o logo, das duas partes do molde para a tesourinha pousada no alinhavo, com o nome em curvas; e a Fraunces dos títulos, da versão macia para a de contraste alto e pontas secas, a mesma do logo. Cores, voz e personagens são os mesmos.

**O que mudou na v2 (22/12/2026):** o nome, de Alinhavo para Sartelia (motivo e etapas em `../docs/23-plano-troca-de-nome.md`).

Esta identidade parte da semente que já estava no app (papel, tinta, linha vermelha, Fraunces e o mote "Prove antes de cortar") e transforma isso num sistema completo.

---

## 1. Plataforma

**Propósito.** Devolver ao ofício da modelagem o tempo e o tecido que o retrabalho rouba.

**Posicionamento.** Para modelistas autônomos e confecções pequenas e médias que ainda trabalham no papel ou pagam caro por licença desktop, a Sartelia é o ateliê de desenvolvimento no navegador: molde, prova 3D e encaixe no mesmo arquivo. O ajuste feito na prova volta ao molde de verdade. Preço aberto, sem instalação, sem taxa de entrada.

**Promessa.** Prove antes de cortar.

**Pilares**
| Pilar | O que quer dizer | Prova |
|---|---|---|
| Do ofício | Fala a língua da mesa de corte | pique, fio, gradação, piloto, risco na interface |
| Um molde só | 2D e 3D editam o mesmo arquivo | ajuste da Prova gera nova versão do molde |
| Aberto | Sem barreira para começar | preço no site, navegador, aprovação por link sem conta |
| Medido | Número no lugar de adjetivo | cm com vírgula, consumo por grade, aproveitamento do risco |

**Personalidade.** A mestre-modelista que virou nerd de tecnologia. Arquétipo: Criadora + Sábia.
- precisa, **não** fria
- moderna, **não** "startup"
- acessível, **não** barata
- artesanal, **não** rústica

## 2. Para quem falamos (ICP)

Perfis tirados de `docs/02-produto-alinhavo.md` e da estratégia comercial do painel. **São hipóteses de trabalho** até as entrevistas com uma modelista e uma confecção de verdade.

1. **A modelista autônoma (porta de entrada).** Presta modelagem para várias marcas, trabalha no papel ou num CAD antigo, manda foto do piloto pelo WhatsApp. Dor: piloto refeito, cliente que aprova tarde. Gatilho: "Mais um piloto?". Pacote: Modelista.
2. **A confecção pequena e média (conta que cresce).** Dono ou PCP que acompanha coleção, prazo e consumo. Dor: tecido desperdiçado, coleção atrasada, ficha técnica digitada à mão. Gatilho: "Quanto tecido isso gasta?". Pacote: Confecção.
3. **A estilista / marca cliente (quem espalha).** Não usa o software, recebe o link de aprovação. Dor: aprovar sem ver a peça vestida. Gatilho: "Me manda como fica no corpo." Todo link de aprovação é uma vitrine da Sartelia, então a página `/aprovar` precisa ser a peça mais bem-acabada da marca.

## 3. Tendências e território

O que muda em marca B2B em 2026 e como a Sartelia responde:
- **Cansaço do genérico e da estética de IA** → materiais reais do ofício (papel de molde, giz, linha) e voz de oficina.
- **Marca como sistema** → as cores e fontes deste manual são os tokens do app (`apps/web/src/app/globals.css`).
- **Tipografia como identidade** → uma serifa de contraste alto (Fraunces) num setor de visual técnico.
- **Cor de marca separada da cor funcional** → o mapa de pressão (azul → vermelho) é só da Prova.
- **Ativos distintivos e prova** → o alinhavo e o pique sempre iguais; preço aberto e número medido.

**Território.** Leitura qualitativa: os softwares de modelagem tendem ao visual de engenharia e ao modelo fechado (orçamento, instalação, onboarding). A Sartelia ocupa o quadrante livre: **calor de ateliê + modelo aberto**.

## 4. Logotipo

**Símbolo.** A **tesourinha**, a ave brasileira que ganhou o nome pela cauda, que abre e fecha como tesoura. Ela pousa no **alinhavo** vermelho, o ponto provisório que une as partes para provar antes da costura definitiva: prova antes, corta depois. O desenho usa só retas em dois ângulos (50° e 80°), horizontais e círculos, e cada pena é cortada no ângulo da outra (`logo/sartelia-construcao.svg`).

**Nome.** Sartelia: *sarto* (alfaiate, em italiano) + ateliê. No logo, "sartelia" em minúsculas, Fraunces 600 com SOFT 0 e opsz 72, já em curvas: nunca redigitar com a fonte.

**No texto.** Com maiúscula e no feminino: "a Sartelia". Pronúncia: sar-te-LI-a. O "alinhavo", em minúsculas, continua sendo o ponto de costura e o tracejado vermelho, nunca o produto.

**Versões.** Horizontal (principal), vertical, só símbolo, negativo (papel sobre tinta), sobre vermelho (alinhavo em tinta) e 1 cor (carimbo, bordado, gravação).

**Regras**
- Respiro mínimo: a altura do "a" em volta de todo o logo.
- Tamanho mínimo: 96 px (25 mm) de largura no horizontal; símbolo a partir de 16 px. Abaixo de 32 px, o símbolo vai na versão pequena: sem asa nem olho, com dois pontos mais grossos.
- A ave olha sempre para a esquerda e nunca sai do alinhavo. A linha só deixa de ser vermelha sobre o vermelho e na versão de 1 cor.
- O logo e a personagem tesourinha (seção 10) não ficam lado a lado.
- Não esticar, girar, trocar cores, trocar a fonte, pôr sombra, contorno ou degradê, nem aplicar sobre foto sem chapa de cor.

**Arquivos** (em `logo/`, todos `sartelia-*.svg`; os principais também em `.png`): `horizontal`, `-negativo`, `-vermelho` e `-1cor`; `vertical` e `-negativo`; `simbolo`, `-negativo`, `-1cor`, `-pequeno` e `-pequeno-negativo`; `app` e `app-pequeno` (ícones); `construcao`.

**Mudou o logo?** O desenho mora em `logo/gerar.py`. Na raiz: `python marca/logo/gerar.py && node marca/logo/gerar.mjs && bash marca/pwa/gerar.sh`. Isso refaz os arquivos acima, o logo do app e dos PDFs (`packages/export/src/brand-paths.ts`), os ícones, o logo dos e-mails e o do Stripe. Faltam à mão: os caminhos em `manual.html`, `compartilhar/cartoes.html` e `landing/telas.html`, as fotos do app (`landing/`) e o painel do Stripe (`../docs/07-deploy.md`).

## 5. Cores: a caixa de costura

| Nome | Hex | Papel | Uso |
|---|---|---|---|
| Papel | `#F5EFE3` | o papel de molde | fundo (60%) |
| Tinta | `#1D1B18` | o traço | texto, símbolo, botão principal (25%) |
| Linha | `#C43A26` | a linha do alinhavo | destaque, CTA, o tracejado (8%) |
| Giz | `#2B5C9B` | giz de alfaiate | links, cotas, medidas (4%) |
| Fita | `#EDB92E` | fita métrica | marca-texto, número em destaque (3%) |
| Algodão cru | `#E8DECB` | — | superfícies e fundos secundários |
| Grafite | `#5C564C` | — | texto de apoio |

Contraste (WCAG): Linha sobre Papel 4,6:1 e Giz sobre Papel 5,9:1, ambos AA para texto. Fita tem 1,6:1 sobre Papel: só com texto em Tinta por cima (9,5:1).

**Cor funcional (só no produto):** a escala do mapa de pressão e de folga da Prova (azul `#295CC7` → verde `#38A85C` → amarelo `#F2CC38` → vermelho `#D63326`, de `lib/prova/colors.ts`). Nunca usar em peça de marca.

**No app:** os valores deste manual já são os tokens de `apps/web/src/app/globals.css` (mais `--linha-escura: #A93220`, o vermelho do botão em hover).

## 6. Tipografia

| Função | Fonte | Uso |
|---|---|---|
| Títulos | **Fraunces** (SOFT 0, opsz 72, pesos 420–600) | títulos, frases de campanha, números grandes |
| Texto e interface | **Geist** (400, 500, 600) | botões, menus, parágrafos |
| Medidas | **Geist Mono** | cm, tamanhos, versões, rótulos técnicos |

Escala: H1 56 · H2 36 · H3 26 · texto 18/1,5 · apoio 14 · rótulo 13 mono em maiúsculas. No código: `font-variation-settings: "SOFT" 0, "opsz" 72, "WONK" 0` (classe `font-display`). O Stripe não oferece a Fraunces: lá o texto sai em Inter e a Fraunces entra pela imagem do logo. Nos e-mails, o logo é imagem e os títulos usam Georgia, que todo leitor de e-mail tem. As três fontes são gratuitas (Google Fonts, licença OFL) e já estão no app.

## 7. Grafismos e ícones

- **O alinhavo.** Tracejado vermelho (traço 16, vão 12, ponta redonda). Sublinha títulos, separa seções, liga ideias. No produto vira a animação de carregamento ("Costurando as partes…").
- **O pique.** Pequeno entalhe triangular: marca início de seção, item de lista, ponto de atenção.
- **Papel e cota.** Papel milimetrado em giz claro como fundo; cotas com número mono para mostrar o que se diz.
- **A peça.** Contornos de molde reais, com fio e piques, no lugar de clip-art de roupa ou foto de banco de imagens. São a "fotografia" da marca.
- **Ícones dos módulos** (Molde, Prova, Coleção, Encaixe, Scan, Vitrine): traço 1,6, cantos redondos, grade 24. O módulo ativo fica em Linha.

## 8. Voz

**Princípios:** do ofício · com número · curta · do lado de quem faz.

| Não dizemos | Dizemos |
|---|---|
| "Revolucione sua confecção com a solução mais disruptiva do mercado." | "Prove antes de cortar. Menos piloto, menos tecido no lixo." |
| "Potencialize o fit da sua coleção com nosso workflow inteligente." | "Veja a peça vestida antes de cortar o piloto." |
| "Erro 422: validação de entidade falhou." | "A costura não fecha: a frente tem 42,3 cm e as costas 41,8 cm." |
| "Fale com um consultor para saber o preço." | "O preço está aqui embaixo. Começa grátis, sem instalar nada." |

**Palavras proibidas:** revolucionar, disruptivo, potencializar, solução 360, workflow, fit (quando "caimento" ou "vestibilidade" servem).

**Frases-mãe:** "Prove antes de cortar." · "Do traço ao corte, no mesmo molde." · "O ajuste da prova volta pro molde."

## 9. Aplicações (pranchas 10 a 12)

- **Instagram e LinkedIn:** posts 4:5 (1080 × 1350) e story 9:16. Um assunto por peça, sempre com o alinhavo ou um molde real. Três formatos-base: pergunta da semana (papel), como funciona (tinta), sem letra miúda (linha). Os números dos posts de exemplo ilustram o formato; não são resultados medidos.
- **Produto:** barra com o logo, trilha "Coleção › Produto › Molde v4", ação principal em Tinta ("Provar"), mensagens de erro com o número que falta.
- **Site:** herói "Prove antes de cortar." com o CTA em Linha ("Começar grátis") e "Ver o preço" ao lado, porque preço aberto é argumento.
- **Compartilhamento:** os cartões de link (1200 × 630) do site e do link de aprovação ficam em `compartilhar/cartoes.html`; `bash compartilhar/gerar.sh` grava as imagens no app.
- **Documentos da produção (PDF):** a Ordem de Corte e o romaneio da facção levam o logo no alto.
- **Ícone do app, avatar, cartão e etiqueta de brinde (hang tag)** com o alinhavo contornando a borda.

## 10. Personagens (pranchas 14 e 15)

Seis personagens em line art, incluídos em 30/12/2026. Complementam "A peça", que continua sendo a "fotografia" da marca.

| Personagem | Papel | Onde usar |
|---|---|---|
| A modelista | o público principal; coque e fita métrica | Moldes, posts |
| O mestre alfaiate | o *sarto* do nome e o dono da confecção | Produção, Resultados, preço |
| A estilista | homenagem a Camila Ogliari, estilista | link de aprovação, Coleções |
| A tesourinha | ave brasileira de cauda em tesoura; pousa no alinhavo | boas-vindas, listas vazias, carregamento |
| A garça | precisão; o bico é a agulha | encaixe concluído, Ajuda |
| O gato do ateliê | companhia quieta; a cauda é a ponta da linha | página não encontrada, posts |

**Regras**
- Traço em Tinta (ou Papel, sobre fundo escuro), com pontas finas. Só o alinhavo vai em Linha.
- Sem caricatura, sem balão de fala, sem bicho vestido de gente.
- Não entram no editor, na Prova nem no Encaixe.
- Abaixo de 160 px de altura, usar a versão `-pequeno`; sobre Tinta, a `-negativo`.
- **A estilista** homenageia a Camila Ogliari, com a autorização dela.

**No app (30/12/2026):** tesourinha nas boas-vindas (a tela fala com a confecção inteira) e na primeira coleção; modelista em "Nenhum molde ainda"; alfaiate em "Nenhuma OP ainda" e "Nenhuma facção cadastrada ainda"; garça no Suporte e na fila de encaixes; gato na página não encontrada. A estilista fica no link de aprovação, só no "aprovado".

**No pagamento (01/01/2027):** no Stripe, cada produto tem um personagem de imagem: modelista no Modelista, alfaiate no Confecção, gato no assento Estilista (a tesourinha já é o logo da página; a estilista não entra em venda). No app, tesourinha enquanto o pagamento é confirmado e alfaiate no "confirmado"; no superadmin, garça em Notas sem nada a emitir e tesourinha em Notificações e Novidades vazias.

**Arquivos:** `personagens/*.svg`. Os traços ficam em `personagens/tracos.py`; `bash personagens/gerar.sh` desenha de novo.

## 11. Antes de usar em público

1. **Registro do nome:** em 22/12/2026 a busca básica do INPI não achou nenhum processo com "sartelia". Faltam a busca completa, o depósito (classes 9 e 42) e a reserva do @. Os domínios `sartelia.com` e `sartelia.com.br` já são nossos; o `@sartelia` das pranchas ainda não.
2. **Busca do símbolo no INPI:** antes do depósito, procurar também marcas com ave parecida nas classes 9 e 42.
3. **Validar com o ICP:** mostrar as pranchas 10 e 11 a uma modelista e a uma confecção nas mesmas entrevistas de preço.
