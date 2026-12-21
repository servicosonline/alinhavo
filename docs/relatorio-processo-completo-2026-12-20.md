# A mesma coleção, de novo, depois da Fase 13

Data: 20/12/2026. Feito no app em produção (versão da `main` em 769c4ad, PR #76), na organização de demonstração **Ateliê Ponto Firme**, com o login do Paulo. É o passo 13.17 do [plano 16](16-plano-correcao-processo-completo.md): refazer o caminho do [relatório de 18/12](relatorio-processo-completo-2026-12-18.md) e responder de novo à tabela de vereditos.

**Quem avalia:** o Claude, com as bases das skills de estilista, modelista e dono de confecção. Os vereditos são simulados e valem como hipótese para conferir com confeccionistas de verdade.

**O que foi simulado:** não houve peça física. Provas, medidas da piloto, corte, facção, retorno e pagamento são dados inventados e marcados "(teste Claude 20/12)" no app.

Marcas: **[tela]** = vi acontecendo no app. **[código]** = confirmei lendo a `main` em 769c4ad.

---

## Resposta curta

| Papel | 18/12 | Hoje | Por quê, em uma frase |
|---|---|---|---|
| **Estilista** | Sim, com ressalva | **Sim, com ressalva menor** | O descartado saiu da conta, as provas têm a data e o autor certos e o lacre pede motivo. A IA do moodboard ainda falha. |
| **Modelista** | Depende do perfil | **Depende do perfil, um degrau acima** (seção 5) | A Prova veste a peça lavada, os dois corpos dão a mesma pressão e o "Acabar" fechou a calça. |
| **Dona** | Ainda não. Assinaria com os 5 acertos | **Os 4 acertos de confiança estão feitos. Falta só poder pagar** | O app agora barra o corte sem piloto e o rolo estreito. Mas "Forma de pagamento" continua "EM BREVE". |

---

## 1. O que foi feito

Coleção nova, **Raiz Inverno 2027 (teste Claude 20/12)**, com os mesmos três produtos de 18/12:

| Produto | Até onde foi |
|---|---|
| RI27-01 Calça reta jeans | O caminho inteiro: banca, briefing de lavanderia, materiais, molde novo da "Calça completa" com encolhimento, Prova 3D nos dois corpos, Acabar, kit e aprovação por link, prova virtual, encaixe, 2 provas físicas, lacre com motivo, ficha definitiva, variante de cor, OP, rolo, corte, facção pelo link no celular, retorno por tamanho, conferência, pagamento, lavanderia, pronto |
| RI27-02 Blusa sem manga de linho | Caminho curto: molde da blusa sem manga, tecido de linho, encaixe e Produção **sem piloto, com motivo** |
| RI27-03 Saia ampla de crepe | Descartada na banca, de propósito |

| Item | 18/12 | 20/12 |
|---|---|---|
| Pressão alta da calça, manequim × realista | 122% × 325% | **91% × 100%** |
| Acabar na calça (realista) | erro em inglês | **2 min 25 s, 83%** |
| Encaixe da calça (P 2, M 4, G 2 em 150 cm) | 74,3% → 82,0% | 79,8% → **83,7%**, 8,53 m |
| Encaixe da blusa (P 2, M 4, G 2 em 140 cm) | 68,2% | 60,0% → **69,2%** no fio; 77,1% → 81,8% com 90° |
| Custo da calça (M) | R$ 78,83 em Materiais × R$ 75,24 na ficha | **R$ 63,63 nos dois** |
| Enfesto de 120 peças | 15 folhas, 112,91 m | 15 folhas, 128,4 m estimados, **129 m confirmados no rolo** |
| Facção | 111 de 1ª, 6 de 2ª, 2 extraviadas | 115 de 1ª, 3 de 2ª, 1 extraviada, 1 que não chegou (M) |
| Devido à facção nesta remessa | R$ 999,00 | **R$ 1.035,00** (115 × R$ 9,00) |

---

## 2. Os 7 graves de 18/12

| # | 18/12 | 20/12 | |
|---|---|---|---|
| 1 | Dá para produzir sem piloto | **Resolvido.** Na blusa, "Produção" mostra o que falta (piloto lacrada, variante, OP) e pede "Motivo para seguir sem a piloto lacrada"; sem motivo, recusa ("Preencha este campo"). Com motivo, foi, e a aba Produção mostra "PRODUÇÃO SEM A PILOTO LACRADA" com o motivo. A nova OP também mostra a trava e pede motivo, mas **não enviei uma OP sem piloto** | [tela] |
| 2 | A ficha do lacre sai errada | **Resolvido.** A tela avisou antes que a ficha sairia como Piloto por falta da grade de corte e que a grade trava com o lacre. Criei a variante antes, e o aviso virou "A ficha vai sair como Definitiva". Lacrei, e a ficha nº 1 saiu ligada ao lacre, em "Estágio 3 · Definitiva" | [tela] |
| 3 | O lacre ignora medida fora da tolerância | **Resolvido.** Listou "Quadril (volta) +1,64 cm (± 1,0 cm)" e "Entrepernas −0,76 cm (± 0,5 cm)", recusou sem motivo e gravou o motivo no histórico do lacre | [tela] |
| 4 | O rolo estreito passa | **Resolvido.** Na OP, o T-002 (147 cm) vem desligado, com "não cabe: o risco ocupa 149,9 cm" e o atalho "Rodar o encaixe em 147 cm". Reservei o T-003 (152 cm) e confirmei 129 m. A recusa do banco com o rolo forçado não testei: a tela não deixa escolher | [tela] |
| 5 | "Provar" trava a aprovação | **Resolvido.** Prova sem aviso de alteração; kit, link e prova virtual saíram | [tela] |
| 6 | "Acabar" falha na calça | **Resolvido.** "Acabado em 2 min 25 s" no realista, com o molde encolhido | [tela] |
| 7 | A Prova não sabe do encolhimento | **Resolvido.** A chave "Antes de lavar \| Depois de lavar" começa em Depois, com o aviso | [tela] |

---

## 3. O resto da lista de 18/12

### Incomoda, e tira a confiança

| 18/12 | 20/12 | |
|---|---|---|
| Pressão de 122% × 325% na mesma calça | **Resolvido:** 91% × 100% | [tela] |
| IA do moodboard falha em ~22 s | **Parcial.** Falhou duas vezes, em ~22 e ~25 s, com "A IA demorou demais para responder". Agora o motivo fica gravado: o Superadmin › IA mostra "Claude: tempo esgotado" nas duas. O prazo do SDK é de 60 s (`AI_TEXT_REQUEST`), então algo corta a chamada antes do código; e o motivo não tem parte da OpenAI, então a reserva não foi tentada. O log da Vercel tem o detalhe | [tela + código] |
| A saia descartada continua no mix | **Resolvido:** "2 produtos + 1 descartado", mix 50/50/0 no alto e no Dossiê | [tela] |
| Provas com a data de ontem, assinadas por "Equipe" | **Resolvido:** "Paulo Brito · 20/12/2026" | [tela] |
| A ficha fica em Desenvolvimento | **Resolvido** na calça (Definitiva). A blusa, sem nenhuma prova, mostra "Estágio 2 · Piloto" por estar em Produção, o que está certo pela regra mas soa estranho | [tela] |
| Dois custos diferentes | **Resolvido:** R$ 63,63 em Materiais e na ficha. A piloto (1,12 m) aparece só como conferência | [tela] |
| Resultados com R$ 0 pela média simples dos riscos | **Resolvido:** entra só o que foi cortado nas OPs do mês, pesado pelos metros (OP 3: 129 m, 13,1 m poupados; OP 1: 113 m, 8,9 m). O risco de teste da blusa, sem OP, não entra. Economia de R$ 750 no mês, e a mensalidade aparece à parte, "Ainda não é cobrado". **Mas** veja o achado novo 3 | [tela] |
| A aprovação no 3D sugere "Marcar como aprovado" | **Resolvido:** sugere "Mandar para a prova", e "Marcar como aprovado" só aparece depois do lacre | [tela] |
| OP vai para Pronto com peça pendente | **Resolvido:** "Marcar a OP como pronta com peça faltando? 1 peça (M 1) que não chegou à facção", e depois "Reabrir a OP" diz para qual etapa volta (Acabamento) | [tela] |
| A peça que não chegou conta como "com ela" | **Resolvido:** "Com ela 119 · Não chegou: M 1", também no romaneio antigo de 18/12 | [tela] |
| Retorno não é por tamanho | **Resolvido:** a facção informa 1ª, 2ª e extravio por tamanho; a confecção confere por tamanho (mudei M de 57/2 para 58/1) e o devido sai do conferido | [tela] |
| Não há lavanderia na OP | **Resolvido:** a etapa aparece pelo briefing, com nome, saída e retorno previsto; com retorno para 19/12, "1 dia de atraso" | [tela] |
| Alerta de custo-minuto só depois de registrar | **Não conferido.** O alerta depende dos minutos da sequência operacional (`minuteCostCheck`), e a calça usa o valor da costura (R$ 9,00) sem sequência. Digitar R$ 2,00 não mostrou nada, como esperado | [tela + código] |
| Cós sem costura, exemplo sem cós, vista e bolsos | **Resolvido:** "Calça completa" vem com cós, vista e bolsos | [tela] |

### Acabamento

| 18/12 | 20/12 | |
|---|---|---|
| "Montar kit de aprovação" três vezes | **Resolvido:** uma vez | [tela] |
| Vídeo preto para a cliente | **Resolvido** no computador: capa e play no link público | [tela] |
| Datas "2026-12-18" nos PDFs | **Resolvido no código:** ficha, planilha, Ordem de Corte e romaneio usam `brDay`. Não baixei os PDFs | [código] |
| "Poka-Yoke", "Gate 3", "Insourcing" | **Resolvido no código:** só sobram em nomes de função, comentários e no prompt da IA, nada na tela | [código] |
| O seletor de tabela volta para "Nenhuma" | **Resolvido** | [tela] |
| O botão "Ajuda" cobre outros botões | **Resolvido:** fica na barra de cima | [tela] |
| Pesponto em zigue-zague | **Não conferido** | |
| No look, a calça jeans de linho | **Resolvido:** a blusa entrou no look com Linho, o tecido do produto dela | [tela] |

---

## 4. Achados novos

1. **O kit leva a vista que estiver aberta.** [tela] Eu estava na vista Pressão e o kit capturou o mapa de calor: a cliente recebeu as cores da pressão no lugar do tecido. O kit devia voltar à vista Tecido antes de capturar.
2. **Link aprovado não tem como encerrar.** [tela] Depois de a cliente responder, o único botão é "Apagar", que apaga a aprovação e o vídeo e tira a aprovação da conta de Resultados. O link continua aberto até a validade. Falta um "Encerrar link" que guarde o registro.
3. **Resultados e encaixe dão preços diferentes para o mesmo metro.** [tela] O encaixe calcula a economia com o preço do tecido (R$ 42/m: 0,87 m = R$ 36,49). Resultados usa o "Preço do metro" de "Como era antes" (R$ 34). Os 22,1 m poupados viram R$ 750, e não R$ 928. Além disso, dezembro mostra 80 pilotos cortados (contra 4 a 8 nos outros meses), o que zera os pilotos evitados. Não fui eu que informei neste teste.
4. **90° no linho aparece como dica, sem aviso.** [tela] Sem giro, a blusa repetiu o número de 18/12 (69,2%). A tela sugeriu "tente permitir 90° na contrafita" e o risco subiu para 81,8%. Em tecido plano, cortar no contrafio muda o caimento e o encolhimento. É uma decisão da modelista, e a dica devia dizer isso. "Contrafita" é provavelmente "contrafio".
5. **O Dossiê compara 1 custo com a média de 2 alvos.** [tela] "R$ 63,63 / alvo R$ 209,90": o custo é só o da calça (a blusa está parcial) e o alvo é a média dos dois (R$ 229,90 e R$ 189,90).
6. **A Prova chama o corpo realista de "Corpo do manequim".** [tela] O rótulo diz "Corpo do manequim · pela tabela" com o Realista escolhido.
7. **A calça ficou em "Aprovado" com a OP pronta.** [tela] Nada sugeriu passar o produto para Produção quando a OP foi criada ou cortada. O Dossiê conta 1 aprovado e 1 em produção, e a que está em produção é a blusa, sem piloto.
8. **O link da facção, com a página meio carregada, manda os números no endereço.** [tela] O painel do navegador recarregou e eu enviei o retorno antes de a página terminar de carregar. O formulário foi como GET, com os números no endereço, e nada foi gravado. É raro, mas num celular lento a facção pode achar que informou e não ter informado.
9. **O cartão da remessa no link da facção mostra o enviado** ("120: P 30 · M 60 · G 30") depois de ela confirmar que recebeu 119. A diferença aparece logo abaixo.
10. **Menores:** a OP mostra o formulário "Mandar a OP nº 3 para a facção" com tudo já enviado; na lavanderia, "Nesta etapa há 0 dias" e "Na lavanderia há menos de 1 dia" juntos; os já anotados antes da pausa (popover "Nova coleção" cortado, menu ⋯ do produto cortado pela lista, nomes de borda do cós como "Cós frente · gancho", zíper "aberto" com a caixa desmarcada, rótulos de parte sobrepostos no editor).

---

## 5. Os vereditos

### Estilista: sim, com ressalva menor

O que me incomodava em 18/12 foi resolvido: a saia descartada saiu da conta, a prova diz quem provou e em que dia, o lacre mostra a medida fora e pede o motivo. E a aprovação da cliente não me empurra mais a marcar "aprovado" antes da piloto.

A ressalva que ficou é a IA: falhou de novo, duas vezes, no moodboard. Agora pelo menos fica gravado o porquê. E eu conferiria a vista antes de montar o kit, para a cliente não receber o mapa de pressão.

### Modelista: depende de quem eu sou

Ainda não há como pagar a licença. A tabela responde se eu assinaria no dia em que houver.

| Perfil | 16/12 | 18/12 | 20/12 | Por quê |
|---|---|---|---|---|
| Prática de PME (papel) | Talvez | Sim, para testar | **Sim, para testar** | Nada mudou para ela: falta conferir o Scan com molde de papel real |
| Autônoma / bureau | Não ainda | Talvez | **Talvez** | Continua: decide depois de abrir um DXF de cliente |
| Industrial sênior | Não | Ainda não | **Talvez** | A mesma calça dá a mesma pressão nos dois corpos (91% e 100%), e o Acabar fecha a calça. Falta ver a malha adaptativa e o Acabado no movimento |
| Private label / jeanswear | Não | Ainda não, a mais perto | **Sim, para testar** | O que pedi em 18/12 veio: a Prova veste a peça lavada, a lavanderia está na OP com atraso, o retorno é por tamanho. O encaixe em 83,7% na calça me paga |

### Dona: falta só poder pagar

A conta fecha: dois enfestos poupando 22,1 m deram R$ 750 no mês pela tela de Resultados, e a mensalidade seria R$ 594. Pelo preço do tecido seriam R$ 928 (achado 3).

Em 18/12 eu não assinava por dois motivos. O segundo, confiança, foi resolvido: o app me barrou na produção sem piloto, no lacre com medida fora e no rolo estreito, e ainda me deixou seguir quando eu dei o motivo. O primeiro continua: em Minha conta, "Forma de pagamento" diz **EM BREVE**.

---

## 6. O que resolver primeiro

1. **Meio de pagamento.** Continua sendo o único bloqueio para os três "sim" virarem venda.
2. **IA do moodboard:** descobrir pelo log da Vercel o que corta a chamada em ~22 s, se a reserva da OpenAI está configurada para o moodboard, e por que ela não foi tentada.
3. **Kit na vista Tecido** (achado 1): é a cliente que vê.
4. **Encerrar link aprovado sem apagar** (achado 2).
5. **Um preço só para a economia** (achado 3): o do tecido, ou o de "Como era antes", nas duas telas.

Depois: o aviso de contrafio no 90°, o rótulo do corpo realista e o produto ir para Produção junto com a OP.

---

## 7. O que não testei

- Uma OP enviada de verdade sem piloto: vi a trava e o campo de motivo na OP, mas mandei só o status.
- A recusa do banco com o rolo estreito: a tela não deixa escolher o rolo.
- O alerta de custo-minuto ao digitar: a calça não tem sequência operacional.
- Baixar e abrir os PDFs (ficha, Ordem de Corte, romaneio) e a planilha: conferi as datas e as palavras só no código.
- O pesponto na Prova.
- O look simulado inteiro: vi a blusa entrar com Linho, não esperei assentar.
- O app com os logins da modelista e da estilista, e um celular de verdade (usei o tamanho de celular no navegador).
- Importar DXF, Scan com foto real, "Separar em dois blocos", listra, xadrez e tubo, fotos de catálogo por IA.

---

## 8. O que ficou salvo na Ponto Firme

Tudo tem "(teste Claude 20/12)" no nome ou a referência RI27.

- 1 coleção e 3 produtos (a saia descartada; a calça aprovada com a piloto lacrada; a blusa em Produção sem piloto, com o motivo no histórico).
- 2 moldes: a calça (2 versões) e a blusa (1 versão).
- 2 riscos: o da calça (83,7%) e o da blusa, **com 90°** (81,8%), que é o que hoje alimenta o custo e a ficha da blusa.
- 1 rolo novo, T-003 (152 cm, 140 m, 11 m restantes). O T-002 de 18/12 continua com 27 m.
- 1 variante de cor, 1 ficha definitiva, 2 provas físicas, 1 prova virtual com vídeo, 1 lacre.
- OP nº 3 (pronta) e 1 romaneio na Facção Fictícia de 18/12, com 1 pagamento de R$ 500,00. Nenhum dinheiro saiu.
- 2 pedidos à IA de moodboard, os dois com falha (ficam registrados no Superadmin › IA).
- **Links públicos:** o da facção foi **cancelado** hoje. **Continuam abertos** os dois links de aprovação da calça: o de hoje (até 03/01/2027) e o de 18/12 (até 01/01/2027). Para fechar, o app só oferece "Apagar", que apaga a aprovação e o vídeo (achado 2). Não apaguei.

Os números de dezembro em Resultados agora incluem este teste e o de 18/12.
