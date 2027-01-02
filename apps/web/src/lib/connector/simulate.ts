/**
 * "E se o tecido for a R$ 32 e a costura a R$ 9?" (conector de IA): o custo da peça com o que está cadastrado e com
 * as mudanças pedidas, pela conta da aba Materiais (`productPieceCost`), chamada duas vezes. Puro: quem lê é
 * `simulate-read.ts`. Nada é gravado, e a resposta mostra os números sem dizer o que fazer.
 */
import { costCeilingExcessCents } from "../collection";
import { formatMoney } from "../money";
import { marginOnTarget, type PieceCost } from "../piece-cost";
import { productPieceCost } from "../product-piece-cost";
import { label, norm, oneLine, ToolError } from "./tools";

export type WhatIf = {
  preco_tecido?: number;
  consumo_m?: number;
  perda_pct?: number;
  costura?: number;
  aviamentos?: readonly { nome: string; preco?: number; quantidade?: number }[];
};

type CostInput = Parameters<typeof productPieceCost>[0];
export type SimulationFacts = {
  product: CostInput["product"] & { name: string; reference: string | null; sourcing_mode: string; sketch_board_decision: string };
  fabric: { name: string; width_mm: number | null; price_cents: number | null } | null;
  doc: CostInput["doc"];
  packMarker: CostInput["packMarker"];
  lastPack: CostInput["lastPack"];
  trims: readonly { id: string; name: string; unit: string; quantity: number | string; unit_price_cents: number | null }[];
  minuteCostCents: number | null;
  productCeilingCents: number | null;
  collectionCeilingCents: number | null;
  targetPriceCents: number | null;
};

const CHOICES = 20;
const br = (n: number) => String(n).replace(".", ",");
const meters = (m: number) => `${br(m)} m`;

function toCents(reais: number): number {
  const cents = Math.round(reais * 100);
  if (Math.abs(reais * 100 - cents) > 1e-6) throw new ToolError("Os valores em reais vão só até os centavos. Confirme o valor com a pessoa.");
  return cents;
}

/** Arredonda a tantas casas; o que some no arredondamento não é um valor. */
function rounded(n: number, places: number, what: string): number {
  const r = Math.round(n * 10 ** places) / 10 ** places;
  if (!(r > 0)) throw new ToolError(`${what} precisa ser maior que zero.`);
  return r;
}

/** Precisa haver pelo menos uma mudança, e cada aviamento precisa dizer o que muda. */
export function checkWhatIf(w: WhatIf): void {
  const trims = w.aviamentos ?? [];
  if (w.preco_tecido === undefined && w.consumo_m === undefined && w.perda_pct === undefined && w.costura === undefined && trims.length === 0)
    throw new ToolError("Diga o que muda: o preço do metro do tecido, o consumo, a perda, a costura ou um aviamento.");
  for (const t of trims) if (t.preco === undefined && t.quantidade === undefined) throw new ToolError(`Diga o preço ou a quantidade nova de "${oneLine(t.nome, 60)}".`);
}

/** O aviamento pelo que a pessoa disse: nome inteiro, depois parte. Na dúvida, pergunta. */
function findTrim<T extends { name: string }>(trims: readonly T[], asked: string): T {
  const want = norm(asked);
  const names = (list: readonly T[]) => `${list.slice(0, CHOICES).map((t) => oneLine(t.name, 80)).join("; ")}${list.length > CHOICES ? `; e mais ${list.length - CHOICES}` : ""}`;
  for (const match of [(n: string) => n === want, (n: string) => want !== "" && want.split(/\s+/).every((w) => n.includes(w))]) {
    const found = trims.filter((t) => match(norm(t.name)));
    if (found.length === 1) return found[0]!;
    if (found.length > 1) throw new ToolError(`Há ${found.length} aviamentos assim neste produto: ${names(found)}. Pergunte à pessoa qual é e repita com o nome inteiro. Se os nomes forem iguais, a simulação dele só dá para fazer na tela.`);
  }
  throw new ToolError(
    trims.length === 0
      ? "Este produto não tem aviamento cadastrado, então não dá para simular um. Cadastre na aba Materiais."
      : `Não achei o aviamento "${oneLine(asked, 60)}" neste produto. Cadastrados: ${names(trims)}.`,
  );
}

type Side = { cost: PieceCost; lines: string[] };

function side(cost: PieceCost, notes: Partial<Record<PieceCost["lines"][number]["key"], string>> = {}): Side {
  const lines = cost.lines.map((l) => {
    const note = notes[l.key] ?? l.note;
    // Aviamentos sem nenhum preço somam zero na conta: aqui nunca saem como "R$ 0,00".
    if (l.key === "aviamentos" && l.cents === 0 && note) return `- ${l.label}: ${note}`;
    return `- ${l.label}: ${l.cents === null ? "sem valor" : formatMoney(l.cents)}${note ? ` (${note})` : ""}`;
  });
  return { cost, lines };
}

/** Custo incompleto é piso. */
const totalText = (c: PieceCost) => (c.complete ? formatMoney(c.totalCents) : c.totalCents > 0 ? `pelo menos ${formatMoney(c.totalCents)}` : "ainda não dá para calcular");

const block = (title: string, { cost, lines }: Side) =>
  [`${title}: ${totalText(cost)}`, ...lines, !cost.complete && `Custo incompleto. Falta: ${cost.missing.join("; ")}.`].filter(Boolean).join("\n");

function ceilingText(c: PieceCost, f: SimulationFacts, ceiling: number): string {
  const excess = costCeilingExcessCents(c.totalCents, f.productCeilingCents, f.collectionCeilingCents);
  if (excess) return c.complete ? `passa do teto em ${formatMoney(excess.excessCents)}` : `já passa do teto em pelo menos ${formatMoney(excess.excessCents)}`;
  if (!c.complete) return "não dá para dizer se cabe no teto, porque o custo está incompleto";
  return c.totalCents === ceiling ? "fica exatamente no teto" : `fica ${formatMoney(ceiling - c.totalCents)} abaixo do teto`;
}

function targetText(c: PieceCost, target: number): string {
  if (c.totalCents > target) return `o custo ${c.complete ? "" : "já "}passa do preço-alvo em ${c.complete ? "" : "pelo menos "}${formatMoney(c.totalCents - target)}`;
  const margin = c.complete ? marginOnTarget(c.totalCents, target) : null;
  return margin ? `sobram ${formatMoney(target - c.totalCents)}, ${br(margin.pct)}% do preço` : "sem margem, porque o custo está incompleto";
}

export function simulationText(org: string, f: SimulationFacts, w: WhatIf, link: string): string {
  const head = [`Simulação de custo em ${oneLine(org)}. Nada foi gravado.`, `Produto: ${label(f.product)}`];
  if (f.product.sketch_board_decision === "descartado") head.push("Atenção: este produto foi descartado na banca de croquis.");
  if (f.product.sourcing_mode === "private_label")
    return [...head, "Este produto é comprado pronto: o custo dele é o preço de compra, que o sistema não guarda. Não dá para simular por tecido e costura.", `Abrir: ${link}`].join("\n");

  const input: CostInput = { product: f.product, fabric: f.fabric, doc: f.doc, packMarker: f.packMarker, lastPack: f.lastPack, trims: f.trims, minuteCostCents: f.minuteCostCents };
  const before = productPieceCost(input);
  const line = (c: PieceCost, key: PieceCost["lines"][number]["key"]) => c.lines.find((l) => l.key === key);

  // As mudanças entram só nos dados; a conta é a mesma.
  const changes: string[] = [];
  const next: CostInput = { ...input, product: { ...f.product } };
  const notes: Parameters<typeof side>[1] = {};
  if (w.preco_tecido !== undefined) {
    const cents = toCents(w.preco_tecido);
    // Sem tecido ligado, o preço simulado ainda serve se houver consumo.
    next.fabric = { width_mm: f.fabric?.width_mm ?? null, price_cents: cents };
    const was = !f.fabric ? "sem tecido ligado" : f.fabric.price_cents === null ? "sem preço cadastrado" : formatMoney(f.fabric.price_cents);
    changes.push(`Tecido${f.fabric ? ` ${oneLine(f.fabric.name, 80)}` : ""}: de ${was} para ${formatMoney(cents)} por metro`);
  }
  if (w.consumo_m !== undefined) {
    const m = rounded(w.consumo_m, 3, "O consumo de tecido");
    // O consumo informado entra no lugar do da piloto, sem o risco na frente dele.
    next.packMarker = null;
    next.product.pilot_consumption_m = m;
    notes.tecido = `${meters(m)} informados nesta simulação`;
    changes.push(`Consumo: ${meters(m)} de tecido por peça (hoje: ${line(before, "tecido")?.note ?? "sem consumo conhecido"})`);
  }
  if (w.perda_pct !== undefined) {
    const pct = Math.round(w.perda_pct * 10) / 10;
    changes.push(`Perda de corte: de ${br(Number(f.product.waste_pct ?? 0))}% para ${br(pct)}% do tecido`);
    next.product.waste_pct = pct;
  }
  if (w.costura !== undefined) {
    const cents = toCents(w.costura);
    const was = line(before, "costura");
    next.product.sewing_cents = cents;
    notes.costura = "valor desta simulação";
    changes.push(`Costura: de ${was?.cents == null ? "sem valor cadastrado" : `${formatMoney(was.cents)}${f.product.sewing_cents === null ? " (pelo minuto costurado)" : ""}`} para ${formatMoney(cents)} por peça`);
  }
  const trims = f.trims.map((t) => ({ ...t }));
  const touched = new Set<string>();
  for (const a of w.aviamentos ?? []) {
    const t = findTrim(trims, a.nome);
    if (touched.has(t.id)) throw new ToolError(`O aviamento ${oneLine(t.name, 80)} aparece duas vezes no pedido. Repita com uma mudança só para ele.`);
    touched.add(t.id);
    const said: string[] = [];
    if (a.preco !== undefined) {
      const cents = toCents(a.preco);
      said.push(`de ${t.unit_price_cents === null ? "sem preço cadastrado" : formatMoney(t.unit_price_cents)} para ${formatMoney(cents)} por ${t.unit}`);
      t.unit_price_cents = cents;
    }
    if (a.quantidade !== undefined) {
      const q = rounded(a.quantidade, 2, "A quantidade do aviamento");
      said.push(`de ${br(Number(t.quantity))} para ${br(q)} ${t.unit} por peça`);
      t.quantity = q;
    }
    changes.push(`${oneLine(t.name, 80)}: ${said.join("; ")}`);
  }
  next.trims = trims;
  const after = productPieceCost(next);

  // Mudança que a conta não consegue usar não pode parecer "não muda nada".
  const lost: string[] = [];
  const fabricAsked = w.preco_tecido !== undefined || w.consumo_m !== undefined || w.perda_pct !== undefined;
  if (fabricAsked && line(after, "tecido")?.cents == null) lost.push("a mudança no tecido");
  for (const t of trims) if (touched.has(t.id) && t.unit_price_cents === null) lost.push(`a de ${oneLine(t.name, 80)}, que está sem preço`);

  const diff = after.totalCents - before.totalCents;
  const filled = before.missing.join() !== after.missing.join();
  const difference =
    lost.length > 0
      ? `Diferença: não dá para dizer. Não entrou na conta ${lost.join("; nem ")}.`
      : filled
        ? "Diferença: não dá para dizer. A simulação preencheu um valor que falta no cadastro, então os dois custos não têm as mesmas partes."
        : diff === 0
          ? "Diferença: nenhuma."
          : `Diferença: ${formatMoney(Math.abs(diff))} ${diff > 0 ? "a mais" : "a menos"} por peça${before.complete ? "" : ", sem contar o que falta nos dois"}.`;

  const ceiling = f.productCeilingCents ?? f.collectionCeilingCents;
  const target = f.targetPriceCents !== null && f.targetPriceCents > 0 ? f.targetPriceCents : null;
  const size = f.doc?.baseSize ?? f.lastPack?.data?.pattern?.baseSize;
  return [
    head.join("\n"),
    `O que muda:\n${changes.map((c) => `- ${c}`).join("\n")}`,
    block("Custo da peça hoje, com o que está cadastrado", side(before)),
    block("Custo da peça na simulação", side(after, notes)),
    difference,
    [
      ceiling === null
        ? "Teto de custo: não cadastrado no produto nem na coleção."
        : `Teto de custo ${f.productCeilingCents !== null ? "do produto" : "da coleção"}: ${formatMoney(ceiling)}. Hoje, ${ceilingText(before, f, ceiling)}. Na simulação, ${ceilingText(after, f, ceiling)}.`,
      target === null ? "Preço-alvo: não cadastrado." : `Preço-alvo: ${formatMoney(target)}. Hoje, ${targetText(before, target)}. Na simulação, ${targetText(after, target)}.`,
    ].join("\n"),
    `Não entram na conta: impostos, frete e despesas de venda. É uma estimativa${size ? ` no tamanho ${oneLine(size, 20)}` : ""}. Mostre os números; quem decide é a pessoa.`,
    `Abrir a aba Materiais: ${link}`,
  ].join("\n\n");
}
