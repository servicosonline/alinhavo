/**
 * Ordem de Produção (Fase 11.8): etapas, atraso, o que falta mandar para a facção,
 * tempo por etapa e o aviso "para produzir falta". Puro (sem banco nem React).
 */
import { sortSizes } from "@alinhavo/export/sizes";
import { daysLate, type ProductSourcingMode } from "./collection";
import { isMainFabricMarker, markerRoleLabel } from "./encaixe/marker-role";

export const PRODUCTION_STAGES = ["corte", "costura", "faccao", "lavanderia", "acabamento", "pronto", "cancelada"] as const;
export type ProductionStage = (typeof PRODUCTION_STAGES)[number];

/**
 * As etapas em ordem (cancelada fica fora: aparece só na lista). A lavanderia é opcional: para uma OP ou para
 * as colunas do quadro, use `stagesFor`.
 */
export const BOARD_STAGES = ["corte", "costura", "faccao", "lavanderia", "acabamento", "pronto"] as const satisfies readonly ProductionStage[];

export const PRODUCTION_STAGE_LABEL: Record<ProductionStage, string> = {
  corte: "Corte",
  costura: "Costura interna",
  faccao: "Facção",
  lavanderia: "Lavanderia",
  acabamento: "Acabamento",
  pronto: "Pronto",
  cancelada: "Cancelada",
};

export function isProductionStage(v: unknown): v is ProductionStage {
  return typeof v === "string" && (PRODUCTION_STAGES as readonly string[]).includes(v);
}

/** OP que ainda anda (pronto e cancelada saíram do fluxo). */
export function isOpenStage(stage: ProductionStage): boolean {
  return stage !== "pronto" && stage !== "cancelada";
}

/**
 * O produto passa pela lavanderia (Fase 13.9): tem briefing ou custo de lavanderia. A mesma regra de
 * `private.product_has_laundry` no banco (mudou uma, mude a outra).
 */
export function productHasLaundry(p: { laundry_briefing: string | null; laundry_cents: number | null }): boolean {
  return (p.laundry_cents ?? 0) > 0 || Boolean(p.laundry_briefing?.trim());
}

/** A OP mostra a lavanderia: o produto tem, ou a OP está ou já esteve lá (o briefing pode ter saído depois). */
export function orderHasLaundry(
  productLaundry: boolean,
  stage: ProductionStage,
  events: readonly { stage: ProductionStage }[],
): boolean {
  return productLaundry || stage === "lavanderia" || events.some((e) => e.stage === "lavanderia");
}

/** As etapas, com ou sem a lavanderia. */
export function stagesFor(laundry: boolean): ProductionStage[] {
  return BOARD_STAGES.filter((s) => laundry || s !== "lavanderia");
}

/** A etapa seguinte (null no fim, ou cancelada). */
export function nextStageOf(stage: ProductionStage, laundry: boolean): ProductionStage | null {
  const stages = stagesFor(laundry);
  const i = stages.indexOf(stage);
  return i < 0 ? null : (stages[i + 1] ?? null);
}

/**
 * Lê `{ "P": 10 }` do banco: só inteiros positivos; o resto some. As chaves saem na ordem
 * da grade (`sortSizes`): o jsonb devolve "G", "M", "P".
 */
export function readSizeCounts(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const src = raw as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const k of sortSizes(Object.keys(src))) {
    const n = Math.trunc(Number(src[k]));
    if (k.trim() && Number.isFinite(n) && n > 0) out[k] = n;
  }
  return out;
}

/** Como `readSizeCounts`, mas mantém o zero (a facção recebeu 0 de um tamanho). Sem objeto, null. */
export function readReceivedCounts(raw: unknown): Record<string, number> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const k of sortSizes(Object.keys(src))) if (k.trim()) out[k] = Math.max(0, Math.trunc(Number(src[k]) || 0));
  return out;
}

export function sumCounts(counts: Record<string, number>): number {
  return Object.values(counts).reduce((s, n) => s + n, 0);
}

/** A grade em texto: "P 10 · M 20 · G 10", na ordem dos tamanhos dados (os outros no fim, na ordem da grade). */
export function gradeText(counts: Record<string, number>, sizes: readonly string[] = []): string {
  const order = [...sizes.filter((s) => counts[s]), ...sortSizes(Object.keys(counts).filter((s) => !sizes.includes(s)))];
  return order.map((s) => `${s} ${counts[s]}`).join(" · ");
}

/** Dias de atraso da OP (0 quando no prazo, sem data, pronta ou cancelada). */
export function orderDaysLate(order: { stage: ProductionStage; dueOn: string | null }, today: string): number {
  if (!order.dueOn || !isOpenStage(order.stage)) return 0;
  return daysLate(order.dueOn, null, today);
}

/** Dias de atraso da lavanderia: só com a OP lá e passado o retorno previsto. */
export function laundryDaysLate(order: { stage: ProductionStage; laundryDueOn: string | null }, today: string): number {
  if (order.stage !== "lavanderia" || !order.laundryDueOn) return 0;
  return daysLate(order.laundryDueOn, null, today);
}

/** OP atrasada: na entrega ou na volta da lavanderia (o mesmo no total, no filtro e no quadro). */
export function isOrderLate(o: { daysLate: number; laundryDaysLate: number }): boolean {
  return o.daysLate > 0 || o.laundryDaysLate > 0;
}

/** A OP passou do corte (também a pronta) com rolo reservado e sem os metros confirmados: a baixa no estoque está pendente. */
export function rollUsagePending(stage: ProductionStage, openReservations: number): boolean {
  return openReservations > 0 && stage !== "corte" && stage !== "cancelada";
}

/**
 * O que ainda falta mandar para a facção, por tamanho: o pedido da OP menos o que já saiu
 * nas remessas dela (as canceladas não contam). Nunca negativo.
 */
export function remainingToSend(
  ordered: Record<string, number>,
  lots: { status: string; sent: Record<string, number> }[],
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [s, want] of Object.entries(ordered)) {
    const sent = lots.filter((l) => l.status !== "cancelado").reduce((acc, l) => acc + (l.sent[s] ?? 0), 0);
    out[s] = Math.max(0, want - sent);
  }
  return out;
}

export type StageEvent = { orderId: string; stage: ProductionStage; enteredAt: string };

export type StageTime = {
  stage: ProductionStage;
  /** Passagens encerradas (entrou e saiu). */
  doneCount: number;
  /** Média das passagens encerradas, em dias (null sem nenhuma). */
  avgDays: number | null;
  /** OPs paradas na etapa agora. */
  currentCount: number;
};

const DAY_MS = 86_400_000;

/**
 * Tempo por etapa a partir das entradas gravadas pelo banco. Cada entrada vale até a próxima
 * da mesma OP; a última é a etapa de agora. Pronto e cancelada não têm tempo (são o fim).
 */
export function stageTimes(events: StageEvent[]): StageTime[] {
  const byOrder = new Map<string, StageEvent[]>();
  for (const e of events) byOrder.set(e.orderId, [...(byOrder.get(e.orderId) ?? []), e]);
  const sum = new Map<ProductionStage, { n: number; ms: number; current: number }>();
  for (const list of byOrder.values()) {
    list.sort((a, b) => Date.parse(a.enteredAt) - Date.parse(b.enteredAt));
    list.forEach((e, i) => {
      const acc = sum.get(e.stage) ?? { n: 0, ms: 0, current: 0 };
      const next = list[i + 1];
      if (next) {
        acc.n += 1;
        acc.ms += Math.max(0, Date.parse(next.enteredAt) - Date.parse(e.enteredAt));
      } else {
        acc.current += 1;
      }
      sum.set(e.stage, acc);
    });
  }
  return BOARD_STAGES.filter((s) => s !== "pronto").map((stage) => {
    const a = sum.get(stage);
    return {
      stage,
      doneCount: a?.n ?? 0,
      avgDays: a && a.n > 0 ? Math.round((a.ms / a.n / DAY_MS) * 10) / 10 : null,
      currentCount: a?.current ?? 0,
    };
  });
}

/** Para onde vai a OP reaberta: a última etapa em que ela andou (sem registro, o corte). */
export function reopenStage(events: readonly { stage: ProductionStage }[]): ProductionStage {
  return events.findLast((e) => isOpenStage(e.stage))?.stage ?? "corte";
}

/** Quantos dias uma OP passou numa etapa, somando as voltas e o tempo de agora (null se nunca entrou). */
export function daysAtStage(
  events: readonly { stage: ProductionStage; enteredAt: string }[],
  stage: ProductionStage,
  now: Date = new Date(),
): number | null {
  const list = [...events].sort((a, b) => Date.parse(a.enteredAt) - Date.parse(b.enteredAt));
  if (!list.some((e) => e.stage === stage)) return null;
  const ms = list.reduce((sum, e, i) => {
    if (e.stage !== stage) return sum;
    const end = list[i + 1] ? Date.parse(list[i + 1]!.enteredAt) : now.getTime();
    return sum + Math.max(0, end - Date.parse(e.enteredAt));
  }, 0);
  return Math.floor(ms / DAY_MS);
}

/** Há quantos dias a OP está na etapa de agora (pela última entrada). */
/** Tempo em dias inteiros para a tela: "menos de 1 dia", "1 dia", "3 dias" (nunca "0 dias"). */
export function daysText(days: number): string {
  if (days < 1) return "menos de 1 dia";
  return `${days} dia${days === 1 ? "" : "s"}`;
}

export function daysInStage(enteredAt: string | null, now: Date = new Date()): number | null {
  if (!enteredAt) return null;
  return Math.max(0, Math.floor((now.getTime() - Date.parse(enteredAt)) / DAY_MS));
}

/**
 * Trava da piloto (Fase 13.4): produto de produção própria sem a piloto lacrada. O comprado pronto
 * (private label) é isento. A mesma regra dos gatilhos `*_trava_piloto` do banco.
 */
export function isPilotMissing(p: { sealed_at: string | null; sourcing_mode: ProductSourcingMode }): boolean {
  return p.sealed_at === null && p.sourcing_mode === "propria";
}

type MissingKey = "piloto" | "cor" | "risco" | "op";

const MISSING_LABEL: Record<MissingKey, string> = {
  piloto: "a piloto lacrada",
  cor: "a variante de cor (com a grade)",
  risco: "o risco do encaixe",
  op: "a Ordem de Produção",
};

export type ReadinessFacts = {
  sealed_at: string | null;
  sourcing_mode: ProductSourcingMode;
  orders: number;
  colorways: number;
  /** Riscos do tecido principal (só o do forro não basta para cortar). */
  markers: number;
};

/** O que falta para produzir, com a piloto em primeiro. O comprado pronto não passa por nada disso. */
export function productionReadiness(p: ReadinessFacts): string[] {
  if (p.sourcing_mode === "private_label") return [];
  const missing: MissingKey[] = [];
  if (isPilotMissing(p)) missing.push("piloto");
  if (p.colorways === 0) missing.push("cor");
  if (p.markers === 0) missing.push("risco");
  if (p.orders === 0) missing.push("op");
  return missing.map((k) => MISSING_LABEL[k]);
}

/** O que a confirmação mostra antes de produzir. O motivo é obrigatório só quando falta a piloto. */
export type ProductionGate = { missing: string[]; needsReason: boolean };

/** Mandar o produto para Produção: confirma quando falta qualquer coisa. */
export function statusGate(p: ReadinessFacts): ProductionGate {
  return { missing: productionReadiness(p), needsReason: isPilotMissing(p) };
}

/** Criar OP: confirma só quando falta a piloto (cor e risco a pessoa escolhe no próprio formulário). */
export function orderGate(p: Omit<ReadinessFacts, "orders">): ProductionGate {
  return isPilotMissing(p) ? { missing: productionReadiness({ ...p, orders: 1 }), needsReason: true } : { missing: [], needsReason: false };
}

/** Lê os detalhes de uma exceção da trava da piloto: o número da OP e o que mais faltava na hora. */
export function readPilotOverride(details: unknown): { orderNumber: number | null; alsoMissing: string[] } {
  const d = details && typeof details === "object" && !Array.isArray(details) ? (details as Record<string, unknown>) : {};
  const list: unknown[] = Array.isArray(d.falta) ? d.falta : [];
  return {
    orderNumber: typeof d.numero === "number" ? d.numero : null,
    alsoMissing: list.flatMap((k) => (k !== "piloto" && typeof k === "string" && Object.hasOwn(MISSING_LABEL, k) ? [MISSING_LABEL[k as MissingKey]] : [])),
  };
}

/**
 * Lê a grade digitada, tamanho a tamanho. Devolve o erro em português ou a grade (que pode vir vazia). A mesma
 * regra na prévia da nova OP e no servidor.
 */
export function readGrade(rawOf: (size: string) => string, sizes: readonly string[]): { error: string } | { quantities: Record<string, number>; total: number } {
  const quantities: Record<string, number> = {};
  for (const s of sizes) {
    const raw = rawOf(s).trim();
    if (!raw) continue;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 0 || n > 100_000) return { error: `A quantidade do ${s} precisa ser um número inteiro de 0 a 100 000.` };
    if (n > 0) quantities[s] = n;
  }
  return { quantities, total: sumCounts(quantities) };
}

/** Lê a grade do formulário (`qty_P`, `qty_M`…), com pelo menos uma peça. */
export function readGradeForm(
  fd: FormData,
  sizes: readonly string[],
): { error: string } | { quantities: Record<string, number>; total: number } {
  const grade = readGrade((s) => String(fd.get(`qty_${s}`) ?? ""), sizes);
  if ("total" in grade && grade.total < 1) return { error: "Informe pelo menos uma peça na grade." };
  return grade;
}

/**
 * Tamanhos para a grade da OP: os da variante, senão os do risco, senão os de sempre.
 * Uma lista dada (a grade do molde ou da tabela) vale como veio; as chaves de uma grade
 * lida do banco saem na ordem da grade.
 */
export function orderSizes(...sources: (Record<string, number> | string[] | null | undefined)[]): string[] {
  for (const src of sources) {
    const keys = Array.isArray(src) ? src : src ? sortSizes(Object.keys(src)) : [];
    if (keys.length > 0) return keys;
  }
  return ["PP", "P", "M", "G", "GG"];
}

export type OrderProductOption = {
  id: string;
  label: string;
  /** Tamanhos da grade: os do molde; sem ele, os das cores e do risco; sem nada, vazio. Na tela, `orderGrade`. */
  sizes: string[];
  /** Os da versão atual do molde (null sem molde, ou quando não vieram). */
  patternSizes: string[] | null;
  /** Há molde, mas os tamanhos dele não vieram: a tela avisa, porque a grade pode não ser a certa. */
  sizesUnread: boolean;
  colorways: { id: string; name: string; quantities: Record<string, number> }[];
  /** Riscos salvos: os do tecido principal primeiro (a Ordem de Corte conta as folhas por ele), o mais novo antes. */
  markers: { id: string; number: number; role: string | null }[];
  /** O que a pessoa confirma antes de criar a OP (Fase 13.4). */
  gate: ProductionGate;
  /** Criar a OP passa o produto para Produção (o banco faz, na mesma operação; Fase 14.7). */
  toProduction: boolean;
};

/**
 * Os tamanhos que o formulário mostra (Fase 20.3): os do molde (ou o que há no lugar dele) e mais os que têm peça na
 * cor escolhida ou na OP repetida. O formulário só envia os tamanhos da lista: um que ficasse de fora sumiria calado.
 */
export function orderGrade(sizes: readonly string[], ...counts: (Record<string, number> | undefined)[]): string[] {
  const extra = counts.flatMap((c) => (c ? Object.keys(c).filter((s) => c[s]! > 0) : []));
  const all = [...sizes, ...sortSizes(new Set(extra.filter((s) => !sizes.includes(s))))];
  return all.length > 0 ? all : orderSizes();
}

/** As opções do formulário de OP, a partir das linhas do banco. */
export function orderProductOptions(
  products: { id: string; name: string; reference: string | null; status: string; sealed_at: string | null; sourcing_mode: ProductSourcingMode }[],
  colorways: { id: string; product_id: string; name: string; quantities: unknown }[],
  markers: { id: string; product_id: string; number: number; demand: unknown; fabric_role: string | null }[],
  patternSizesFor: (productId: string) => { sizes: string[] | null; unread: boolean } = () => ({ sizes: null, unread: false }),
): OrderProductOption[] {
  return products.map((p) => {
    const cws = colorways
      .filter((c) => c.product_id === p.id)
      .map((c) => ({ id: c.id, name: c.name, quantities: readSizeCounts(c.quantities) }));
    const mks = markers.filter((m) => m.product_id === p.id).sort((a, b) => Number(isMainFabricMarker(b)) - Number(isMainFabricMarker(a)) || b.number - a.number);
    const pattern = patternSizesFor(p.id);
    return {
      id: p.id,
      label: p.reference ? `${p.reference} · ${p.name}` : p.name,
      sizes:
        pattern.sizes ??
        sortSizes(new Set([...cws.flatMap((c) => Object.keys(c.quantities)), ...Object.keys(mks[0] ? readSizeCounts(mks[0].demand) : {})])),
      patternSizes: pattern.sizes,
      sizesUnread: pattern.unread,
      colorways: cws,
      markers: mks.map((m) => ({ id: m.id, number: m.number, role: markerRoleLabel(m) })),
      gate: orderGate({ ...p, colorways: cws.length, markers: mks.filter(isMainFabricMarker).length }),
      toProduction: p.status !== "producao",
    };
  });
}
