/**
 * Perguntas frequentes do botão "Ajuda": a pessoa procura antes de abrir a conversa com o suporte. Puro.
 * Respostas curtas, com o caminho na tela. Mudou uma tela? Atualize a resposta aqui.
 */

export interface FaqItem {
  q: string;
  a: string;
  /** Palavras que a pessoa pode digitar e não estão na pergunta. */
  tags: string;
}

export const SUPPORT_FAQ: FaqItem[] = [
  {
    q: "Como começo um molde?",
    a: "Em Moldes, clique em Novo molde. Dá para começar de um exemplo (saia, calça ou conjunto) e ajustar, de uma base sua, ou do zero com um retângulo e arrastar os pontos.",
    tags: "criar molde novo começar exemplo base",
  },
  {
    q: "Como monto a minha biblioteca de bases?",
    a: "Abra o molde pronto, já salvo, e clique em Marcar como base. Ele passa a aparecer em Começar de, no Novo molde: o molde novo nasce como cópia da versão atual da base, e mexer nele não muda a base. É do plano Modelista ou do Confecção.",
    tags: "base bases biblioteca bloco reaproveitar copiar molde",
  },
  {
    q: "Como volto para uma versão antiga do molde?",
    a: "No editor, clique em Versões. Em Comparar, a versão antiga aparece em azul tracejado por cima do molde, com a lista do que mudou. Voltar para a versão cria uma versão nova igual a ela: nenhuma é apagada. O que você ainda não salvou fica guardado neste computador e volta sozinho quando você abre o molde de novo.",
    tags: "versao versoes historico voltar restaurar comparar desfazer perdi rascunho recuperar salvar",
  },
  {
    q: "Como mexo em vários pontos do molde de uma vez?",
    a: "Segure Shift e clique nos pontos ou nas partes, ou use a ferramenta Vários e arraste um retângulo em volta dos pontos. Depois arraste um deles ou use as setas do teclado: cada toque anda 1 mm; com Shift, 1 cm. Em Andar, no painel, você digita a distância. Arrastando com Shift, o ponto segue em linha reta; com Ctrl, ele não gruda nos outros.",
    tags: "selecionar varios pontos partes setas teclado atalho mover alinhar ima",
  },
  {
    q: "Como copio a gradação para outro ponto ou outro molde?",
    a: "Clique num ponto e, na gradação dele, em Copiar para outros pontos: dá para copiar igual ou espelhado em X, para o outro lado da dobra. Para trazer a gradação de outro molde, sem nada selecionado, use Copiar a gradação de outro molde no painel Gradação: o editor casa as partes e os pontos pelo nome e mostra o que ficou de fora antes de aplicar. Os dois moldes precisam ter o tamanho base deste na grade.",
    tags: "gradacao graduar copiar ponto espelhar regra tamanhos grade",
  },
  {
    q: "Como trago um molde do Audaces ou do Lectra?",
    a: "No seu CAD, exporte o modelo em DXF-AAMA. Em Moldes, clique em Importar DXF, escolha o arquivo e confira as peças antes de criar o molde. Costuras, dobra e posição na Prova você marca no editor depois. É do plano Modelista ou do Confecção.",
    tags: "importar dxf aama astm audaces lectra cad arquivo trazer",
  },
  {
    q: "Criei o cós (ou outra parte) e ele não aparece na Prova. Por quê?",
    a: "A parte nova nasce sem o lado do corpo e sem costura. O editor avisa no painel da direita: use Escolher o lado do corpo e, depois, costure a borda dela na outra parte com Costurar com…. Se a parte fica por dentro da roupa, como a vista, o pertingal ou o saco do bolso, marque É peça interna: ela é cortada e entra na ficha, sem aparecer na Prova. O exemplo Calça completa mostra as duas coisas.",
    tags: "cos vista bolso pertingal parte solta sem costura lado do corpo peca interna prova desenho tecnico medidas",
  },
  {
    q: "Como provo o molde em 3D?",
    a: "No editor, escolha em cada parte o lado do corpo (seção Na Prova) e clique em Provar. Ligue uma tabela de medidas ao molde para o manequim ter as medidas certas.",
    tags: "prova 3d manequim vestir simular",
  },
  {
    q: "Como ponho uma estampa na roupa?",
    a: "No editor do molde, clique em Estampa, ao lado de Molde. As peças aparecem abertas e a Prova 3D ao lado. Clique em Arte nova, solte o arquivo em cima da peça ou cole com Ctrl+V. Arraste a arte para mover, puxe um canto para mudar o tamanho e use a bolinha de cima para girar: a roupa em 3D acompanha. Os botões Peito, Costas, Manga direita e os outros já põem a arte num lugar comum, numa medida inicial que você ajusta. Na faixa da barra, use Copiar para as costas. Em Camadas você esconde, copia, apaga e muda a ordem das artes. O molde não muda enquanto a Estampa está aberta.",
    tags: "estampa estampar arte logo imagem desenho silk serigrafia sublimacao dtf peito costas manga nuca faixa barra camada posicionar",
  },
  {
    q: "Como provo em plus size, petite ou 60+?",
    a: "Para tamanhos maiores, abra a tabela em Tabelas de medidas e use Estender a tabela: os tamanhos novos seguem o passo dos dois últimos e ficam marcados como estimados até você digitar a medida certa ou confirmar. Inclua os mesmos tamanhos na grade do molde. Para petite e 60+, na Prova abra o painel do corpo (Manequim ou Corpo realista, pelo corpo escolhido) e escolha o Tipo de corpo. Tudo isso é estimativa: a Prova avisa Corpo estimado, e o que vale é a medida tirada numa pessoa.",
    tags: "plus size petite idosa 60 tamanho grande estender tabela corpo estimado medidas",
  },
  {
    q: "A Prova está lenta ou travando.",
    a: "Use o Chrome ou o Edge atualizados. Na Prova, troque a qualidade para Leve. Feche outras abas pesadas. Computador com placa de vídeo ajuda bastante.",
    tags: "lento travando devagar pesado qualidade",
  },
  {
    q: "Como peço a aprovação da cliente?",
    a: "Na Prova, faça as capturas (frente, costas, lado) e clique em Pedir aprovação. Salve as alterações do editor antes. A cliente abre o link sem criar conta e aprova ou pede ajustes.",
    tags: "aprovar aprovação cliente link",
  },
  {
    q: "Como mando o andamento para a cliente?",
    a: "Na página do produto ou da coleção, clique em Enviar acompanhamento, escolha o que ela vê e mande o link (dá para mandar pelo WhatsApp).",
    tags: "acompanhamento cliente andamento link whatsapp",
  },
  {
    q: "Como exporto para o plotter?",
    a: "No editor, use Exportar: DXF-AAMA (plotters e cortadoras) ou PDF em escala real. No PDF, escolha o papel (A0, rolo de 90, 120 ou 160 cm, ou folhas A4 para emendar) e um tamanho ou o ninho, com todos os tamanhos sobrepostos. Imprima em 100% e confira o quadrado de 10 cm. O risco do encaixe sai em DXF e PLT.",
    tags: "exportar plotter dxf pdf plt imprimir a0 rolo ninho graduação",
  },
  {
    q: "Como convido alguém da equipe?",
    a: "No início da organização, clique em Equipe, convites e API, aba Convidar. Escolha o papel: modelista, estilista, só leitura ou admin. O valor de cada papel e a mensalidade com o convite aparecem antes de enviar. Marque \"Pode criar organizações próprias\" se a pessoa puder ter organizações dela; dá para mudar depois na aba Equipe, em Acessos.",
    tags: "convidar equipe usuário pessoa papel preço valor criar organização",
  },
  {
    q: "Como escolho o que cada pessoa pode fazer?",
    a: "O papel dá o ponto de partida. No convite, abra Personalizar, embaixo do papel, e marque ou desmarque os acessos: coleções, aprovação, encaixe, produção, ver valores e pagamentos às facções. Para quem já está na equipe, vá em Configurações, aba Equipe, e clique em Acessos. O preço muda só pelo papel, nunca pelas caixas. Ver valores é o que mostra preços, custos, margem e a aba Resultados: modelista e estilista começam com ele, e Só leitura começa sem. Comentários e observações aparecem para todos, então não escreva preço ali.",
    tags: "acesso acessos permissão permissões limitar bloquear equipe papel personalizar encaixe pagamento facção",
  },
  {
    q: "Quanto tempo dura o teste grátis?",
    a: "15 dias com tudo liberado, sem cartão. O aviso na barra da organização mostra quantos dias faltam. O teste vale uma vez por pessoa: a segunda organização que você criar já começa sem teste.",
    tags: "teste grátis trial dias plano",
  },
  {
    q: "Como indico um amigo?",
    a: "Em Minha conta, na parte Indique e ganhe, copie o seu link ou mande pelo WhatsApp. Vale para conta nova criada pelo link em até 30 dias, e o desconto entra quando a pessoa fizer o primeiro pagamento. Se a parte não aparecer, o programa ainda não está aberto.",
    tags: "indicar indicação amigo desconto link convite ganhar",
  },
  {
    q: "Como faço o encaixe (risco)?",
    a: "Na página do produto, abra Encaixe, informe a largura do tecido e a quantidade por tamanho e clique em Encaixar. Para ajustar, use Mexer à mão: arraste, gire ou encoste a peça (as sobrepostas ficam em vermelho e não deixam salvar). Salve o risco para a ficha técnica usar o aproveitamento medido.",
    tags: "encaixe risco aproveitamento tecido corte mexer mao arrastar girar encostar",
  },
  {
    q: "Como encaixo tecido listrado, xadrez ou malha em tubo?",
    a: "Em Tecidos, abra o tecido em Editar e, na parte No Encaixe, informe a repetição da listra ou do xadrez, a ourela e se a malha é em tubo; o Encaixe já abre com esses dados, e você pode mudar ali. Para casar a listra, o molde precisa de piques em par: no editor, marque o pique na costura e use Repetir do outro lado. Na malha em tubo, a largura é a do tecido aberto.",
    tags: "listra listrado xadrez rapport casar casamento tubular tubo malha ramado ourela encaixe",
  },
  {
    q: "Como registro a prova da piloto e lacro a peça para produção?",
    a: "Na página do produto, aba Provas, registre as provas de caimento no Diário de provas (até 3). Em Adicionar ajuste, escolha onde, o lado, o que fazer e quanto em cm (ou Não sei); foto com o ponto marcado e recado ajudam. Depois clique em Registrar 1ª prova (o botão mostra o número da vez): os ajustes vão para a modelista. Com a última prova aprovada, clique em Lacrar piloto: a ficha técnica sai junto, e sai Definitiva quando já há risco do encaixe e grade de corte. Se ainda houver ajuste em aberto, o app mostra a lista e pede a sua confirmação, porque o lacre encerra esses ajustes. Se alguma medida da piloto estiver fora da tolerância, o app pede o motivo. Sem o acesso Ver valores você lacra do mesmo jeito, e a ficha sai depois, gerada por alguém que tenha esse acesso.",
    tags: "diario prova caimento piloto lacre lacrar liberar produção ajuste foto",
  },
  {
    q: "Como a modelista recebe e responde os ajustes da prova?",
    a: "Chega um aviso no sino para quem tem o papel Modelista (sem ninguém nesse papel, para o dono e os admins). No editor do molde, o painel Ajustes da prova mostra o que foi pedido. Mude o molde, marque Feito nesta versão no que resolveu e salve: quem pediu é avisado. O que não for marcado continua em aberto. Se não for fazer, use Não vou fazer e escreva o motivo. No pedido feito pela Prova 3D aparece também Aplicar no molde, enquanto o molde está na mesma versão do pedido e sem alterações por salvar.",
    tags: "ajuste ajustes modelista aviso sino molde feito recusar aplicar versao",
  },
  {
    q: "Como confiro se o ajuste resolveu?",
    a: "Depois que a modelista salva o ajuste como feito, ele aparece no começo da próxima prova e no Diário de provas com os botões Resolveu e Ainda não. O Ainda não abre um ajuste novo, já preenchido, para a modelista. No diário dá para conferir sem registrar outra prova, inclusive depois da 3ª.",
    tags: "conferir conferencia ajuste resolveu ainda nao prova seguinte diario",
  },
  {
    q: "Como peço um ajuste no molde pela Prova 3D?",
    a: "Abra a Prova 3D do molde ligado ao produto (no Diário de provas há o link), clique numa borda da roupa e, em Ajustar o molde, digite quantos cm deslocar (positivo alonga ou alarga, negativo encurta). Clique em Ver na Prova e depois em Pedir à modelista, com um recado se quiser. O molde só muda quando a modelista salvar. O pedido fica no Diário de provas e não conta no limite de 3 provas. É preciso o acesso Coleções e produtos; alterações do editor por salvar ou piloto lacrada bloqueiam o pedido.",
    tags: "pedir pedido estilista modelista prova 3d ajuste borda manequim",
  },
  {
    q: "O que é a lista Hoje, no Início?",
    a: "É o que espera o dono ou o admin: retorno de facção a conferir, remessas e OPs atrasadas, resposta da cliente, metros de rolo a confirmar, prazos de produto e de cronograma vencidos e quanto você deve às facções. Cada linha tem um botão que leva à tela onde se resolve, e some quando a pendência acaba. Se algo não carregar, a lista avisa. Os outros papéis não veem essa lista.",
    tags: "hoje inicio pendencia pendencias atrasado atraso dono admin resumo dia",
  },
  {
    q: "Como crio uma ordem de produção (OP)?",
    a: "Em Produção, clique em Nova OP e escolha o produto, a cor, a grade e a entrega. O app sugere o risco e mostra na hora as folhas, os metros, a sobra, se o tecido dos rolos livres dá e o custo da peça. Se nenhum risco serve, ele diz por quê e leva ao encaixe. Para fazer igual a uma anterior, abra a OP e clique em Repetir OP.",
    tags: "nova op ordem produção criar repetir grade risco folhas metros tecido falta rolo",
  },
  {
    q: "Posso produzir sem a piloto lacrada?",
    a: "Pode, com o motivo escrito. Ao mudar o produto para Produção ou criar uma OP, o app mostra o que ainda falta e, sem a piloto lacrada, pede o motivo. Ele fica na aba Produção do produto, com o seu nome e a data, e a OP leva o selo Sem piloto lacrada até você lacrar. Produto comprado pronto (private label) não precisa de piloto.",
    tags: "piloto lacre lacrada motivo produção op ordem mandar mesmo assim private label",
  },
  {
    q: "Como cadastro variantes de cor (SKU) e baixo a Ordem de Corte ou Excel?",
    a: "Na página do produto, aba Produção, adicione cada variante de cor com tecido, aviamentos e grade, e clique em Baixar Ordem de Corte (PDF). Na ficha técnica, use Baixar Excel (.xlsx) para a planilha editável.",
    tags: "variante cor cartela sku ordem de corte facção excel xlsx planilha ficha",
  },
  {
    q: "Como controlo os rolos de tecido e dou baixa no que foi cortado?",
    a: "Na página do tecido, em Rolos em estoque, cadastre cada rolo com a partida, a largura útil medida no rolo e os metros. No encaixe, escolha a largura pelo rolo. Na OP, reserve os rolos que vão para a mesa; ao sair do corte, informe os metros usados de cada um e o estoque cai por eles. Sem a sua confirmação, nada sai do estoque. Rolo mais estreito que o risco não pode ser reservado: na OP, clique em Rodar o encaixe na largura do rolo, salve o risco novo e troque o Risco da OP.",
    tags: "rolo rolos estoque partida lote largura baixa metros tecido op corte reserva",
  },
  {
    q: "Como emito o Romaneio de Facção e confiro o retorno de 1ª e 2ª escolha?",
    a: "Na página do produto, aba Produção, em Romaneio de Facção (Remessa e Retorno), cadastre a facção, o valor por peça e a grade enviada. Baixe o PDF para assinar na entrega e, quando o lote voltar, preencha 1ª escolha, 2ª escolha e extravio de cada tamanho para calcular o líquido a pagar. Para ver e informar o valor por peça é preciso o acesso Ver valores; sem ele, a remessa sai com o valor \"a combinar\" e quem vê valores é avisado para informar (botão Informar valor, na OP ou na aba Produção). Se a remessa saiu de uma ordem de produção, dá para fazer tudo na própria OP, em Produção: Avisar no WhatsApp, Conferir e Baixar Romaneio. Se a facção confirmou pelo link que recebeu menos peças, a diferença aparece como não chegou, por tamanho, e não conta como peça com ela.",
    tags: "romaneio facção remessa retorno lote primeira segunda escolha perda extravio pdf costura tamanho falta não chegou recebido",
  },
  {
    q: "Como registro o que paguei à facção?",
    a: "Confira primeiro o retorno da remessa. Depois, na OP ou na página da facção, clique em Registrar pagamento e informe o valor e a data. Pela OP, o pagamento já fica ligado à remessa, e a tela mostra quanto ela vale, o que já foi pago e o saldo total da facção, o mesmo de Facções e do Início. É só um controle: a Sartelia não faz o pagamento. É preciso o acesso Pagamentos às facções.",
    tags: "pagar pagamento paguei faccao saldo devo divida registrar remessa op pix",
  },
  {
    q: "Como acompanho a peça que vai para a lavanderia?",
    a: "Preencha o briefing ou o custo de lavanderia na aba Materiais do produto, antes de lacrar a piloto. A partir daí, a OP dele ganha a etapa Lavanderia, entre Facção e Acabamento. Na OP, informe o nome da lavanderia, a saída e o retorno previsto: o quadro da Produção mostra há quantos dias ela está lá e avisa quando passa do retorno. Produto sem lavanderia não mostra a etapa.",
    tags: "lavanderia lavagem jeans estonada beneficiamento op etapa produção atraso retorno",
  },
  {
    q: "Como monto a Cartela de Cores, Moodboard e Dossiê da coleção?",
    a: "Na página da coleção, abra a aba Cartela e Moodboard para definir o conceito, cores HEX/Pantone e tecidos (ou clique em Sugerir conceito e cartela com IA). Na aba Dossiê você acompanha o funil da banca de croquis, a pirâmide de mix e o teto de custo.",
    tags: "cartela cores pantone moodboard dossie coleção mix banca croquis ia",
  },
  {
    q: "Onde foi parar o produto descartado na banca?",
    a: "Na coleção, use o filtro Descartados. Ele sai do mix, do andamento, dos atrasos e do teto de custo, mas nada é apagado. Para trazê-lo de volta, abra o menu ⋯ dele e mude a Banca de croquis.",
    tags: "descartado descartados banca croquis sumiu produto coleção mix filtro",
  },
  {
    q: "Como adiciono piques, pences ou compenso o encolhimento no molde?",
    a: "No editor 2D, selecione uma borda para inserir piques e pences. Numa borda costurada, Repetir do outro lado põe o mesmo pique na outra parte, no ponto que encontra este, e o editor avisa se os dois se desencontrarem; na perna da calça, Piques antitorção (jeans) divide os piques entre a lateral e a entreperna e já repete cada um do outro lado. Com uma parte selecionada, use Compensar encolhimento (urdume e trama %) para ampliar o molde antes do corte.",
    tags: "pique piques pence pences encolhimento lavanderia jeans molde editor antitorcao par costura",
  },
  {
    q: "Como calculo o custo-minuto de costura e monto a sequência operacional?",
    a: "Em Configurações › Geral, informe o Custo-minuto da fábrica (R$/min). Depois, na aba Materiais do produto, em Sequência operacional, adicione as etapas de costura com máquina e tempo padrão em minutos para calcular o custo pelo minuto costurado e receber um aviso se o valor pago na facção ficar abaixo. Sem o acesso Ver valores, dá para montar as etapas e os tempos, mas os custos não aparecem.",
    tags: "custo minuto costurado sequencia operacional costura maquina overloque galoneira faccao poka yoke",
  },
  {
    q: "De onde sai o custo da peça?",
    a: "Na aba Materiais, o custo usa o consumo do risco do encaixe, na largura do tecido ou de uma OP. Sem risco, vale o medido na piloto; sem piloto, uma estimativa pela área das peças. A ficha técnica faz a mesma conta. Se algo mudou depois da última ficha, a tela avisa: gere outra para os dois ficarem iguais. Para ver o custo e gerar a ficha é preciso o acesso Ver valores; sem ele, a tela, o PDF e a planilha mostram os metros e os materiais, sem os valores em reais.",
    tags: "custo peça preço consumo tecido risco encaixe piloto ficha diferente",
  },
  {
    q: "Por que a economia do encaixe está em R$ 0 em Resultados?",
    a: "Só conta o tecido cortado: a OP precisa ter o risco do encaixe e sair do corte, ou ter os metros dos rolos confirmados. Confira também se o aproveitamento do risco está preenchido em Como era antes. O que ainda não foi cortado aparece à parte, em Economia prevista.",
    tags: "resultados economia zero roi encaixe op cortada prevista aproveitamento",
  },
  {
    q: "Por que aparece \"Valor oculto para o seu acesso\"?",
    a: "Preços, custos, tetos e a economia em reais são de quem tem o acesso Ver valores; o dono e os admins sempre têm e ligam para os outros em Configurações, aba Equipe, no botão Acessos. Sem ele, a aba Resultados não aparece, e Tecidos, Coleções e Encaixe continuam com o restante (medidas, metros, aproveitamento, andamento) e os formulários não mostram os campos de valor: salvar não apaga o que já está gravado.",
    tags: "valor oculto acesso ver valores preco sumiu",
  },
  {
    q: "Esqueci a senha.",
    a: "Na tela de entrar, clique em Esqueci minha senha. Chega um link no e-mail para criar a nova.",
    tags: "senha esqueci entrar login",
  },
];

/** Sem acento e em minúsculas, para a busca achar "aprovacao" e "Aprovação". */
const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** As perguntas que combinam com o que a pessoa digitou (todas as palavras); vazio = todas. */
export function searchFaq(query: string, items: FaqItem[] = SUPPORT_FAQ): FaqItem[] {
  const words = norm(query).split(/\s+/).filter((w) => w.length >= 2);
  if (words.length === 0) return items;
  return items.filter((i) => {
    const hay = norm(`${i.q} ${i.a} ${i.tags}`);
    return words.every((w) => hay.includes(w));
  });
}

export const THREAD_STATUS_LABEL: Record<string, string> = {
  aberta: "Esperando o suporte",
  respondida: "Respondida",
  fechada: "Fechada",
};
