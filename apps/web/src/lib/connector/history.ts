/**
 * "O que já aconteceu com o vestido azul?" (conector de IA): a história de um produto em ordem de data. Puro: quem lê é
 * `history-read.ts`. Só fatos que o banco gravou; observações, motivos e nomes de pessoas não entram.
 */
import { formatDay, PRODUCT_STATUS_LABEL, todayInBrazil, type ProductSourcingMode, type ProductStatus } from "../collection";
import { gradeText, PRODUCTION_STAGE_LABEL, readSizeCounts, sumCounts, type ProductionStage } from "../production";
import type { Database, FittingResult, ProcessOverrideKind } from "../supabase/database.types";
import { label, oneLine } from "./tools";

/** Quantos fatos a resposta mostra: os mais novos. */
export const HISTORY_SHOW = 80;
/** Quantas OPs aparecem no resumo de hoje. */
const ORDERS_SHOWN = 15;

type PatternOrigin = Database["public"]["Enums"]["pattern_origin"];

export type HistoryProduct = {
  id: string;
  name: string;
  reference: string | null;
  status: ProductStatus;
  sealed_at: string | null;
  sourcing_mode: ProductSourcingMode;
  sketch_board_decision: string;
  pattern_id: string | null;
  created_at: string;
};

export type HistoryFacts = {
  product: HistoryProduct;
  /** As mais novas; com mais de `HISTORY_SHOW`, há outras no banco. */
  statuses: { id: number; status: ProductStatus; entered_at: string; backfilled: boolean }[];
  /** O molde ligado hoje e, se houver, o outro bloco da grade. */
  patterns: { id: string; block_label: "regular" | "plus" | null }[];
  versions: { id: string; pattern_id: string; number: number; origin: PatternOrigin; created_at: string }[];
  fittings: { id: string; number: number; fitted_on: string; result: FittingResult; size: string | null; pattern_id: string | null; pattern_version: number | null; created_at: string }[];
  virtuals: { id: string; number: number; size: string | null; pattern_id: string; pattern_version: number; created_at: string }[];
  seals: { id: string; revision: number; action: "lacre" | "destrave"; pattern_version: number | null; created_at: string }[];
  overrides: { id: string; kind: ProcessOverrideKind; order_id: string | null; created_at: string }[];
  orders: {
    id: string;
    number: number;
    stage: ProductionStage;
    colorway_name: string | null;
    quantities: unknown;
    due_on: string | null;
    created_at: string;
    events: { stage: string; entered_at: string }[];
  }[];
};

/**
 * `rank` desempata o que o banco grava na mesma transação (a OP, a etapa, o estágio e a exceção têm o mesmo horário):
 * cadastro, molde, prova, lacre, OP, estágio do produto, exceção.
 */
type Fact = { day: string; at: number; rank: number; order: number; text: string };

const dayOf = (instant: string) => todayInBrazil(new Date(instant));
const fact = (instant: string, rank: number, text: string, order = 0): Fact => ({ day: dayOf(instant), at: Date.parse(instant), rank, order, text });

const ORIGIN: Record<PatternOrigin, string> = { editor: "no editor", prova: "por ajuste na Prova 3D", scan: "pelo Scan", importacao: "por importação" };
const RESULT: Record<FittingResult, string> = { aprovada: "aprovada", ajustar: "pede ajustes", descartar: "para descartar" };
/** O tamanho pode ser texto digitado: só sai o que tem cara de tamanho. */
const SIZE = /^(PP|P|M|G|GG|XG|XGG|EG|EGG|G[1-5]|XS|S|L|XL|XXL|\d{1,2})$/i;
const sizeText = (size: string | null) => (size && SIZE.test(size.trim()) ? `, tamanho ${size.trim()}` : "");

const stageLabel = (stage: string) => PRODUCTION_STAGE_LABEL[stage as ProductionStage] ?? "outra etapa";

function facts(f: HistoryFacts): Fact[] {
  const blocks = new Map(f.patterns.map((p) => [p.id, f.patterns.length > 1 && p.block_label ? ` do bloco ${p.block_label}` : ""]));
  const pieceVersion = (patternId: string | null, version: number | null) => {
    if (version === null) return "";
    // Molde apagado: o banco guarda só a versão.
    if (patternId === null) return `, sobre a versão ${version} de um molde que foi apagado`;
    if (!blocks.has(patternId)) return ", sobre um molde que não é o ligado hoje";
    return `, sobre a versão ${version} do molde${blocks.get(patternId)}`;
  };
  const numberOf = new Map(f.orders.map((o) => [o.id, o.number]));
  // O estágio do cadastro é gravado junto com o produto: não é uma mudança.
  const first = f.statuses.find((s) => !s.backfilled && Date.parse(s.entered_at) === Date.parse(f.product.created_at));
  const out: Fact[] = [fact(f.product.created_at, 0, first ? `Produto cadastrado, em ${PRODUCT_STATUS_LABEL[first.status]}.` : "Produto cadastrado.")];

  for (const s of f.statuses) {
    if (s === first) continue;
    const name = PRODUCT_STATUS_LABEL[s.status];
    out.push(fact(s.entered_at, 6, s.backfilled ? `Já estava em ${name} quando o registro de estágios começou.` : `Produto passou a ${name}.`, s.id));
  }
  for (const v of f.versions) {
    out.push(fact(v.created_at, 1, `Molde: versão ${v.number}${blocks.get(v.pattern_id) ?? ""} salva ${ORIGIN[v.origin] ?? ""}.`, v.number));
  }
  for (const p of f.fittings) {
    // A data da prova é a que a pessoa informou (sem hora). A hora do registro só ordena quando é do mesmo dia.
    const at = dayOf(p.created_at) === p.fitted_on ? Date.parse(p.created_at) : Date.parse(`${p.fitted_on}T15:00:00Z`);
    const later = dayOf(p.created_at) === p.fitted_on ? "" : ` Registrada em ${formatDay(dayOf(p.created_at))}.`;
    out.push({
      day: p.fitted_on,
      at,
      rank: 2,
      order: p.number,
      text: `${p.number}ª prova física: ${RESULT[p.result] ?? "sem resultado"}${sizeText(p.size)}${pieceVersion(p.pattern_id, p.pattern_version)}.${later}`,
    });
  }
  for (const p of f.virtuals) {
    out.push(fact(p.created_at, 3, `Prova virtual (3D) nº ${p.number} registrada${sizeText(p.size)}${pieceVersion(p.pattern_id, p.pattern_version)}.`, p.number));
  }
  for (const s of f.seals) {
    const version = s.action === "lacre" && s.pattern_version !== null ? `, na versão ${s.pattern_version} do molde ligado na época` : "";
    out.push(fact(s.created_at, 4, s.action === "lacre" ? `Piloto lacrada${version}.` : "Lacre da piloto aberto.", s.revision));
  }
  for (const o of f.orders) {
    const created = o.events.length > 0 ? [...o.events].sort((a, b) => Date.parse(a.entered_at) - Date.parse(b.entered_at)) : [];
    out.push(fact(o.created_at, 5, `OP ${o.number} criada${created[0] ? `, em ${stageLabel(created[0].stage)}` : ""}.`, o.number * 1000));
    // A primeira etapa é a da criação, já dita na linha acima.
    created.slice(1).forEach((e, i) => out.push(fact(e.entered_at, 5, `OP ${o.number} passou para ${stageLabel(e.stage)}.`, o.number * 1000 + i + 1)));
  }
  for (const x of f.overrides) {
    const n = x.order_id === null ? undefined : numberOf.get(x.order_id);
    const op = n === undefined ? "" : ` ${n}`;
    const text = {
      lacre_fora_tolerancia: "a piloto foi lacrada com medidas fora da tolerância",
      op_sem_piloto: `a OP${op} foi criada sem a piloto lacrada`,
      producao_sem_piloto: "o produto foi para Produção sem a piloto lacrada",
      rolo_estreito: `baixa de um rolo mais estreito que o risco${n === undefined ? "" : `, na OP ${n}`}`,
    }[x.kind];
    out.push(fact(x.created_at, 7, `Exceção registrada: ${text ?? "outro tipo"}.`));
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.at - b.at || a.rank - b.rank || a.order - b.order);
}

function today(f: HistoryFacts): string[] {
  const p = f.product;
  const out = [
    `Hoje: estágio ${PRODUCT_STATUS_LABEL[p.status]}; ${p.sealed_at ? `piloto lacrada em ${formatDay(dayOf(p.sealed_at))}` : "piloto sem lacre"}.`,
  ];
  if (p.sketch_board_decision === "descartado") out.push("Este produto foi descartado na banca de croquis.");
  if (p.sourcing_mode === "private_label") out.push("Este produto é comprado pronto.");
  if (!p.pattern_id) out.push("Não há molde ligado a este produto, então nenhuma versão de molde aparece.");
  if (f.orders.length === 0) return [...out, "Nenhuma OP."];
  const newest = [...f.orders].sort((a, b) => b.number - a.number);
  out.push(`OPs (${f.orders.length}):`);
  for (const o of newest.slice(0, ORDERS_SHOWN)) {
    const q = readSizeCounts(o.quantities);
    out.push(
      [
        `- OP ${o.number}: ${PRODUCTION_STAGE_LABEL[o.stage]}`,
        o.colorway_name && `cor ${oneLine(o.colorway_name, 80)}`,
        sumCounts(q) > 0 && `${sumCounts(q)} peças (${gradeText(q)})`,
        o.due_on ? `entrega ${formatDay(o.due_on)}` : "sem data de entrega",
      ]
        .filter(Boolean)
        .join(" · "),
    );
  }
  if (newest.length > ORDERS_SHOWN) out.push(`- e mais ${newest.length - ORDERS_SHOWN}, mais antigas.`);
  return out;
}

export function historyText(org: string, f: HistoryFacts, link: string, now: string): string {
  const all = facts(f);
  const shown = all.slice(-HISTORY_SHOW);
  // Com os estágios cortados na leitura, o total não é conhecido.
  const cut = all.length > shown.length;
  const more = f.statuses.length > HISTORY_SHOW;
  const head = `História de ${label(f.product)}, em ${oneLine(org)}, consultada em ${formatDay(now)}.`;
  const title = cut
    ? `Os ${shown.length} fatos mais novos, do mais antigo ao mais novo. A resposta foi cortada: há ${more ? "outros" : `${all.length - shown.length}`} mais antigos que não aparecem aqui.`
    : "Em ordem, do mais antigo ao mais novo:";
  return [
    head,
    today(f).join("\n"),
    [title, ...shown.map((x) => `- ${formatDay(x.day)}: ${x.text}`)].join("\n"),
    [
      "Não entram: a resposta da cliente na aprovação, os pedidos de ajuste do molde e a conferência deles, as remessas às facções, observações, motivos escritos, quem fez cada coisa e o que foi apagado.",
      f.product.pattern_id ? "As versões são as do molde ligado hoje ao produto (com os dois blocos da grade, se houver)." : "",
      `Ver na tela: ${link}`,
    ]
      .filter(Boolean)
      .join(" "),
  ].join("\n\n");
}
