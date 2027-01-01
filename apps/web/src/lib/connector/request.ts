/**
 * "Dá para aceitar esse pedido?" (conector de IA): o que já está pronto, o tecido e o tempo das OPs anteriores, com as
 * contas da Nova OP. Puro: quem lê é `read.ts`. Mostra os fatos e nunca promete a data.
 */
import { spreadMeters } from "@alinhavo/export/spread";
import { daysLate, formatDay, readDay, todayInBrazil, type ProductSourcingMode } from "../collection";
import { isMainFabricMarker } from "../encaixe/marker-role";
import { formatRollMeters } from "../fabric-rolls";
import { missingSizes, orderSpread, orderStock, stockText, suggestMarker, type MarkerSuggestion, type OrderMarker, type OrderRolls } from "../new-order";
import { daysText, gradeText, productionReadiness, sumCounts } from "../production";
import { label, norm, oneLine, ToolError } from "./tools";

/** Com menos OPs prontas que isto, não há faixa de tempo que valha. */
export const MIN_PAST = 3;
/** Quantas OPs prontas, as mais novas, entram na conta do tempo. */
export const PAST_READ = 50;
/** Quantas opções a resposta lista quando o nome do produto é ambíguo. */
const CHOICES = 10;

export type RequestProduct = {
  id: string;
  name: string;
  reference: string | null;
  sealed_at: string | null;
  sourcing_mode: ProductSourcingMode;
  sketch_board_decision: string;
};

export type RequestAsk = {
  pecas?: number;
  grade?: readonly { tamanho: string; pecas: number }[];
  cor?: string;
  entrega?: string;
};

/** O produto pelo que a pessoa disse: referência, nome inteiro, depois parte dos dois. Na dúvida, pergunta. */
export function findProduct<T extends { name: string; reference: string | null }>(
  products: readonly T[],
  asked: string,
  /** O que não concluir de um produto não achado: cada ferramenta diz o seu. */
  unsure = "Isso não quer dizer que o pedido não cabe",
): T {
  const want = norm(asked);
  if (!want) throw new ToolError("Diga o nome ou a referência do produto.");
  const words = want.split(/\s+/);
  const tries: ((p: T) => boolean)[] = [
    (p) => p.reference !== null && norm(p.reference) === want,
    (p) => norm(p.name) === want || norm(label(p)) === want,
    (p) => words.every((w) => norm(`${p.reference ?? ""} ${p.name}`).includes(w)),
  ];
  for (const match of tries) {
    const found = products.filter(match);
    if (found.length === 1) return found[0]!;
    if (found.length > 1) {
      const more = found.length > CHOICES ? `; e mais ${found.length - CHOICES}` : "";
      throw new ToolError(`Há ${found.length} produtos assim. Pergunte à pessoa qual é e repita com a referência ou o nome inteiro: ${found.slice(0, CHOICES).map(label).join("; ")}${more}.`);
    }
  }
  throw new ToolError(`Não achei o produto "${oneLine(asked, 60)}". ${unsure}: repita com a referência ou com uma palavra só do nome, no singular e sem a cor, ou confira com a pessoa.`);
}

/** O que não depende do banco: a quantidade e a data. Confere antes de ler qualquer coisa. */
export function checkAsk(ask: RequestAsk, today: string): { total: number; due: string | null } {
  const grade = (ask.grade ?? []).reduce((s, g) => s + g.pecas, 0);
  const total = grade || ask.pecas || 0;
  if (total < 1) throw new ToolError("Diga quantas peças são, no total ou por tamanho.");
  if (grade && ask.pecas && grade !== ask.pecas) throw new ToolError(`A grade soma ${grade} peças, mas o total informado é ${ask.pecas}. Confirme com a pessoa qual vale.`);
  const due = readDay(ask.entrega);
  if (due === undefined) throw new ToolError("A data de entrega precisa ser um dia que existe, no formato AAAA-MM-DD.");
  if (due !== null && due < today) throw new ToolError(`A entrega em ${formatDay(due)} já passou: hoje é ${formatDay(today)}. Confirme a data com a pessoa.`);
  return { total, due };
}

/** A grade pedida com os tamanhos escritos como no sistema ("g" vira "G"). */
function gradeOf(ask: RequestAsk, known: readonly string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const g of ask.grade ?? []) {
    if (g.pecas < 1) continue;
    const size = known.find((k) => norm(k) === norm(g.tamanho)) ?? oneLine(g.tamanho, 20);
    out[size] = (out[size] ?? 0) + g.pecas;
  }
  return out;
}

export type PastOrder = { created_at: string; quantities: Record<string, number>; events: { stage: string; entered_at: string }[] };

/** Dias de calendário de cada OP, da criação à última vez em que ficou pronta. Lançada e pronta no mesmo dia não conta. */
export function pastTimes(orders: readonly PastOrder[]): { days: number; pieces: number }[] {
  return orders.flatMap((o) => {
    const done = o.events.filter((e) => e.stage === "pronto").map((e) => e.entered_at);
    if (done.length === 0) return [];
    const end = done.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a));
    const days = daysLate(todayInBrazil(new Date(o.created_at)), null, todayInBrazil(new Date(end)));
    return days > 0 ? [{ days, pieces: sumCounts(o.quantities) }] : [];
  });
}

/** Outra OP no corte, do mesmo tecido e sem rolo reservado: disputa os mesmos rolos. */
export type Rival = { number: number; quantities: Record<string, number>; marker: OrderMarker | null };

export type RequestFacts = {
  product: RequestProduct;
  ask: RequestAsk;
  colorways: { name: string; quantities: Record<string, number> }[];
  markers: OrderMarker[];
  fabric: string | null;
  rolls: OrderRolls;
  rivals: Rival[];
  /** OPs prontas deste produto e da confecção toda, as mais novas. */
  past: { product: PastOrder[]; all: PastOrder[] };
  openOrders: { total: number; product: number[] };
};

const range = (ns: readonly number[], unit: (n: number) => string) => {
  const [min, max] = [Math.min(...ns), Math.max(...ns)];
  return min === max ? unit(min) : `de ${min} a ${unit(max)}`;
};
const pieces = (n: number) => `${n} peça${n === 1 ? "" : "s"}`;
const round2 = (n: number) => Math.round(n * 100) / 100;

function fabricLines(f: RequestFacts, suggestion: MarkerSuggestion, total: number, grade: Record<string, number>, color: string | null): string[] {
  const marker = suggestion.marker;
  const perSheet = marker ? sumCounts(marker.demand) : 0;
  const out = [`Tecido: ${f.fabric ? oneLine(f.fabric) : "nenhum ligado ao produto"}`];
  if (!marker || perSheet === 0) return [...out, `Sem risco que sirva, não dá para contar o tecido. ${suggestion.why}`.trim()];

  const byGrade = sumCounts(grade) > 0;
  const plies = byGrade ? orderSpread(marker, grade).plies : Math.ceil(total / perSheet);
  const meters = spreadMeters(plies, marker.lengthMm);
  out.push(
    `Enfesto: ${plies} folha${plies === 1 ? "" : "s"} do risco nº ${marker.number}, ${formatRollMeters(meters)}. ${suggestion.why}`,
    `Cada folha corta ${gradeText(marker.demand)}: são ${pieces(plies * perSheet)} cortadas para ${total} pedidas.`,
  );
  if (!byGrade) out.push("A grade não foi informada: a conta usa a proporção desse risco. Com os tamanhos do pedido, as folhas podem mudar.");

  const stock = orderStock(marker, meters, f.rolls);
  const said = stockText(stock, meters, color);
  out.push(`Estoque: ${said.text}${said.detail ? ` ${said.detail}` : ""}`);

  if (f.rivals.length > 0) {
    const known = f.rivals.flatMap((r) =>
      r.marker && isMainFabricMarker(r.marker) && missingSizes(r.marker, r.quantities).length === 0 ? [orderSpread(r.marker, r.quantities).meters] : [],
    );
    const sum = round2(known.reduce((s, m) => s + m, 0));
    const blind = f.rivals.length - known.length;
    const shown = f.rivals.slice(0, CHOICES).map((r) => r.number).join(", ");
    const left = stock.kind === "ok" ? round2(stock.available - sum - meters) : null;
    out.push(
      [
        `Atenção: ${f.rivals.length} OP${f.rivals.length === 1 ? "" : "s"} no corte com este tecido e sem rolo reservado (nº ${shown}${f.rivals.length > CHOICES ? " e outras" : ""}).`,
        sum > 0 && `Pelo risco, ${blind > 0 ? "parte delas pede" : "pedem ao todo"} ${formatRollMeters(sum)}.`,
        blind > 0 && `${blind} sem risco que permita contar os metros.`,
        sum > 0 && left !== null && left < 0 && `Se saírem dos mesmos rolos, faltam ${formatRollMeters(-left)} para este pedido.`,
      ]
        .filter(Boolean)
        .join(" "),
    );
  }
  return out;
}

function timeLines(f: RequestFacts, total: number, due: string | null, today: string): string[] {
  const left = due === null ? null : daysLate(today, null, due);
  const out = [due === null ? "Entrega: data não informada." : left === 0 ? `Entrega: ${formatDay(due)}, hoje.` : `Entrega: ${formatDay(due)}, daqui a ${daysText(left!)}.`];
  const own = pastTimes(f.past.product);
  const useOwn = own.length >= MIN_PAST;
  const times = useOwn ? own : pastTimes(f.past.all);
  if (times.length < MIN_PAST) {
    return [...out, `Tempo: não dá para estimar. Só há ${times.length} OP${times.length === 1 ? " pronta" : "s prontas"} com tempo registrado, e são precisas ${MIN_PAST}.`];
  }
  const days = times.map((t) => t.days);
  const sizes = times.map((t) => t.pieces);
  const who = useOwn ? `As ${times.length} OPs prontas mais novas deste produto` : `Este produto tem poucas OPs prontas (${own.length}). As ${times.length} mais novas da confecção, de produtos diferentes,`;
  out.push(`Tempo: ${who} levaram ${range(days, daysText)}, da criação da OP até Pronto, com ${range(sizes, pieces)} cada.`);
  if (total > Math.max(...sizes)) out.push("Este pedido é maior que todas elas: pode levar mais.");
  if (left !== null) {
    out.push(
      left < Math.min(...days)
        ? "Prazo: mais curto que o da OP mais rápida."
        : left < Math.max(...days)
          ? "Prazo: apertado, entre a OP mais rápida e a mais demorada."
          : "Prazo: igual ou maior que o da OP mais demorada.",
    );
  }
  return out;
}

export function requestText(org: string, f: RequestFacts, link: string, today: string): string {
  const { total, due } = checkAsk(f.ask, today);
  const p = f.product;
  const grade = gradeOf(f.ask, [...f.markers.flatMap((m) => Object.keys(m.demand)), ...f.colorways.flatMap((c) => Object.keys(c.quantities))]);
  const askedColor = f.ask.cor?.trim() ? oneLine(f.ask.cor, 80) : null;
  const color = askedColor && (f.colorways.find((c) => norm(c.name) === norm(askedColor))?.name ?? null);
  const head = [
    `Pedido para avaliar em ${oneLine(org)}, em ${formatDay(today)}.`,
    `Produto: ${label(p)}${askedColor ? ` · cor ${oneLine(color ?? askedColor)}` : ""}`,
    `Peças: ${total}${sumCounts(grade) > 0 ? ` (${gradeText(grade)})` : ""}`,
  ];
  if (p.sketch_board_decision === "descartado") head.push("Atenção: este produto foi descartado na banca de croquis.");
  if (p.sourcing_mode === "private_label") {
    return [...head, `Este produto é comprado pronto: não passa por risco, corte nem OP daqui. O prazo depende do fornecedor, e o sistema não o conhece.`, `Abrir: ${link}`].join("\n");
  }

  const missing = productionReadiness({
    sealed_at: p.sealed_at,
    sourcing_mode: p.sourcing_mode,
    colorways: f.colorways.length,
    markers: f.markers.filter(isMainFabricMarker).length,
    orders: 1,
  });
  // "Tudo pronto" só quando o risco serve para este pedido e a cor pedida existe: a IA resume por esta linha.
  const suggestion = suggestMarker({ markers: f.markers, quantities: grade, rolls: f.rolls });
  const noColor = askedColor !== null && !color && f.colorways.length > 0;
  const ready: string[] = [];
  if (missing.length > 0) ready.push(`Falta antes de produzir: ${missing.join("; ")}.`);
  if (!suggestion.marker && f.markers.some(isMainFabricMarker)) ready.push("Falta um risco que sirva para este pedido.");
  if (ready.length === 0 && !noColor) ready.push("Piloto lacrada, cor e risco: prontos para este pedido.");
  if (noColor) ready.push(`A cor ${askedColor} não está cadastrada neste produto. Cadastradas: ${f.colorways.slice(0, CHOICES).map((c) => oneLine(c.name, 80)).join(", ")}.`);
  const open = f.openOrders;
  const load = [`OPs abertas na confecção agora: ${open.total}.`];
  if (open.product.length > 0) load.push(`Deste produto: nº ${open.product.slice(0, CHOICES).join(", ")}${open.product.length > CHOICES ? " e outras" : ""}. Confira se este pedido já não é uma delas.`);

  return [
    head.join("\n"),
    ready.join("\n"),
    fabricLines(f, suggestion, total, grade, color ?? askedColor).join("\n"),
    [...timeLines(f, total, due, today), ...load].join("\n"),
    "Não entram na conta: o prazo para comprar tecido, o tempo para fazer o que falta, aviamentos, e a capacidade das costureiras e das facções. Mostre os fatos; quem decide é a pessoa.",
    `Abrir a nova OP com este produto: ${link}`,
  ].join("\n\n");
}
