# A mesma coleção, pela terceira vez, depois da Fase 14

Data: 21/12/2026. Feito no app em produção (versão da `main` em 55a5605, PR #84), na organização de demonstração **Ateliê Ponto Firme**, com o login do Paulo. É o passo 14.12 do [plano 17](17-plano-correcao-pos-fase-13.md): refazer o caminho do [relatório de 20/12](relatorio-processo-completo-2026-12-20.md), conferir os itens da Fase 14 e responder de novo à tabela de vereditos.

**Quem avalia:** o Claude, com as bases das skills de estilista, modelista e dono de confecção. Os vereditos são simulados e valem como hipótese para conferir com confeccionistas de verdade.

**O que foi simulado:** não houve peça física nem cliente de verdade. Aprovação, provas, medidas da piloto, corte, facção e retorno são dados inventados e marcados "(teste Claude 21/12)" no app.

Marcas: **[tela]** = vi acontecendo no app. **[arquivo]** = li o texto do arquivo que o app gerou. **[código]** = confirmei lendo a `main`. Nada foi corrigido aqui: os achados ficaram só anotados.

---

## Resposta curta

**Das dez etapas, sete estão resolvidas, uma está travada (14.1, a IA) e duas ficaram com sobra (14.9 e 14.10).** A 14.6 resolve o caso do plano, mas o Dossiê ainda engana quando o custo está incompleto (achado 1). A Fase 14 ainda não fecha: faltam a 14.1 e a 14.11, que dependem do Paulo.

| Papel | 18/12 | 20/12 | Hoje | Por quê, em uma frase |
|---|---|---|---|---|
| **Estilista** | Sim, com ressalva | Sim, com ressalva menor | **Sim, com a mesma ressalva** | A cliente agora vê o tecido, e o link se encerra sem perder o registro. A IA do moodboard continua falhando, hoje por falta de crédito. |
| **Modelista** | Depende do perfil | Um degrau acima | **Igual a 20/12** (seção 5) | O contrafio agora é avisado do encaixe até a Ordem de Corte. O que faltava para os outros perfis não foi testado. |
| **Dona** | Ainda não | Falta só poder pagar | **Falta só poder pagar** | Os reais do encaixe e de Resultados agora conversam. "Forma de pagamento" continua "Em breve". |

---

## 1. O que foi feito

Coleção nova, **Raiz Primavera 2027 (teste Claude 21/12)**, com os mesmos três produtos:

| Produto | Até onde foi |
|---|---|
| RP27-01 Calça reta jeans | O caminho inteiro: materiais com sequência operacional, molde da "Calça completa" com encolhimento, Prova 3D nos dois corpos, Acabar, kit e aprovação por link, prova virtual, encaixe, 2 provas físicas, lacre com motivo, ficha definitiva, variante de cor, OP, rolo, corte, facção pelo link no tamanho de celular, conferência, lavanderia com atraso, pronto |
| RP27-02 Blusa sem manga de linho | Caminho curto: molde, encaixe com 90°, variante e **OP sem piloto, com motivo**, direto de Ideia |
| RP27-03 Saia ampla de crepe | Descartada, de propósito |

| Item | 20/12 | 21/12 |
|---|---|---|
| Pressão alta da calça, manequim × realista | 91% × 100% | 91% × 100% |
| Acabar na calça (realista) | 2 min 25 s, 83% | 2 min 12 s, 83% |
| Encaixe da calça (P 2, M 4, G 2 em 150 cm) | 79,8% → 83,7%, 8,53 m | 79,8% → 83,7%, 8,53 m |
| Encaixe da blusa em 140 cm (grades diferentes: não compare os dias) | P 2, M 4, G 2: 69,2% no fio; 81,8% com 90° | P 1, M 2, G 1: 56,2% no fio, sem a busca; 75,8% → 84,0% com 90° |
| Custo da calça (M), Materiais × ficha | R$ 63,63 nos dois | **R$ 64,93 nos dois** |
| Enfesto de 120 calças | 15 folhas, 129 m confirmados | 15 folhas, 128,43 m confirmados |
| Facção | 115 de 1ª, 3 de 2ª, 1 extraviada, 1 não chegou | 116 de 1ª, 2 de 2ª, 1 extraviada, 1 não chegou |
| Devido à facção nesta remessa | R$ 1.035,00 | R$ 1.044,00 (116 × R$ 9,00) |

---

## 2. Os itens da Fase 14

| Etapa | Situação | O que vi | |
|---|---|---|---|
| 14.1 IA do moodboard | **Travada, com o Paulo** | O app já se conecta à IA. O pedido falhou em menos de 10 s, e o Superadmin › IA diz "Claude: crédito ou cota esgotada (400)". Não há reserva: "Claude direto, sem reserva (OPENAI_TEXT_MODEL não definido)". Pedi uma vez só | [tela] |
| 14.2 Kit na vista Tecido | **Resolvida** | Com a vista Pressão aberta, o kit saiu em tecido, com a lavagem escura, e a tela voltou para Pressão. A captura avulsa avisa. A cliente lê "lavagem escura" | [tela] |
| 14.3 Encerrar link | **Resolvida** | A aprovação ficou na lista ("link encerrado em 21/12/2026") e na conta de Resultados. A página pública diz que a confecção encerrou, sem imagens | [tela] |
| 14.4 Envio antes de carregar | **Resolvida** | Em `/aprovar` e `/faccao`, a página chega com o botão desligado ("Carregando…") e o envio por POST | [tela] |
| 14.5 Um preço para a economia | **Resolvida, com uma diferença pequena** | Pelo enfesto, R$ 102,05 no encaixe e em Resultados (blusa). Pelos metros confirmados no rolo, a calça deu R$ 549,34 contra R$ 547,41 no encaixe (achado 6). Os 80 pilotos aparecem como "fora do normal" | [tela] |
| 14.6 Dossiê | **Resolvida no caso do plano** | Na coleção de 20/12: "R$ 63,63 / alvo R$ 229,90", "1 de 2 produtos com custo e alvo", e a blusa listada sem custo. Na coleção nova apareceu outro caso (achado 1) | [tela] |
| 14.7 Produção com a OP | **Resolvida** | A tela avisa antes. A calça foi de Aprovado para Produção com a OP. A blusa foi de Ideia para Produção, e o motivo ficou nos dois registros | [tela] |
| 14.8 Contrafio | **Resolvida** | Aviso ao lado da opção, porquê na dica, "8 peças no contrafio" na lista de riscos, na ficha e na Ordem de Corte (tela e PDF) | [tela + arquivo] |
| 14.9 Rótulos e telas | **Faltam dois** | Certos: nome do corpo, zíper, menu ⋯ do produto no computador, cartão da facção com 119, "Tudo já foi enviado", uma frase só na lavanderia, ficha "sem prova registrada". **Falham:** o quadro "Nova coleção" no computador e o menu ⋯ do último produto no celular (achado 2) | [tela] |
| 14.10 Cós e etiquetas | **Falta um pouco** | Os nomes das bordas estão certos, e a etiqueta de uma parte não cruza mais a da vizinha. Ainda há texto sobre texto dentro da parte, no zoom padrão (achado 4) | [tela] |

Da 14.11, saíram estas conferências:

- **OP sem piloto:** sem motivo a tela recusa; com motivo, a OP nasce, e a página e o PDF da Ordem de Corte dizem "Sem piloto lacrada". [tela + arquivo]
- **Custo-minuto:** com 24 minutos na sequência, o alerta aparece antes de registrar a remessa ("R$ 0,84 a menos que o custo da costura") e some a R$ 10,00. [tela]
- **PDFs da ficha e da Ordem de Corte (blusa):** li o texto dos dois, com datas em dd/mm/aaaa. Falta alguém abrir e olhar o desenho da página. A planilha foi gerada, mas não a abri. [arquivo]

---

## 3. O que já estava certo e continua

- O lacre recusou sem motivo e listou quadril +1,74 cm e entrepernas −0,76 cm fora da tolerância. Com motivo, lacrou, e a ficha nº 1 saiu Definitiva.
- O rolo de 147 cm vem desligado na OP: "não cabe: o risco ocupa 149,9 cm".
- Depois da aprovação da cliente, o app sugere "Mandar para a prova". "Marcar como aprovado" só aparece depois do lacre.
- A facção informa por tamanho, a confecção confere, e o devido sai do conferido.
- A lavanderia atrasada conta no quadro. A OP só vai para Pronto depois de confirmar a peça que não chegou.
- O Superadmin › Erros não registrou nenhum erro de tela nesta rodada. O único do dia (10:18) é de antes da publicação da Fase 14, às 12:39.

---

## 4. Achados novos

1. **O Dossiê trata custo só de tecido como custo da peça.** [tela + código] A blusa não tem costura nem aviamentos lançados, e a ficha dela dá só o material, R$ 24,22. O Dossiê somou isso à calça (R$ 64,93), mostrou "Custo industrial médio R$ 44,58" e disse "2 de 2 produtos com custo e alvo". Sem o custo industrial, `latestCostCents` usa o do material. O teto de custo da coleção usa a mesma conta, então um produto incompleto também passa por ele.
2. **Dois quadros que se abrem ainda ficam cortados.** [tela] No computador (1280 px), "Nova coleção" espreme os campos (o do nome, com cerca de 41 px), e o botão "Criar coleção" sai do cartão e é cortado pela página; no celular está certo. No celular (375 px) é o contrário: o menu ⋯ do último produto da lista termina atrás da barra de baixo, e, mesmo com a página rolada até o fim, "Salvar banca" fica coberto.
3. **"Gerar link" descarta o Acabado.** [tela] O cálculo de 2 minutos se perde quando o link é criado. As capturas e o vídeo ficam. Causa provável, pelo código: a página do molde se atualiza depois do pedido e a Prova remonta.
4. **Etiquetas no editor, no zoom padrão (46%).** [tela] "dobra do saco" passa por cima de "Saco do bolso". Com o produto ligado, a etiqueta da frente da calça cruza a seta do fio.
5. **O aviso de largura confunde com rolo mais largo.** [tela + código] Reservei um rolo de 152 cm para um risco de 150 cm, que cabe. A Ordem de Corte mostrou, em vermelho, "o tecido cadastrado tem 152,0 cm úteis…". O número é do rolo, não do cadastro, e sobrar 2 cm não merece o mesmo alarme de faltar.
6. **As pontas do enfesto entram na economia quando os metros vêm do rolo.** [tela + código] É a diferença de R$ 1,93 da 14.5. Pequena, mas aparece para quem comparar as duas telas.
7. **Menores:** a mensagem da falha da IA fala em "problema de configuração" quando é falta de crédito; o menu "Apagar aprovação" passa da borda esquerda da tela em 1280 px; "Encerrar link" não pede confirmação; a cena aparece esticada na tela enquanto o vídeo grava (o vídeo sai certo).

---

## 5. Os vereditos

### Estilista: sim, com a mesma ressalva

O que eu temia em 20/12 foi resolvido: a cliente recebe a roupa no tecido, com a lavagem que escolhi, mesmo se eu esquecer o mapa de pressão aberto. E encerro o link sem apagar a resposta dela.

A ressalva é a mesma: o moodboard por IA não funcionou nenhuma vez, em três testes. Para mim tanto faz se é conexão ou crédito.

### Modelista: igual a 20/12

A tabela responde se eu assinaria no dia em que houver como pagar.

| Perfil | 16/12 | 18/12 | 20/12 | 21/12 | Por quê |
|---|---|---|---|---|---|
| Prática de PME (papel) | Talvez | Sim, para testar | Sim, para testar | **Sim, para testar** | Continua faltando o Scan com molde de papel real |
| Autônoma / bureau | Não ainda | Talvez | Talvez | **Talvez** | Continua: decide depois de abrir um DXF de cliente |
| Industrial sênior | Não | Ainda não | Talvez | **Talvez** | O contrafio avisado até na mesa de corte é o que eu pediria. Faltam a malha adaptativa e o Acabado no movimento, e perder o Acabado ao gerar o link irrita |
| Private label / jeanswear | Não | Ainda não, a mais perto | Sim, para testar | **Sim, para testar** | O caminho com lavanderia fechou de novo, com os mesmos números na Prova e no encaixe |

Um cuidado: no risco da blusa, as 8 peças foram para o contrafio. O app avisa, mas o encaixe de 84,0% só vale se a modelista aceitar a blusa inteira cortada assim.

### Dona: falta só poder pagar

O app me diz quanto o enfesto poupa, e agora com o preço do meu tecido. Dezembro mostra R$ 1.578 de economia estimada contra uma mensalidade de R$ 594, mas as quatro OPs do mês são testes: isso prova a conta, não o ganho.

Eu arrumaria o Dossiê antes de usá-lo para decidir preço: hoje ele me mostraria uma blusa de R$ 24,22 que ainda não tem costura.

O que me impede de assinar continua igual: não há como pagar.

---

## 6. O que resolver primeiro

1. **Meio de pagamento.** Continua sendo o único bloqueio para a venda. Tem plano próprio.
2. **Crédito da IA (14.1):** pôr crédito na conta da Anthropic e definir a `OPENAI_TEXT_MODEL` na Vercel, para haver reserva. Depois, um pedido de moodboard confirma.
3. **Dossiê com custo incompleto** (achado 1): é número que engana.
4. **Quadros cortados** (achado 2): "Nova coleção" no computador e o menu ⋯ no celular.
5. **Acabado perdido ao gerar o link** (achado 3).

Depois: as etiquetas do editor, o aviso do rolo mais largo e os menores.

---

## 7. O que não testei

- A IA depois da falha: moodboard, textos do produto e foto de catálogo.
- A recusa do banco com o rolo estreito: a tela não deixa escolher, e há teste automático.
- O PDF do romaneio, o conteúdo da planilha e o aspecto dos PDFs impressos.
- O pesponto na Prova e o look inteiro assentado.
- Os logins de modelista e estilista, e um celular de verdade (usei o tamanho de celular no navegador).
- No tamanho de celular, da 14.9 vi só "Nova coleção", o menu ⋯ e o cartão da facção. Prova, OP, lavanderia e ficha, só no computador.
- Importar DXF, Scan com foto, dois blocos, listra, xadrez e tubo.

---

## 8. O que ficou salvo na Ponto Firme

Tudo tem "(teste Claude 21/12)" no nome ou a referência RP27.

- 1 coleção e 3 produtos: a calça em Produção com a piloto lacrada, a blusa em Produção sem piloto, a saia descartada.
- 2 moldes, 2 riscos (o da blusa **com 90°**), 2 variantes de cor e 2 fichas.
- 2 provas físicas, 1 prova virtual com vídeo e 1 lacre na calça.
- 1 rolo novo, T-004 (152 cm, 140 m, 11,57 m restantes). O T-002 e o T-003 não mudaram.
- OP nº 4 (pronta) e OP nº 5 (na costura interna, em aberto).
- 1 romaneio na Facção Fictícia. O saldo a pagar dela foi a R$ 2.078,00, também fictício. Nenhum pagamento foi registrado e nenhum dinheiro saiu.
- 1 pedido à IA, com falha.
- **Links públicos:** o de aprovação deste teste foi **encerrado** e o da facção foi **cancelado**. **Continuam abertos** os dois antigos da calça, até 01/01 e 03/01/2027. O botão "Encerrar link" já serve para eles; a limpeza está na 14.11.

Os números de dezembro em Resultados incluem este teste, o de 20/12 e o de 18/12. Os 80 pilotos continuam lá, para o Paulo conferir.
