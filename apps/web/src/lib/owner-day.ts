/**
 * O dia do dono (Fase 20.1, docs/25-plano-dia-do-dono.md): o que precisa dele hoje, uma linha por pendência, já
 * em ordem, com o endereço da tela em que se resolve. Puro: quem lê o banco é `owner-day-read.ts`.
 */
import { daysLate, PRODUCT_STATUS_LABEL, isDiscarded, todayInBrazil } from "./collection";
import { returnToCheck } from "./contractor-link";
import { contractorSummaries, contractorTotals, lotFromRow, lotState, type ContractorPayment } from "./contractors";
import { lateMilestones, lateOrders, lateProducts, type InCollection, type MilestoneDates, type OrderDates, type ProductDates } from "./late";
import { formatMoney } from "./money";
import { PRODUCTION_STAGE_LABEL, rollUsagePending, type ProductionStage } from "./production";

/** Por quantos dias a resposta da cliente fica na lista, contando o dia em que ela respondeu (decisão 2). */
export const CHANGES_DAYS = 14;
export const APPROVED_DAYS = 7;

type Named = { name: string; reference: string | null } | null;
export type DayLot = Parameters<typeof lotFromRow>[0] & {
  number: number;
  product_id: string;
  order_id: string | null;
  contractor_name: string;
  declared_at: string | null;
  return_checked_at: string | null;
  products: Named;
  contractors: { name: string } | null;
};
export type DayOrder = OrderDates & { id: string; number: number; products: Named };
export type DayReservation = { production_orders: { id: string; number: number; stage: ProductionStage; products: Named } | null };
export type DayApproval = {
  pattern_id: string;
  status: "pendente" | "aprovado" | "ajustes";
  created_at: string;
  decided_at: string | null;
  patterns: { name: string; archived_at: string | null } | null;
};
export type DayVersion = { pattern_id: string; created_at: string };
export type DayPatternProduct = InCollection & Pick<ProductDates, "sketch_board_decision"> & { id: string; name: string; reference: string | null; pattern_id: string | null };
export type DayProduct = ProductDates & { id: string; name: string; reference: string | null };
export type DayMilestone = MilestoneDates & { id: string; title: string; collection_id: string };

/** As linhas lidas; "falhou" = a leitura não deu certo; null = não se aplica (plano ou acesso). */
export type DayRead<T> = T | "falhou" | null;

export type OwnerDayData = {
  /** Todas as remessas da organização: o saldo sai delas. */
  lots: DayRead<DayLot[]>;
  orders: DayRead<DayOrder[]>;
  /** Reservas de rolo ainda sem os metros confirmados. */
  reservations: DayRead<DayReservation[]>;
  /** Pedidos criados ou respondidos nos últimos dias, com o que aconteceu depois com o molde. */
  approvals: DayRead<{ requests: DayApproval[]; versions: DayVersion[]; products: DayPatternProduct[] }>;
  products: DayRead<DayProduct[]>;
  milestones: DayRead<DayMilestone[]>;
  /** Todos os pagamentos; null para quem não vê valores (a RLS devolveria vazio, e a dívida sairia maior). */
  payments: DayRead<ContractorPayment[]>;
};

/** atraso = passou do prazo (o único em vermelho); acao = espera uma decisão; aviso = só para saber. */
export type DayTone = "atraso" | "acao" | "aviso";
export type DayLine = { key: string; tone: DayTone; text: string; action: string; href: string };
/** `failed`: o que não deu para carregar. Com algo aqui, lista vazia não quer dizer "tudo em dia". */
export type OwnerDay = { lines: DayLine[]; failed: string[] };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const lateDays = (n: number) => `${plural(n, "dia", "dias")} de atraso`;
const pieces = (n: number) => plural(n, "peça", "peças");
const productName = (p: Named) => (p ? (p.reference ? `${p.reference} · ${p.name}` : p.name) : "Produto");
const contractorName = (l: DayLot) => l.contractors?.name ?? l.contractor_name;
const orderDelay = (o: { daysLate: number; laundryDaysLate: number }) =>
  [o.daysLate > 0 && lateDays(o.daysLate), o.laundryDaysLate > 0 && `volta da lavanderia com ${lateDays(o.laundryDaysLate)}`].filter(Boolean).join(", ");

/** A resposta da cliente que ainda interessa, uma por molde: a última, se nada aconteceu com ele depois. */
function clientAnswers(data: Exclude<OwnerDayData["approvals"], "falhou" | null>, today: string) {
  const at = (iso: string) => Date.parse(iso);
  const productOf = new Map(data.products.flatMap((p) => (p.pattern_id ? [[p.pattern_id, p] as const] : [])));
  const last = new Map<string, DayApproval & { decided_at: string }>();
  for (const a of data.requests) {
    if (a.status === "pendente" || !a.decided_at) continue;
    const seen = last.get(a.pattern_id);
    if (!seen || at(a.decided_at) > at(seen.decided_at)) last.set(a.pattern_id, { ...a, decided_at: a.decided_at });
  }
  return [...last.values()]
    .filter((a) => {
      const product = productOf.get(a.pattern_id);
      if (a.patterns?.archived_at || (product && (isDiscarded(product) || product.collections?.archived_at))) return false;
      const days = daysLate(todayInBrazil(new Date(a.decided_at)), null, today);
      if (a.status === "aprovado") return days < APPROVED_DAYS;
      // Conta pela data, não pelo número da versão: a cliente pode responder a um link de versão antiga.
      const after = (x: { pattern_id: string; created_at: string }) => x.pattern_id === a.pattern_id && at(x.created_at) > at(a.decided_at);
      return days < CHANGES_DAYS && !data.versions.some(after) && !data.requests.some(after);
    })
    .sort((a, b) => Number(a.status === "aprovado") - Number(b.status === "aprovado") || at(b.decided_at) - at(a.decided_at))
    .map((a) => ({ ...a, product: productOf.get(a.pattern_id) ?? null }));
}

export function ownerDay(orgId: string, data: OwnerDayData, today: string): OwnerDay {
  const base = `/painel/${orgId}`;
  const failed: string[] = [];
  const read = <T>(rows: DayRead<T>, what: string): T | null => {
    if (rows === "falhou") failed.push(what);
    return rows === "falhou" ? null : rows;
  };
  const lots = read(data.lots, "as remessas às facções") ?? [];
  const orders = lateOrders(read(data.orders, "as ordens de produção") ?? [], today);
  const reservations = read(data.reservations, "os rolos reservados") ?? [];
  const approvals = read(data.approvals, "as respostas das clientes");
  const products = lateProducts(read(data.products, "os prazos dos produtos") ?? [], today);
  const milestones = lateMilestones(read(data.milestones, "o cronograma") ?? [], today);
  // O saldo precisa das duas leituras: com uma só, o número sairia errado.
  const payments = data.payments !== null && data.lots === "falhou" ? "falhou" : data.payments;
  const paid = read(payments, "o saldo das facções");

  // 1 e 2. Remessas: o retorno a conferir primeiro; a que está nos dois casos fica numa linha só, com o atraso.
  const lateOrderById = new Map(orders.map((o) => [o.row.id, o]));
  const saidWithLot = new Set<string>();
  const lotLines = lots.flatMap((l) => {
    const state = lotState(lotFromRow(l), today);
    const check = returnToCheck({ declaredAt: l.declared_at, checkedAt: l.return_checked_at, status: l.status });
    if (!check && !state.late) return [];
    const order = state.late && l.order_id ? lateOrderById.get(l.order_id) : undefined;
    if (order) saidWithLot.add(order.row.id);
    const delay = [
      state.late && `${pieces(state.pendingQty)}, ${lateDays(state.daysLate)}`,
      order && `OP nº ${order.row.number} também atrasada (${orderDelay(order)})`,
    ]
      .filter(Boolean)
      .join(" · ");
    // O número do romaneio se repete entre produtos: a linha sempre diz o produto.
    const which = `nº ${l.number} · ${productName(l.products)}`;
    const page = l.contractor_id ? `${base}/faccoes/${l.contractor_id}` : `${base}/produtos/${l.product_id}?aba=producao`;
    const line: DayLine = check
      ? {
          key: `retorno-${l.id}`,
          tone: state.late ? "atraso" : "acao",
          text: `${contractorName(l)} informou o retorno do romaneio ${which}${delay ? `: ${delay}` : ""}`,
          action: "Conferir",
          href: l.contractor_id ? `${page}#a-conferir` : page,
        }
      : {
          key: `remessa-${l.id}`,
          tone: "atraso",
          text: `Remessa ${which} · ${contractorName(l)}: ${delay}`,
          action: l.contractor_id ? "Ver a facção" : "Abrir o produto",
          href: page,
        };
    return [{ line, check, daysLate: state.daysLate, declaredAt: l.declared_at ? Date.parse(l.declared_at) : 0 }];
  });
  const toCheck = lotLines.filter((x) => x.check).sort((a, b) => a.declaredAt - b.declaredAt);
  const lateLots = lotLines.filter((x) => !x.check).sort((a, b) => b.daysLate - a.daysLate);

  // 4. Uma linha por OP, não por rolo.
  const pendingRolls = new Map(
    reservations.flatMap(({ production_orders: o }) => (o && rollUsagePending(o.stage, 1) ? [[o.id, o] as const] : [])),
  );

  const lines: DayLine[] = [
    ...toCheck.map((x) => x.line),
    ...lateLots.map((x) => x.line),
    ...orders
      .filter((o) => !saidWithLot.has(o.row.id))
      .map(
        (o): DayLine => ({
          key: `op-${o.row.id}`,
          tone: "atraso",
          text: `OP nº ${o.row.number} · ${productName(o.row.products)}: ${orderDelay(o)}, em ${PRODUCTION_STAGE_LABEL[o.row.stage]}`,
          action: "Abrir a OP",
          href: `${base}/producao/${o.row.id}`,
        }),
      ),
    ...[...pendingRolls.values()]
      .sort((a, b) => a.number - b.number)
      .map(
        (o): DayLine => ({
          key: `rolos-${o.id}`,
          tone: "acao",
          text: `OP nº ${o.number} · ${productName(o.products)}: falta confirmar os metros dos rolos`,
          action: "Confirmar",
          href: `${base}/producao/${o.id}#rolos-op`,
        }),
      ),
    ...(approvals ? clientAnswers(approvals, today) : []).map(
      (a): DayLine => ({
        key: `resposta-${a.pattern_id}`,
        tone: a.status === "ajustes" ? "acao" : "aviso",
        text: `A cliente ${a.status === "ajustes" ? "pediu ajuste" : "aprovou"}: ${a.product ? productName(a.product) : (a.patterns?.name ?? "Molde")}`,
        action: "Abrir as aprovações",
        href: a.product ? `${base}/produtos/${a.product.id}?aba=aprovacoes` : `${base}/moldes/${a.pattern_id}#aprovacoes`,
      }),
    ),
    ...products
      .toSorted((a, b) => b.daysLate - a.daysLate)
      .map(
        ({ row: p, daysLate: late }): DayLine => ({
          key: `produto-${p.id}`,
          tone: "atraso",
          text: `${productName(p)}: prazo venceu há ${plural(late, "dia", "dias")}, em ${PRODUCT_STATUS_LABEL[p.status]}`,
          action: "Abrir o produto",
          href: `${base}/produtos/${p.id}`,
        }),
      ),
    ...milestones
      .toSorted((a, b) => b.daysLate - a.daysLate)
      .map(
        ({ row: m, daysLate: late }): DayLine => ({
          key: `etapa-${m.id}`,
          tone: "atraso",
          text: `${m.title}${m.collections ? ` · coleção ${m.collections.name}` : ""}: prazo venceu há ${plural(late, "dia", "dias")}`,
          action: "Abrir o cronograma",
          href: `${base}/colecoes/${m.collection_id}?aba=cronograma`,
        }),
      ),
  ];

  // 7. O saldo, pelo conferido e facção por facção: o adiantado a uma não desconta a dívida com outra. A remessa
  // com o valor a combinar fica fora da soma, e a linha diz isso.
  if (paid) {
    const contractors = [...new Set([...lots.flatMap((l) => (l.contractor_id ? [l.contractor_id] : [])), ...paid.map((p) => p.contractorId)])];
    const summaries = [...contractorSummaries(contractors, lots.map(lotFromRow), paid, today).values()];
    const { owedCents: owed, unpricedLots } = contractorTotals(summaries);
    if (owed > 0) {
      lines.push({
        key: "saldo-faccoes",
        tone: "aviso",
        text: `Você deve ${formatMoney(owed)} a ${plural(summaries.filter((s) => s.balanceCents > 0).length, "facção", "facções")}`,
        action: "Registrar pagamento",
        href: `${base}/faccoes`,
      });
    }
    if (unpricedLots > 0) {
      lines.push({
        key: "a-combinar-faccoes",
        tone: "acao",
        text: `${plural(unpricedLots, "remessa de facção", "remessas de facção")} com o valor por peça a combinar`,
        action: "Ver as facções",
        href: `${base}/faccoes`,
      });
    }
  }
  return { lines, failed };
}
