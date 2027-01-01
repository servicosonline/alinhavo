# 19 · Plano: meio de pagamento (Fase 16, proposta em 22/12/2026)

**Situação:** Stripe aprovado pelo Paulo em 22/12/2026 como provedor único no lançamento (decisão 1). A decisão 5 também está tomada; as decisões 2 a 4 seguem abertas. A conta existe só na área de testes, e a etapa 16.0 passou no mesmo dia. As etapas 16.1 a 16.3 estão em produção e **passaram no teste do começo ao fim no modo de teste** (22/12/2026, resultado abaixo da 16.3). Para cobrar de verdade falta a lista "Antes de cobrar o primeiro cliente" e repetir as chaves na conta real (`docs/07-deploy.md`).

## Decisão

**Stripe Brasil, na conta PJ, como provedor único no lançamento.** O cliente paga na moeda dele e a empresa recebe em reais na Cora.

- **Brasil:** cartão no plano mensal; cartão ou Pix no plano anual.
- **Fora do Brasil:** cartão, na moeda do cliente, convertida pelo próprio Stripe (Adaptive Pricing, mais de 100 moedas).
- **Asaas** fica como segundo provedor, só se faltar Pix mensal (gatilho na decisão 4). **Paddle** fica como saída, se o imposto no exterior virar um peso.

O motivo: é a única opção que conferimos que atende "qualquer moeda" e deposita em reais numa conta brasileira com uma integração só.

**O que se perde.** O parecer de 24/11 pedia taxa abaixo de 5%, conciliação automática, NFS-e integrada e dinheiro na Cora. O Stripe não atende dois desses critérios: a taxa fica em 5,0% a 5,3% e ele não emite nota. Se a venda fosse só no Brasil, o Asaas seria a melhor escolha: mais barato, com Pix mensal e com nota. O pedido de outras moedas é o que vira a decisão.

## O que o Stripe não resolve

1. **Pix mensal automático.** A ajuda do Stripe diz que conta brasileira só recebe Pix avulso. Por isso o Pix entra no plano anual.
2. **Nota fiscal.** O Stripe não emite NFS-e. Desde 01/11/2026, empresa do Simples emite só pelo Emissor Nacional (site ou API).
3. **Imposto do país do cliente.** O Stripe processa o pagamento, mas quem vende é a empresa. O serviço em que o Stripe assume esse imposto (Managed Payments) não aceita empresa do Brasil.

## Comparação

Custo por cobrança mensal, calculado com as tarifas públicas lidas em 22/12/2026. O Paddle usa US$ 1 = R$ 6,00, a premissa do Diretor de TI.

| | Modelista R$ 69 | Confecção R$ 119 | Outras moedas | Pix mensal | NFS-e | Recebe em reais |
|---|---|---|---|---|---|---|
| **Stripe**, cartão nacional | R$ 3,63 (5,3%) | R$ 5,97 (5,0%) | Sim | Não | Não | Sim |
| **Stripe**, cartão de fora | R$ 5,01 (7,3%) | R$ 8,35 (7,0%) | Sim | n/a | Não | Sim |
| **Asaas**, cartão | R$ 2,55 (3,7%) | R$ 4,05 (3,4%) | Não confirmado | Sim | Sim, R$ 0,49 por nota | Sim |
| **Asaas**, Pix | R$ 1,99 (2,9%) | R$ 1,99 (1,7%) | Não | Sim | Sim, R$ 0,49 por nota | Sim |
| **Paddle** | R$ 6,45 (9,3%) | R$ 8,95 (7,5%) | Sim | Sim, com IOF para o cliente | Não | Não: BRL fora da lista |

- **Stripe:** 3,99% + R$ 0,39 no cartão, mais 2% se o cartão for de fora, mais 0,7% da assinatura (Billing). Pix avulso: 1,19%.
- **Anual no Pix:** R$ 8,21 sobre R$ 690 (1,2%), contra R$ 32,75 no cartão. É a cobrança mais barata de todas.
- **Asaas:** tarifas padrão, sem a promoção dos 3 primeiros meses. A documentação aceita cadastro de pagador estrangeiro, mas não achamos cobrança em outra moeda nem regra para cartão de fora.
- **Iugu**, citado no parecer de 24/11, não foi levantado nesta rodada.

## O que cada diretor disse

- **Comercial.** O preço continua o de 15/11, em reais. Lá fora, o cliente vê o valor convertido, com 2% a 4% de tarifa de câmbio embutida e paga por ele. Preço próprio em dólar ou euro é outra decisão, para quando houver cliente de fora.
- **Financeiro.** Aprova com ressalva: a taxa real (5,0% a 5,3%) fica perto dos ~5% usados no preço, mas acima do critério de 24/11 (abaixo de 5%). A diferença para o Asaas é de R$ 1 a R$ 2 por assinante no cartão e não paga uma segunda integração agora. O dinheiro cai na conta PJ, nunca na pessoal.
- **Contábil.** Aprova com um alerta de imposto, abaixo.
- **Jurídico.** Só vender depois de publicar termos de uso, privacidade e regra de cancelamento e reembolso. O contrato social ainda fala só em "Promoção de Vendas".
- **Produto.** Primeiro o Brasil, cobrando de verdade. **Outras moedas não abrem no primeiro dia:** dependem do teste da 16.0 e da conferência de imposto. O app só existe em português, então o primeiro mercado de fora é Portugal, e lá já vale o IVA europeu.
- **TI.** Sem mensalidade nova. O cartão nunca passa pelos nossos servidores: o pagamento é na página do Stripe. Vercel Pro e Supabase Pro continuam obrigatórios antes de vender (~US$ 45/mês).
- **Marketing.** Não participou. Entra quando houver data para abrir a venda.

## Alerta: o imposto pode ser 15,5%, não 6%

O preço foi pensado com 6% (Anexo III). Esse anexo está confirmado para o serviço de hoje, **não para a assinatura de software**.

Na LC 123, licenciamento de programa está no art. 18, § 5º-D, V. O § 5º-M, II manda essa atividade para o Anexo V quando a folha dos últimos 12 meses fica abaixo de 28% da receita. Pela nossa leitura, a alíquota da assinatura depende desse índice (Fator R), a confirmar com o contador.

| Sobra por mês, já sem a taxa do Stripe | Com 6% | Com 15,5% |
|---|---|---|
| Modelista R$ 69 | R$ 61,23 | R$ 54,68 |
| Confecção R$ 119, sem o custo de IA | R$ 105,89 | R$ 94,58 |

O preço aguenta os dois casos. Muda a reserva: o parecer de 24/11 separava 12% para imposto e taxa; com o Anexo V são cerca de **21%**.

Sobre venda para fora: o art. 18, § 14 tira PIS, Cofins e ISS da receita de exportação, desde que ela seja declarada à parte. Se a assinatura de um cliente de fora conta como exportação é pergunta para o contador.

## Como funciona para o cliente

1. No teste ou no plano Grátis, o dono da organização clica em **Assinar** e escolhe plano, mensal ou anual.
2. O app conta os assentos pela equipe atual (cheio e Estilista) e mostra o total.
3. Ele paga na página do Stripe, na moeda do país dele.
4. O Stripe avisa o nosso banco, e o plano libera na hora.
5. Trocar cartão, baixar recibo e cancelar ficam no portal do Stripe, aberto por **Minha conta**.

## Etapas

Regras de sempre: uma branch e um PR por etapa, a partir de `origin/main`; banco só por migração nova, com teste no PGlite; `npm run check` passando.

**16.0 · Provar na conta de teste.** O Paulo cria a conta PJ. Em modo de teste, conferir três coisas: assinatura em reais vista de outro país sai na moeda local, a renovação mantém a moeda, e o Pix aparece no pagamento avulso.
*Pronto quando:* os três resultados estão escritos aqui. Se a conversão automática falhar em assinatura, o plano B é cadastrar preços por moeda, ainda no Stripe.

**Resultado (22/12/2026, área de testes): os três passaram.** O plano B não é necessário.

| Teste | Resultado |
|---|---|
| Assinatura Modelista vista da França | € 11,87 por mês, com a opção de pagar em R$ 69 |
| Renovação, com o relógio de teste adiantado 32 dias | Paga em euro (€ 11,87); no Stripe, a cobrança continua sendo de R$ 69 |
| Assinatura vista do Brasil | R$ 69 por mês, só cartão e carteira do celular (sem Pix) |
| Anual avulso visto do Brasil, R$ 690 | Pix e cartão aparecem |

- **O valor em outra moeda muda com o câmbio.** A página avisa que "as cobranças irão variar". O preço em reais é que fica fixo; isso entra nos termos de uso.
- **Não testado:** pagar o Pix até o fim, o cartão recusado, as taxas e o depósito na Cora. A cotação da renovação saiu igual porque o relógio adianta a data, não o câmbio.
- Catálogo de testes: produtos `alinhavo_modelista`, `alinhavo_confeccao` e `alinhavo_estilista`; preços pela chave `modelista_mensal`, `modelista_anual`, `confeccao_mensal`, `confeccao_anual`, `estilista_mensal` e `estilista_anual`.

**16.1 · Banco.** `org_subscriptions` ganha o que falta: provedor e ids de cliente e assinatura, mensal ou anual, moeda, fim do período pago, cancelamento marcado e assentos cheios separados dos de Estilista (hoje há um `seats` só). Uma tabela guarda os avisos do Stripe, e cada aviso vale uma vez.
*Pronto quando:* aviso repetido ou fora de ordem não muda nada, **cortesia nunca é alterada por aviso do Stripe**, e ninguém escreve nessas colunas pelo app.

**Feita (22/12/2026), junto com a 16.2.** Migração `20261222100000_assinatura.sql`. O aviso só diz qual assinatura mudou: a função busca o estado atual no Stripe, e o banco ignora leitura mais velha que a já aplicada. Uma segunda assinatura viva na mesma organização não substitui a primeira e avisa o dono da plataforma.

**16.2 · Assinar.** Botão Assinar (só dono da organização), página de pagamento do Stripe e uma Edge Function que recebe os avisos com a assinatura conferida, no molde da `webhooks-dispatch`. O valor sai de `lib/plans.ts`, nunca do navegador. Antes de pagar, o app pede os dados da nota: nome ou razão social, CPF ou CNPJ, endereço e país. **Só o Brasil fica liberado, e a conversão de moeda fica desligada até a 16.5.**
*Pronto quando:* no modo de teste, pagar libera o plano, um aviso falso é recusado, ninguém paga sem os dados da nota e outro país não consegue assinar.

**Feita (22/12/2026).** Página `/painel/[org]/assinar`, função `stripe-webhook`, migração `20261222110000_assinar.sql`. O que ficou decidido na construção:

- O anual já pode ser assinado no cartão (renova todo ano); o anual no Pix continua na 16.4.
- O país é o que a pessoa declara nos dados da nota. Cartão emitido fora do Brasil, com CPF ou CNPJ válido, passa.
- Para o Stripe vão só o e-mail do dono e o id da organização. CPF, CNPJ e endereço ficam no nosso banco.
- Assinar no meio do teste grátis cobra na hora, e os dias que faltam não somam. A tela diz isso.
- Pagamento atrasado mantém o plano enquanto o Stripe tenta de novo; por até 15 dias (16.3).
- O CNPJ com letras é aceito, aqui e no resto do app (migração `20261222120000_cnpj_com_letras.sql`).

**16.3 · Vida da assinatura.** Portal do cliente, troca de plano e assentos que acompanham a equipe: aceitar convite ou mudar papel ajusta a cobrança, proporcional aos dias. Pagamento que falha tem 15 dias de tolerância, com aviso no app; depois o plano cai para Grátis, sem apagar nada.
*Pronto quando:* cada caso tem teste, e o convite continua mostrando o valor antes.

**Feita (22/12/2026).** Migração `20261223100000_vida_da_assinatura.sql`, função `stripe-assentos`. O que ficou decidido na construção:

- **Tolerância:** 15 dias a partir do primeiro atraso. O dono recebe um aviso no sino, e a barra da organização mostra até quando o plano vale. O pagamento entrou, o plano volta na hora, mesmo depois do prazo.
- **Assentos:** qualquer mudança na equipe chega ao Stripe em cerca de um minuto. No mensal, a diferença entra na próxima fatura; no anual, sai no cartão na hora. Com pagamento atrasado, a mudança espera ele entrar.
- **Troca de plano:** o app mostra quanto cobra hoje antes de confirmar. Descer de plano vira crédito nas próximas faturas, não devolução. O cartão recusou, nada muda.
- **Fora desta etapa:** passar de mensal para anual (ou o contrário) é pelo suporte.
- **Portal do Stripe:** cartão, recibos e cancelar no fim do período pago.
- **Última cobrança:** no mensal, quem entrou na equipe depois do último pagamento ainda é cobrado no fim do período, mesmo com o cancelamento marcado. A tela mostra o valor.

**Teste do começo ao fim (22/12/2026, modo de teste, Preview com o banco de produção, organizações "Teste Stripe" e "Teste Anual"):**

| Teste | Resultado |
|---|---|
| Assinar o Modelista mensal | R$ 69,00 pagos, plano liberado |
| Trocar para o Confecção | R$ 50,00 na hora, igual à prévia |
| Estilista aceita o convite (mensal) | Assento no Stripe em cerca de um minuto; próxima fatura de R$ 236,92, com R$ 58,92 dos dias deste mês |
| Cancelar pelo portal | Plano vale até 22/01/2027 |
| Assinar o Confecção anual | R$ 1.190,00 pagos |
| Cartão que falha (0341), com Estilista nova | R$ 589,99 recusados; plano mantido, aviso até 06/01/2027 |
| Pagar a fatura em atraso | Aviso some, assinatura ativa, renova em 22/12/2027 |

Ainda não testado no Stripe: cartão recusado já na primeira compra, a queda para o Grátis no fim do período ou dos 15 dias (coberta pelos testes automáticos) e outro país no formulário.

**16.4 · Anual no Pix.** Pagamento avulso que vale 12 meses. Não é assinatura no Stripe: o app guarda o vencimento e avisa 30, 7 e 1 dia antes. Pessoa nova no meio do ano paga a diferença até o vencimento.
*Pronto quando:* o Pix pago libera 12 meses e o vencimento sem renovação leva ao Grátis.
*Pix de teste feito em 01/01/2027* no modo de teste do Stripe, do código à devolução (resultado em `docs/07-deploy.md`). Em produção, `STRIPE_PIX` liga junto com a conta real do Stripe.

Publicada e escondida em 01/01/2027. Como ficou (decisões fechadas em 01/01/2027, a pedido do Paulo):
- O ano conta do dia do pagamento, pelo dia de Brasília. A renovação abre 60 dias antes, no mesmo plano, e soma ao que falta. Pagamento em dobro vira 24 meses.
- Cartão e Pix nunca juntos: um só abre depois que o outro termina. Trocar de plano no meio do ano é pelo suporte (o Stripe só devolve Pix até 90 dias; depois, o acerto é à mão).
- Gente nova só entra com assento pago: a diferença é o preço do ano, proporcional aos dias até o vencimento. Quem sai deixa o lugar livre, sem devolução.
- Devolução inteira ou contestação tira o plano na hora; parcial só avisa o dono da plataforma.
- **Indicação:** o primeiro pagamento no Pix faz nascer o crédito de quem indicou, como no cartão, mas o crédito não é gasto no Pix (ele entra na fatura de renovação do cartão). O programa está desligado.
- Os avisos saem só no sino e na barra do app. **O aviso por e-mail precisa existir antes do primeiro vencimento** (o app ainda não envia e-mail próprio).
- **Termos de uso:** versão de 02/01/2027, com as regras do Pix. Todo mundo aceita de novo.
- **Estilista que passa a um papel cheio sem vaga** paga o assento cheio inteiro na diferença. **Limite por Pix** (cerca de US$ 3.000): acima dele, cartão ou suporte.
- **Excluir a conta com um ano pago** é permitido (o pagamento já foi feito), com aviso na tela de que o ano se perde e de como pedir a devolução antes.

**16.5 · Outras moedas.** Ligar a conversão, pedir o número de IVA na Europa e abrir país por país, por uma lista.
*Pronto quando:* país fora da lista vê "ainda não vendemos aí", e país aberto paga na própria moeda.

**16.6 · Descontos e nota.** O crédito de indicação vira desconto no Stripe (o primeiro pagamento chama `referral_mark_paid`). Preço fundador: a assinatura dos 10 primeiros fica presa ao preço por 12 meses. A NFS-e começa **à mão** no Emissor Nacional, com uma lista do que falta emitir, e passa para a API quando pesar (referência: 20 notas por mês).
*Pronto quando:* toda cobrança paga aparece na lista até ter o número da nota.

**Lista de notas em produção (22/12/2026) e testada com o Stripe no modo de teste:** o evento `invoice.paid` foi ligado no webhook de teste e uma fatura de R$ 589,99 da "Teste Anual", reenviada, entrou com os dados da nota. Na conta real, ligar o mesmo evento antes da primeira venda (`docs/07`). Migração `20261223120000_notas_a_emitir.sql`, tela *Superadmin → Notas*. O que ficou decidido na construção:

- Cada cobrança paga entra uma vez, com a cópia do nome, CPF ou CNPJ e endereço. Sem esses dados ela entra do mesmo jeito, com aviso.
- Sai da lista com número, série e dia da nota, ou com o motivo de não ter nota. "Corrigir" devolve para a lista; a auditoria guarda o número anterior.
- O valor é o que foi pago. Crédito usado (de quem desceu de plano) não gera outra cobrança na lista.
- As cobranças de teste ficam numa aba separada, para ninguém emitir nota delas.
- Só o dono da plataforma vê (CPF e endereço); o suporte não.
- **Suposição a confirmar com o contador:** uma nota por cobrança, pelo valor cheio.
- **À mão, por enquanto:** devolução feita no Stripe não aparece na lista. Antes da nota, use "Não precisa de nota"; depois dela, é preciso cancelar a nota no emissor.

**Preço fundador programado (22/12/2026).** Migração `20261224130000_preco_fundador.sql`. Não é desconto: é a garantia do preço de lançamento por 12 meses. O que ficou decidido na construção:

- Cliente = organização. A vaga é dada no primeiro pagamento, por ordem, e os 12 meses contam desse dia. Cortesia, teste grátis e a área de testes do Stripe não gastam vaga.
- Enquanto há vaga, quem ainda não assinou também vê e paga o preço de lançamento, mesmo que a tabela suba antes da décima venda.
- A garantia é do **preço por pessoa**: vale ao trocar de plano, ao chamar mais gente e ao voltar depois de cancelar, dentro dos 12 meses. A vaga não passa para outro cliente.
- O dono vê a garantia em *Assinar*; o superadmin vê as vagas ocupadas em *Clientes* e recebe um aviso no sino a cada fundador. No décimo, tirar a frase da página de preços.
- **Subir o preço não muda quem já assina, fundador ou não:** cada assinatura guarda no Stripe o preço que contratou. Reajustar os antigos, inclusive os fundadores depois dos 12 meses, é uma decisão e um trabalho à parte. Ao subir a tabela, conferir também o valor no convite, em Resultados e no superadmin, que usam o preço de tabela.
- **Número de vagas:** 10 (decisão de 15/11, na página de preços). O registro de 24/11 em `dados/dados.js` fala em 50; vale 10 até o Paulo dizer o contrário.

**Desconto da indicação programado (31/12/2026), ainda não testado no Stripe.** Migrações `20261231190000_desconto_da_indicacao.sql` e `20261231200000_travas_da_indicacao.sql`; o programa continua **desligado**. Como funciona:

- O crédito nasce na primeira cobrança paga da organização. Cobrança de teste, teste grátis, cortesia e fatura zerada não geram crédito, e o aviso repetido do Stripe não duplica.
- O desconto entra na **renovação**. O Stripe deixa a fatura em rascunho por cerca de uma hora, e nesse tempo a `stripe-webhook` põe nela um item negativo, "Desconto por indicação". Nada de cupom na assinatura: o preço contratado e o preço fundador não mudam.
- O crédito só vira "usado" quando a fatura é paga com o desconto nela. Fatura anulada, incobrável ou de assinatura encerrada devolve o crédito.
- Quem ainda não assina guarda o crédito. Quem tem várias organizações usa na que renovar primeiro.
- A nota fiscal sai pelo valor pago, já com o desconto. Fatura zerada pelo desconto não gera nota.
- *Minha conta* mostra cada desconto como pendente, usado em parte ou já usado.

**Travas contra prejuízo e má-fé (pedido do Paulo, 31/12/2026):**

- **Espera de 45 dias.** O crédito só vale depois dela, se a organização indicada continuou assinando e em dia. No mensal, a segunda cobrança já entrou. Cancelou antes: o crédito cai.
- **Devolução inteira ou contestação** do pagamento cancela o crédito que ele fez nascer.
- **Documento da nota.** O CPF ou CNPJ não pode ser o de quem indicou nem o de quem já foi cliente. Filial conta como a mesma empresa.
- **Teto em reais por mensalidade** (começa em R$ 30,00) e **limite de indicações premiadas por ano** (começa em 12), que o dono muda em *Superadmin → Indicações*. O teto de um crédito é o do dia em que ele nasceu.
- A tela mostra o custo máximo das regras e avisa quando uma indicação pode dar prejuízo. O dono cancela um desconto suspeito, com motivo, e a auditoria guarda.

**Recomendação de valores:** R$ 30,00 fixos para cada lado, em 1 mensalidade. Custa até R$ 60,00 por indicação, e o plano mais barato deixa cerca de R$ 109,00 em 2 mensalidades, já sem taxa e imposto (estimativa de 21%).

Passo a passo do teste em `docs/07-deploy.md` ("Teste do desconto da indicação").

**A decidir pelo Paulo antes de ligar o programa.** Em cada ponto está feita a opção mais simples:

1. **Desconto de quem foi indicado.** Entra na primeira renovação depois da espera de 45 dias (no mensal, a terceira cobrança). O texto do convite dizia "primeira mensalidade" e foi corrigido. No plano anual, isso é um ano depois.
2. **Plano anual.** Cada mensalidade do crédito vale 1/12 do valor do ano: "20% em 1 mensalidade" dá 1,67% no ano.
3. **Crédito maior que a mensalidade.** O desconto para no valor dela, e a sobra se perde.
4. **Vários créditos.** Um por mensalidade, do mais antigo para o mais novo; não somam na mesma.
5. **De quem é o crédito.** De quem preencheu os dados da nota, se ainda é dono; senão, do dono mais antigo.
6. **Pessoa indicada que apaga a conta.** O crédito de quem indicou some junto, mesmo sem ter sido usado.
7. **Prazo.** O crédito não vence.
8. **Resto muito pequeno.** Se o desconto deixar menos que o mínimo de cobrança do Stripe, o resto vai para o saldo do cliente e entra na fatura seguinte.

## Antes de cobrar o primeiro cliente

- [ ] Contador contratado e as perguntas de `contador/2026-12-22 assinatura do Alinhavo e Stripe.md` respondidas
- [ ] Termos de uso, privacidade e regra de reembolso publicados
- [ ] Contrato social com software no objeto
- [ ] Vercel Pro, Supabase Pro, domínio e e-mail próprios
- [ ] Pendências do Simples regularizadas
- [ ] Etapas 16.0 a 16.3 e a lista de notas da 16.6 prontas (o anual no Pix, 16.4, pode chegar logo depois)

## Decisões do Paulo

1. **Stripe como provedor único no lançamento.** **Aprovado em 22/12/2026.**
2. **Quem paga a conversão lá fora.** *Proposta: o cliente (2% a 4%, já no valor mostrado).*
3. **Vender só para empresas e profissionais fora do Brasil.** *Proposta: sim.* Na Europa, a venda a empresa com número de IVA costuma passar o imposto para ela; a venda a consumidor exigiria registro nosso.
4. **Quando incluir o Asaas.** *Proposta: quando 5 interessados desistirem ou travarem por falta de Pix mensal.*
5. **Tolerância no pagamento que falha.** **15 dias, decidido em 22/12/2026** (a proposta era 7).

## Certeza de cada ponto

| Ponto | Certeza |
|---|---|
| Tarifas do Stripe e do Asaas; Managed Payments sem Brasil; liquidação em outras moedas sem Brasil | Lido na página oficial em 22/12/2026 |
| Conversão automática para conta brasileira | Testada em assinatura e na renovação, na área de testes (22/12/2026) |
| Pix Automático fora do Stripe Brasil | Ajuda oficial, sem data; outras páginas não separam o Brasil |
| Paddle sem depósito em reais e com IOF no Pix | Documentação oficial; IOF no cartão não conferido |
| Regra de IVA na Europa | Só fontes secundárias; o advogado ou contador confirma |
| Anexo V para a assinatura | Leitura nossa da lei; o contador confirma |

## Fontes

- Stripe: [preços no Brasil](https://stripe.com/br/pricing), [cartão de fora e conversão](https://stripe.com/br/payments/pricing), [Pix no Brasil](https://support.stripe.com/questions/how-to-enable-pix-as-a-payment-method-in-brazil?locale=pt-BR), [Adaptive Pricing](https://support.stripe.com/questions/adaptive-pricing), [Managed Payments: países](https://docs.stripe.com/payments/managed-payments/eligibility), [liquidação em outras moedas](https://docs.stripe.com/payouts/multi-currency-settlement)
- Asaas: [preços](https://www.asaas.com/precos-e-taxas), [notas por API](https://docs.asaas.com/docs/notas-fiscais)
- Paddle: [preços](https://www.paddle.com/pricing), [moedas](https://developer.paddle.com/concepts/sell/supported-currencies), [Pix](https://developer.paddle.com/concepts/payment-methods/pix)
- Impostos: [LC 123](https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp123.htm), [NFS-e pelo Emissor Nacional](https://www.legisweb.com.br/noticia/?id=34679), [IVA para SaaS na UE](https://www.e-resident.gov.ee/blog/posts/the-saas-founders-guide-to-eu-vat/)
