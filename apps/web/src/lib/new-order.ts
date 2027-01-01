/**
 * Nova OP numa tela só (Fase 20.4): o risco sugerido e por quê, folhas e metros do enfesto, e se o tecido em rolos
 * basta. As folhas e os metros são os da Ordem de Corte (`@alinhavo/export/spread`). Puro: roda no navegador a cada
 * tamanho digitado.
 */
import { pliesByColor, sheetLengthMm, spreadMeters } from "@alinhavo/export/spread";
import { isMainFabricMarker, markerRoleLabel, markerStaleness, type MarkerStaleness, type MarkerVersionRow } from "./encaixe/marker-role";
import { formatRollMeters, freeRolls, renestWidths, requiredWidthMm, rollFits, type RollLike } from "./fabric-rolls";
import { readSizeCounts, sumCounts } from "./production";
import { formatCm } from "./units";

export type OrderMarker = {
  id: string;
  number: number;
  fabric_role: string | null;
  pattern_version: number;
  width_mm: number;
  used_width_mm: number | null;
  lengthMm: number;
  /** Peças de cada tamanho numa folha. */
  demand: Record<string, number>;
  /** O risco não é do molde de hoje (`markerStaleness`). */
  stale: MarkerStaleness;
};

/** Os rolos do tecido do produto. `erro`: a leitura falhou, e a tela não diz nada sobre estoque. */
export type OrderRolls =
  | { kind: "erro" }
  | { kind: "sem-tecido" }
  /** `free` já vem sem os reservados e sem os vazios (`freeRolls`); `registered` conta todos. */
  | { kind: "ok"; free: RollLike[]; registered: number };

export type OrderMarkerRow = MarkerVersionRow &
  Pick<OrderMarker, "id" | "number" | "fabric_role" | "width_mm" | "used_width_mm"> & { length_mm: number | string; demand: unknown };

/** O risco do banco para as contas daqui. `pattern` é o molde do produto; `patterns`, onde achar o outro bloco. */
export function orderMarker(
  m: OrderMarkerRow,
  pattern: { id: string; current_version: number } | null,
  patterns: readonly { id: string; current_version: number }[],
): OrderMarker {
  return {
    id: m.id,
    number: m.number,
    fabric_role: m.fabric_role,
    pattern_version: m.pattern_version,
    width_mm: m.width_mm,
    used_width_mm: m.used_width_mm,
    lengthMm: Number(m.length_mm),
    demand: readSizeCounts(m.demand),
    stale: markerStaleness(m, pattern, patterns.find((x) => x.id === m.block_pattern_id) ?? null),
  };
}

/** Os rolos livres do tecido: `reserved` são os que têm reserva aberta. */
export function freeOrderRolls(rolls: readonly RollLike[], reserved: ReadonlySet<string>): OrderRolls {
  return {
    kind: "ok",
    registered: rolls.length,
    free: freeRolls(rolls, reserved).map((r) => ({ id: r.id, lot_code: r.lot_code, width_mm: r.width_mm, meters: Number(r.meters), color: r.color })),
  };
}

const list = (items: readonly string[]) => new Intl.ListFormat("pt-BR", { type: "conjunction" }).format(items);
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Os tamanhos pedidos que o risco não corta. */
export function missingSizes(marker: Pick<OrderMarker, "demand">, quantities: Readonly<Record<string, number>>): string[] {
  return Object.keys(quantities).filter((s) => quantities[s]! > 0 && !((marker.demand[s] ?? 0) > 0));
}

export type MarkerSuggestion = {
  marker: OrderMarker | null;
  /** Por que este, ou por que nenhum. */
  why: string;
  /** Nenhum coube nos rolos: a largura para refazer o encaixe (o rolo livre mais largo). */
  renestWidthMm: number | null;
};

/**
 * O risco sugerido, na ordem do plano: do tecido principal; da versão atual do molde; com todos os tamanhos do pedido;
 * que cabe em algum rolo livre; o mais novo. Sem rolo livre para comparar, a largura não elimina ninguém.
 */
export function suggestMarker(i: {
  markers: readonly OrderMarker[];
  quantities: Readonly<Record<string, number>>;
  rolls: OrderRolls;
}): MarkerSuggestion {
  const none = (why: string, renestWidthMm: number | null = null): MarkerSuggestion => ({ marker: null, why, renestWidthMm });
  const newest = (ms: readonly OrderMarker[]) => ms.reduce((a, b) => (b.number > a.number ? b : a));

  if (i.markers.length === 0) return none("Este produto ainda não tem risco do encaixe salvo.");
  const main = i.markers.filter(isMainFabricMarker);
  if (main.length === 0) return none("Nenhum risco salvo é só do tecido principal, e é por ele que se contam as folhas.");

  const current = main.filter((m) => m.stale === null);
  if (current.length === 0) return none(staleText(newest(main)));

  const complete = current.filter((m) => missingSizes(m, i.quantities).length === 0);
  if (complete.length === 0) {
    const m = newest(current);
    return none(`Nenhum risco da versão atual do molde tem todos os tamanhos do pedido. No nº ${m.number}, o mais novo, falta ${list(missingSizes(m, i.quantities))}.`);
  }

  const free = i.rolls.kind === "ok" ? i.rolls.free : [];
  const fits = free.length === 0 ? complete : complete.filter((m) => free.some((r) => rollFits(r, requiredWidthMm(m))));
  if (fits.length === 0) {
    const m = newest(complete);
    const widest = renestWidths(free, requiredWidthMm(m))[0]!;
    return none(`O risco nº ${m.number} ocupa ${formatCm(requiredWidthMm(m)!)} cm, e o rolo livre mais largo tem ${formatCm(widest)} cm.`, widest);
  }

  const marker = newest(fits);
  const sizes = sumCounts(i.quantities) > 0 ? ", com todos os tamanhos do pedido" : "";
  const fitting = free.filter((r) => rollFits(r, requiredWidthMm(marker))).length;
  const width =
    free.length > 0
      ? `. Cabe em ${fitting} de ${free.length} ${free.length === 1 ? "rolo livre" : "rolos livres"}`
      : i.rolls.kind === "ok"
        ? ". Sem rolo livre para conferir a largura"
        : ". A largura não foi conferida com os rolos";
  const others = fits.length > 1 ? `. É o mais novo dos ${fits.length} que servem.` : ".";
  return { marker, why: `É do tecido principal e da versão atual do molde${sizes}${width}${others}`, renestWidthMm: null };
}

/** Por que o risco não é do molde de hoje, numa frase. */
export function staleText(m: Pick<OrderMarker, "number" | "stale" | "pattern_version">): string {
  switch (m.stale) {
    case "sem-molde":
      return "O produto está sem molde ligado: não dá para saber se os riscos são da versão atual.";
    case "outro-molde":
      return `O risco nº ${m.number} foi feito com outro molde, não com o que está ligado ao produto hoje.`;
    case "versao-antiga":
      return `O risco nº ${m.number} é da versão ${m.pattern_version} do molde, que mudou depois dele.`;
    case "outro-bloco":
      return `O outro bloco do molde mudou depois do risco nº ${m.number}.`;
    default:
      return "";
  }
}

/** O nome do risco na lista, com o que a pessoa precisa saber para trocar. */
export function orderMarkerLabel(m: OrderMarker, quantities: Readonly<Record<string, number>>, rolls: OrderRolls): string {
  const missing = missingSizes(m, quantities);
  const required = requiredWidthMm(m);
  const free = rolls.kind === "ok" ? rolls.free : [];
  return [
    `Risco nº ${m.number}`,
    markerRoleLabel(m),
    `${formatCm(required ?? m.width_mm)} cm`,
    m.stale === "versao-antiga" ? `molde versão ${m.pattern_version}, antiga` : m.stale === "outro-molde" ? "outro molde" : m.stale === "outro-bloco" ? "outro bloco mudou" : null,
    missing.length > 0 && `sem ${missing.join(", ")}`,
    required !== null && free.length > 0 && !free.some((r) => rollFits(r, required)) && "não cabe nos rolos livres",
  ]
    .filter(Boolean)
    .join(" · ");
}

export type OrderSpread = { plies: number; meters: number; sheetLengthMm: number; overcut: Record<string, number>; missingSizes: string[] };

/** O enfesto da OP: uma cor só, a mesma conta da Ordem de Corte (`computeSpreadPlan`). */
export function orderSpread(marker: OrderMarker, quantities: Readonly<Record<string, number>>): OrderSpread {
  const r = pliesByColor(marker.demand, [quantities]);
  return { ...r, meters: spreadMeters(r.plies, marker.lengthMm), sheetLengthMm: sheetLengthMm(marker.lengthMm) };
}

export type OrderStock =
  | { kind: "nao-conferido" | "sem-tecido" | "sem-cadastro" | "sem-livre" }
  | { kind: "nao-cabe"; requiredMm: number; widestMm: number }
  /** `missing` = 0: basta. */
  | { kind: "ok"; available: number; missing: number; rolls: number; byColor: { color: string | null; meters: number }[] };

/** O tecido em rolos para `meters` do enfesto: só rolo livre, e só o que comporta a largura ocupada pelo risco. */
export function orderStock(marker: OrderMarker, meters: number, rolls: OrderRolls): OrderStock {
  if (rolls.kind === "erro") return { kind: "nao-conferido" };
  if (rolls.kind === "sem-tecido") return { kind: "sem-tecido" };
  if (rolls.registered === 0) return { kind: "sem-cadastro" };
  if (rolls.free.length === 0) return { kind: "sem-livre" };
  const requiredMm = requiredWidthMm(marker);
  const fit = rolls.free.filter((r) => rollFits(r, requiredMm));
  if (fit.length === 0) return { kind: "nao-cabe", requiredMm: requiredMm!, widestMm: Math.max(...rolls.free.map((r) => r.width_mm)) };
  const available = round2(fit.reduce((s, r) => s + Number(r.meters), 0));
  const byColor = [...Map.groupBy(fit, (r) => r.color?.trim() || null)]
    .map(([color, rs]) => ({ color, meters: round2(rs.reduce((s, r) => s + Number(r.meters), 0)) }))
    .sort((a, b) => b.meters - a.meters);
  return { kind: "ok", available, missing: Math.max(0, round2(meters - available)), rolls: fit.length, byColor };
}

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

/**
 * O estoque em frases. `alert`: falta tecido. A cor do rolo é texto livre, então a conta não separa por ela: quando os
 * rolos não são todos da cor da OP, a tela diz quantos metros há de cada uma, e nunca "Tem tecido". `partial`: o risco
 * não tem todos os tamanhos do pedido, então os metros são só de parte dele.
 */
export function stockText(stock: OrderStock, meters: number, colorway: string | null, partial = false): { text: string; detail: string | null; alert: boolean } {
  const need = formatRollMeters(meters);
  switch (stock.kind) {
    case "nao-conferido":
      return { text: "Não foi possível conferir os rolos. Atualize a página para tentar de novo.", detail: null, alert: true };
    case "sem-tecido":
      return { text: "O produto está sem tecido ligado: não dá para comparar com os rolos.", detail: null, alert: false };
    case "sem-cadastro":
      return { text: `Nenhum rolo deste tecido cadastrado. O enfesto pede ${need}.`, detail: null, alert: false };
    case "sem-livre":
      return { text: `Nenhum rolo livre: os cadastrados já estão reservados ou foram usados. Faltam ${need}.`, detail: null, alert: true };
    case "nao-cabe":
      return {
        text: `Nenhum rolo livre serve: o risco ocupa ${formatCm(stock.requiredMm)} cm, e o rolo mais largo tem ${formatCm(stock.widestMm)} cm. Faltam ${need}.`,
        detail: null,
        alert: true,
      };
    case "ok": {
      const sameColor = colorway !== null && stock.byColor.every((c) => c.color !== null && plain(c.color) === plain(colorway));
      const noColor = stock.byColor.every((c) => c.color === null);
      const colors = sameColor || noColor ? null : `Confira a cor dos rolos: ${list(stock.byColor.map((c) => `${formatRollMeters(c.meters)} ${c.color ?? "sem cor anotada"}`))}.`;
      const have = `Você tem ${formatRollMeters(stock.available)} em rolos que servem.`;
      if (stock.missing > 0) return { text: `${have} Faltam ${formatRollMeters(stock.missing)}.`, detail: colors, alert: true };
      return { text: colors || partial ? have : `Tem tecido: ${formatRollMeters(stock.available)} em rolos que servem.`, detail: colors, alert: false };
    }
  }
}
