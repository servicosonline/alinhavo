/**
 * As consultas do conector de IA: o texto que a IA recebe, com as mesmas contas das telas. Puro (sem banco):
 * quem lê é `read.ts`. Números e datas saem prontos, para a IA repetir em vez de recalcular.
 */
import { activeProducts, daysLate, formatDay, PRODUCT_STATUS_LABEL, productDueState, milestoneState } from "../collection";
import {
  daysInStage,
  daysText,
  gradeText,
  isOpenStage,
  isOrderLate,
  laundryDaysLate,
  orderDaysLate,
  PRODUCTION_STAGE_LABEL,
  readSizeCounts,
  sumCounts,
  type ProductionStage,
} from "../production";
import type { ProductStatus, SketchBoardDecision } from "../supabase/database.types";

/** Erro com texto para a pessoa. Qualquer outro erro vira um texto genérico. */
export class ToolError extends Error {}

export type Membership = { orgId: string; role: string; name: string; enabled: boolean };

const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
const names = (list: readonly Membership[]) => list.map((m) => `${oneLine(m.name)} (id ${m.orgId})`).join("; ");

/** Texto escrito por alguém no sistema, numa linha só e com limite. */
export const oneLine = (s: string, max = 120) => {
  const clean = s.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
};

/**
 * De qual organização é o pedido. Sem dizer qual, só vale quando há uma única em que o conector funciona. Quem
 * confere de verdade é o banco (`ai_tool_start`).
 */
export function pickOrg(list: readonly Membership[], asked: string | undefined): Membership {
  if (list.length === 0) throw new ToolError("Você não está em nenhuma organização.");
  if (asked?.trim()) {
    const found = list.filter((m) => m.orgId === asked.trim() || norm(m.name) === norm(asked));
    if (found.length === 1) return found[0]!;
    if (found.length > 1) throw new ToolError(`Há mais de uma organização com esse nome. Repita com o id: ${names(found)}.`);
    throw new ToolError(`Não achei essa organização. As suas: ${names(list)}.`);
  }
  if (list.length === 1) return list[0]!;
  const usable = list.filter((m) => m.enabled && m.role !== "leitura");
  if (usable.length === 1) return usable[0]!;
  if (usable.length === 0) throw new ToolError("O conector de IA não está ligado em nenhuma das suas organizações. O dono liga em Configurações.");
  throw new ToolError(`Pergunte à pessoa de qual organização é e repita com ela: ${names(usable)}.`);
}

const label = (p: { name: string; reference: string | null } | null) =>
  p ? oneLine(p.reference ? `${p.reference} · ${p.name}` : p.name) : "produto";
const days = (n: number) => `${n} dia${n === 1 ? "" : "s"} de atraso`;

/** Quantos itens cada parte da resposta mostra. */
export const SHOW = 40;
/** Quantos a leitura traz do banco, no máximo; acima disso a resposta diz que há mais. */
export const READ = 500;

type InCollection = { collections: { name: string; archived_at: string | null } | null };
export type LateProduct = InCollection & {
  name: string;
  reference: string | null;
  status: ProductStatus;
  due_on: string | null;
  sketch_board_decision: SketchBoardDecision;
};
export type LateMilestone = InCollection & { title: string; due_on: string; done_at: string | null };
export type LateOrder = {
  number: number;
  stage: ProductionStage;
  due_on: string | null;
  laundry_due_on: string | null;
  products: { name: string; reference: string | null } | null;
};

function section(title: string, lines: string[], cut: boolean): string {
  if (lines.length === 0 && !cut) return `${title}: nenhum.`;
  const shown = lines.slice(0, SHOW);
  const rest = lines.length - shown.length;
  const more = cut ? "\n- e há mais, que não couberam nesta resposta." : rest > 0 ? `\n- e mais ${rest}.` : "";
  return `${title}: ${cut ? "pelo menos " : ""}${lines.length}\n${shown.map((l) => `- ${l}`).join("\n")}${more}`;
}

/** O que passou do prazo: OPs, produtos e etapas do cronograma. Coleção arquivada e produto descartado ficam de fora. */
export function lateText(
  org: string,
  data: { orders: LateOrder[]; products: LateProduct[]; milestones: LateMilestone[] },
  today: string,
): string {
  const open = <T extends InCollection>(list: T[]) => list.filter((x) => !x.collections?.archived_at);
  const where = (x: InCollection) => (x.collections ? ` · coleção ${oneLine(x.collections.name)}` : "");
  const orders = data.orders
    .map((o) => ({
      o,
      daysLate: orderDaysLate({ stage: o.stage, dueOn: o.due_on }, today),
      laundryDaysLate: laundryDaysLate({ stage: o.stage, laundryDueOn: o.laundry_due_on }, today),
    }))
    .filter(isOrderLate)
    .sort((a, b) => Math.max(b.daysLate, b.laundryDaysLate) - Math.max(a.daysLate, a.laundryDaysLate))
    .map(({ o, daysLate: late, laundryDaysLate: laundry }) =>
      [
        `OP ${o.number} · ${label(o.products)} · em ${PRODUCTION_STAGE_LABEL[o.stage]}`,
        late > 0 && `entrega era ${formatDay(o.due_on)}, ${days(late)}`,
        laundry > 0 && `volta da lavanderia era ${formatDay(o.laundry_due_on)}, ${days(laundry)}`,
      ]
        .filter(Boolean)
        .join(" · "),
    );
  const products = open(activeProducts(data.products))
    .filter((p) => productDueState(p.due_on, p.status, today) === "atrasada")
    .map((p) => `${label(p)}${where(p)} · em ${PRODUCT_STATUS_LABEL[p.status]} · prazo era ${formatDay(p.due_on)}, ${days(daysLate(p.due_on!, null, today))}`);
  const milestones = open(data.milestones)
    .filter((m) => milestoneState(m.due_on, m.done_at, today) === "atrasada")
    .map((m) => `${oneLine(m.title)}${where(m)} · prazo era ${formatDay(m.due_on)}, ${days(daysLate(m.due_on, m.done_at, today))}`);

  return [
    `Atrasos em ${oneLine(org)}, em ${formatDay(today)}.`,
    section("Ordens de produção atrasadas", orders, data.orders.length >= READ),
    section("Produtos atrasados", products, data.products.length >= READ),
    section("Etapas do cronograma atrasadas", milestones, data.milestones.length >= READ),
    "Não entram: coleções arquivadas, produtos descartados e o prazo das remessas às facções (esse está na tela Facções).",
  ].join("\n\n");
}

export type OrderFacts = LateOrder & {
  id: string;
  colorway_name: string | null;
  quantities: unknown;
  laundry_sent_on: string | null;
  events: { stage: ProductionStage; entered_at: string }[];
};

/** Uma OP: onde está, desde quando, a grade, os prazos e por onde passou. */
export function orderText(org: string, o: OrderFacts, link: string, today: string, now: Date): string {
  const q = readSizeCounts(o.quantities);
  const events = [...o.events].sort((a, b) => Date.parse(a.entered_at) - Date.parse(b.entered_at));
  const here = daysInStage(events.at(-1)?.entered_at ?? null, now);
  const late = orderDaysLate({ stage: o.stage, dueOn: o.due_on }, today);
  const laundry = laundryDaysLate({ stage: o.stage, laundryDueOn: o.laundry_due_on }, today);
  const day = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });
  return [
    `OP ${o.number} de ${oneLine(org)}, em ${formatDay(today)}.`,
    `Produto: ${label(o.products)}${o.colorway_name ? ` · cor ${oneLine(o.colorway_name)}` : ""}`,
    `Peças: ${sumCounts(q)}${sumCounts(q) > 0 ? ` (${gradeText(q)})` : ""}`,
    `Etapa: ${PRODUCTION_STAGE_LABEL[o.stage]}${isOpenStage(o.stage) && here !== null ? `, há ${daysText(here)}` : ""}`,
    `Entrega: ${o.due_on ? `${formatDay(o.due_on)}${late > 0 ? `, ${days(late)}` : ""}` : "sem data"}`,
    o.stage === "lavanderia" &&
      `Lavanderia: ${o.laundry_sent_on ? `saiu em ${formatDay(o.laundry_sent_on)}` : "sem data de saída"}, volta prevista ${o.laundry_due_on ? formatDay(o.laundry_due_on) : "sem data"}${laundry > 0 ? `, ${days(laundry)}` : ""}`,
    events.length > 0 && `Caminho: ${events.map((e) => `${PRODUCTION_STAGE_LABEL[e.stage]} em ${day.format(new Date(e.entered_at))}`).join(" → ")}`,
    o.stage === "faccao" && "O que está com cada facção aparece na tela da OP, não aqui.",
    `Abrir: ${link}`,
  ]
    .filter(Boolean)
    .join("\n");
}
