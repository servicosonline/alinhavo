/**
 * "O que preciso comprar para as OPs abertas?" (conector de IA): o tecido que falta para cortar, descontados os rolos,
 * e os aviamentos que as OPs pedem. Puro: quem lê é `purchase-read.ts`. As folhas e os metros são os da Nova OP
 * (`orderSpread`), e o rolo serve pela mesma regra da reserva (`rollFits`).
 */
import { formatDay } from "../collection";
import { isMainFabricMarker } from "../encaixe/marker-role";
import { formatRollMeters, requiredWidthMm, rollFits, type RollLike } from "../fabric-rolls";
import { freeOrderRolls, missingSizes, orderSpread, staleText, type OrderMarker } from "../new-order";
import { sumCounts } from "../production";
import { formatCm } from "../units";
import { label, norm, oneLine } from "./tools";

export type PurchaseProduct = { id: string; name: string; reference: string | null; fabric_id: string | null; sourcing_mode: string };
export type PurchaseOrder = {
  id: string;
  number: number;
  stage: string;
  due_on: string | null;
  colorway_name: string | null;
  /** O tecido escrito na variante de cor, para a pessoa conferir. */
  colorwayFabric: string | null;
  quantities: Record<string, number>;
  product: PurchaseProduct;
  /** O risco escolhido na OP. */
  marker: OrderMarker | null;
};
export type PurchaseRoll = RollLike & { fabric_id: string };
export type PurchaseReservation = { roll_id: string; order_id: string | null; used_m: number | string | null; confirmed_at: string | null };
export type PurchaseTrim = { product_id: string; name: string; quantity: number | string; unit: string };

export type PurchaseFacts = {
  /** As OPs abertas (nem prontas nem canceladas). */
  orders: PurchaseOrder[];
  fabrics: { id: string; name: string }[];
  rolls: PurchaseRoll[];
  reservations: PurchaseReservation[];
  trims: PurchaseTrim[];
};

/** Quantos itens cada lista mostra. */
const FABRICS = 15;
const ASIDE = 30;
const TRIMS = 40;
const COLORS = 10;
const NUMBERS = 20;

const round2 = (n: number) => Math.round(n * 100) / 100;
const meters = (ms: readonly number[]) => round2(ms.reduce((s, m) => s + m, 0));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const colorKey = (c: string | null | undefined) => (c?.trim() ? norm(oneLine(c, 80)) : null);
const colorName = (c: string | null | undefined, none: string) => (c?.trim() ? oneLine(c, 80) : none);

function capped<T>(items: readonly T[], max: number, line: (t: T) => string): string[] {
  const out = items.slice(0, max).map(line);
  if (items.length > max) out.push(`- e mais ${items.length - max}, que não couberam nesta resposta.`);
  return out;
}

const numbers = (orders: readonly { number: number }[]) => {
  const ns = orders.map((o) => o.number).sort((a, b) => a - b);
  return `nº ${ns.slice(0, NUMBERS).join(", ")}${ns.length > NUMBERS ? ` e mais ${ns.length - NUMBERS}` : ""}`;
};

/** Uma OP no corte com o tecido contado. */
export type CutNeed = {
  order: PurchaseOrder;
  /** Metros do enfesto pelo risco da OP. */
  need: number;
  /** Rolos reservados para ela e baixa já feita. */
  covered: number;
  /** Largura útil que o rolo precisa ter. */
  requiredMm: number | null;
  /** O que deve sobrar dos rolos reservados para ela. */
  reservedSpare: number;
  notes: string[];
};
type Sorted = { counted: CutNeed[]; aside: { order: PurchaseOrder; why: string }[]; used: PurchaseOrder[] };

/** Separa as OPs no corte: as que dá para contar, as que ficam à parte (sem inventar metro) e as já cortadas. */
export function cutNeeds(f: PurchaseFacts): Sorted {
  const out: Sorted = { counted: [], aside: [], used: [] };
  const rolls = new Map(f.rolls.map((r) => [r.id, r]));
  for (const o of f.orders.filter((x) => x.stage === "corte").sort((a, b) => a.number - b.number)) {
    const mine = f.reservations.filter((r) => r.order_id === o.id);
    const open = mine.filter((r) => r.confirmed_at === null);
    const done = mine.filter((r) => r.confirmed_at !== null);
    const usedM = meters(done.map((r) => Number(r.used_m) || 0));
    const baixa = usedM > 0 ? `baixa de ${formatRollMeters(usedM)} já feita` : null;
    const aside = (why: string) => out.aside.push({ order: o, why: baixa ? `${why} (${baixa})` : why });
    const m = o.marker;
    if (o.product.sourcing_mode === "private_label") aside("o produto é comprado pronto");
    else if (!o.product.fabric_id) aside("o produto está sem tecido ligado");
    else if (sumCounts(o.quantities) === 0) aside("a OP está sem grade");
    else if (!m) aside("não há risco escolhido na OP");
    else if (!isMainFabricMarker(m)) aside(`o risco nº ${m.number} da OP não é só do tecido principal`);
    else if (missingSizes(m, o.quantities).length > 0) aside(`o risco nº ${m.number} da OP não tem o tamanho ${missingSizes(m, o.quantities).join(", ")}`);
    else {
      const need = orderSpread(m, o.quantities).meters;
      if (!(need > 0)) {
        aside(`o risco nº ${m.number} não permite contar os metros`);
        continue;
      }
      const requiredMm = requiredWidthMm(m);
      const reserved = open.flatMap((r) => rolls.get(r.roll_id) ?? []);
      const good = reserved.filter((r) => r.fabric_id === o.product.fabric_id && rollFits(r, requiredMm));
      const notes: string[] = [];
      if (good.length < reserved.length) notes.push("tem rolo reservado de outro tecido ou mais estreito que o risco, que não foi descontado");
      if (m.stale !== null) notes.push(staleText(m).replace(/\.$/, ""));
      // Com a OP ainda no corte, a baixa só a tira da conta quando cobre o que o risco pede: pode ter sido de um rolo só.
      if (open.length === 0 && usedM >= need) {
        out.used.push(o);
        continue;
      }
      if (baixa) notes.push(`${baixa}; se o corte terminou, passe a OP de etapa`);
      const reservedM = meters(good.map((r) => Number(r.meters)));
      const covered = round2(usedM + reservedM);
      const reservedSpare = Math.max(0, Math.min(reservedM, round2(covered - need)));
      out.counted.push({ order: o, need, covered: Math.min(need, covered), requiredMm, reservedSpare, notes });
    }
  }
  return out;
}

type Line = { need: CutNeed; left: number };

/**
 * Distribui rolos livres entre as OPs: cada rolo vai inteiro para uma só. Primeiro as de risco mais largo (cabem em
 * menos rolos), depois a entrega mais próxima. De cada vez, o menor rolo que resolve; se nenhum resolve, o maior.
 */
function allocate(lines: Line[], pool: Set<RollLike>, match: (l: Line, r: RollLike) => boolean, taken: { roll: RollLike; used: number }[]) {
  const sorted = [...lines].sort(
    (a, b) =>
      (b.need.requiredMm ?? 0) - (a.need.requiredMm ?? 0) ||
      (a.need.order.due_on ?? "9999").localeCompare(b.need.order.due_on ?? "9999") ||
      a.need.order.number - b.need.order.number,
  );
  for (const line of sorted) {
    while (line.left > 0) {
      const fit = [...pool].filter((r) => rollFits(r, line.need.requiredMm) && match(line, r)).sort((a, b) => Number(a.meters) - Number(b.meters));
      const roll = fit.find((r) => Number(r.meters) >= line.left) ?? fit.at(-1);
      if (!roll) break;
      pool.delete(roll);
      const used = Math.min(line.left, Number(roll.meters));
      line.left = round2(line.left - used);
      taken.push({ roll, used });
    }
  }
}

/** Quanto falta, contando `anyColor`: rolos de outra cor ou sem cor anotada também servem. */
export function fabricShortage(needs: readonly CutNeed[], free: readonly RollLike[], anyColor: boolean) {
  const lines = needs.map((need) => ({ need, left: round2(need.need - need.covered) }));
  const pool = new Set(free);
  const taken: { roll: RollLike; used: number }[] = [];
  const colored = (l: Line) => colorKey(l.need.order.colorway_name) !== null;
  allocate(lines.filter(colored), pool, (l, r) => colorKey(r.color) === colorKey(l.need.order.colorway_name), taken);
  allocate(anyColor ? lines : lines.filter((l) => !colored(l)), pool, () => true, taken);
  const short = lines.filter((l) => l.left > 0);
  return {
    lines,
    missing: meters(short.map((l) => l.left)),
    /** A maior largura entre os riscos que ficaram sem tecido. */
    widthMm: Math.max(0, ...short.map((l) => l.need.requiredMm ?? 0)),
    rolls: taken.length,
    assigned: meters(taken.map((t) => Number(t.roll.meters))),
    spare: meters(taken.map((t) => Number(t.roll.meters) - t.used)),
    unused: [...pool],
  };
}

const byColor = (rolls: readonly RollLike[]) =>
  [...Map.groupBy(rolls, (r) => colorKey(r.color))]
    .map(([, rs]) => ({ name: colorName(rs[0]!.color, "sem cor anotada"), meters: meters(rs.map((r) => Number(r.meters))) }))
    .sort((a, b) => b.meters - a.meters);
const colorList = (rolls: readonly RollLike[]) => {
  const all = byColor(rolls);
  const more = all.length > COLORS ? ` e mais ${all.length - COLORS} cores` : "";
  return `${all.slice(0, COLORS).map((c) => `${formatRollMeters(c.meters)} ${c.name}`).join("; ")}${more}`;
};

function fabricSection(name: string, needs: readonly CutNeed[], all: readonly PurchaseRoll[], reserved: ReadonlySet<string>): string[] {
  const stock = freeOrderRolls(all, reserved);
  const free = stock.kind === "ok" ? stock.free : [];
  const need = meters(needs.map((n) => n.need));
  const covered = meters(needs.map((n) => n.covered));
  const strict = fabricShortage(needs, free, false);
  const loose = fabricShortage(needs, free, true);
  const width = (mm: number) => (mm > 0 ? `, com pelo menos ${formatCm(mm)} cm úteis` : "");

  const out = [
    `Tecido ${name} · ${plural(needs.length, "OP", "OPs")} (${numbers(needs.map((n) => n.order))})`,
    `- Os riscos pedem ${formatRollMeters(need)}.${covered > 0 ? ` Rolo reservado e baixa já feita cobrem ${formatRollMeters(covered)}.` : ""} Falta cobrir ${formatRollMeters(round2(need - covered))}.`,
  ];
  if (round2(need - covered) <= 0) return [...out, "- Nada a comprar deste tecido para essas OPs: rolos reservados e baixas já cobrem."];

  if (all.length === 0) out.push(`- Nenhum rolo deste tecido cadastrado: o sistema não sabe o que há no estoque. Sem rolo para descontar, ficam ${formatRollMeters(strict.missing)}${width(strict.widthMm)}.`);
  else if (strict.missing === 0) out.push(`- Pela metragem, os rolos livres cobrem (${plural(strict.rolls, "rolo contado", "rolos contados")}, ${formatRollMeters(strict.assigned)}).`);
  else {
    out.push(`- Falta comprar: ${formatRollMeters(strict.missing)}${width(strict.widthMm)}.`);
    if (loose.missing < strict.missing) {
      const others = strict.unused.filter((r) => needs.some((n) => rollFits(r, n.requiredMm)));
      out.push(
        `- Isso conta só rolo com a cor escrita igual à da OP. Se os outros servirem (${colorList(others)}), ${loose.missing === 0 ? "não falta" : `faltam ${formatRollMeters(loose.missing)}`}. Confira a cor antes de comprar.`,
      );
    }
  }
  const held = meters(needs.map((n) => n.reservedSpare));
  if (strict.missing > 0 && held > 0) out.push(`- Devem sobrar ${formatRollMeters(held)} em rolos reservados para outras OPs, que podem servir depois da baixa. Confira a cor e a largura antes de comprar.`);
  if (strict.spare > 0) out.push(`- Sobram ${formatRollMeters(strict.spare)} nos rolos contados, que podem servir a outra OP se ela for cortada depois e a baixa for dada.`);

  const colors = [...Map.groupBy(strict.lines, (l) => colorKey(l.need.order.colorway_name))].map(([key, ls]) => ({ key, ls }));
  if (colors.some((c) => c.key !== null)) {
    out.push(
      "- Por cor:",
      ...capped(colors, COLORS, ({ key, ls }) => {
        const left = meters(ls.map((l) => round2(l.need.need - l.need.covered)));
        const missing = meters(ls.map((l) => l.left));
        const same = key === null ? [] : free.filter((r) => colorKey(r.color) === key && ls.some((l) => rollFits(r, l.need.requiredMm)));
        const have = key === null ? "" : `; rolos livres que servem, com essa cor escrita: ${formatRollMeters(meters(same.map((r) => Number(r.meters))))}`;
        return `  - ${colorName(ls[0]!.need.order.colorway_name, "OP sem cor")}: falta cobrir ${formatRollMeters(left)}${have}; falta comprar ${formatRollMeters(missing)}`;
      }),
    );
  }
  const serve = (r: RollLike) => needs.some((n) => rollFits(r, n.requiredMm));
  const fitting = free.filter(serve);
  if (fitting.length > 0) out.push(`- Rolos livres que servem, pela cor escrita: ${colorList(fitting)}. A cor é texto livre: confira no rolo.`);
  const narrow = free.filter((r) => !serve(r));
  if (narrow.length > 0) out.push(`- Estreitos demais para esses riscos, fora da conta: ${plural(narrow.length, "rolo", "rolos")}, ${formatRollMeters(meters(narrow.map((r) => Number(r.meters))))}.`);
  return out;
}

const quantity = (hundredths: number, unit: string) => `${String(hundredths / 100).replace(".", ",")} ${unit}`;

/** Aviamentos somados por nome e unidade iguais. O sistema não tem estoque deles: só o que as OPs pedem. */
function trimLines(f: PurchaseFacts): string[] {
  const orders = f.orders.filter((o) => o.product.sourcing_mode !== "private_label");
  if (orders.length === 0) return ["Aviamentos: nenhuma OP para somar."];
  const byProduct = Map.groupBy(f.trims, (t) => t.product_id);
  const sum = new Map<string, { name: string; unit: string; total: number; cut: number }>();
  const without: PurchaseOrder[] = [];
  for (const o of orders) {
    const trims = byProduct.get(o.product.id) ?? [];
    if (trims.length === 0) without.push(o);
    for (const t of trims) {
      const name = oneLine(t.name);
      const key = `${norm(name)}|${t.unit}`;
      const row = sum.get(key) ?? { name, unit: t.unit, total: 0, cut: 0 };
      const asked = Math.round(Number(t.quantity) * 100) * sumCounts(o.quantities);
      row.total += asked;
      if (o.stage === "corte") row.cut += asked;
      sum.set(key, row);
    }
  }
  const rows = [...sum.values()].filter((r) => r.total > 0).sort((a, b) => a.name.localeCompare(b.name, "pt-BR") || a.unit.localeCompare(b.unit));
  const out =
    rows.length === 0
      ? ["Aviamentos: nenhum aviamento cadastrado nos produtos dessas OPs. Não quer dizer que não precisam."]
      : [
          "Aviamentos que as OPs abertas pedem (o sistema não tem estoque deles, então não diz quanto falta):",
          ...capped(rows, TRIMS, (r) => {
            const part = r.cut === r.total ? "" : r.cut === 0 ? " (tudo de OPs que já passaram do corte)" : ` (${quantity(r.cut, r.unit)} de OPs ainda no corte)`;
            return `- ${r.name}: ${quantity(r.total, r.unit)}${part}`;
          }),
        ];
  if (without.length > 0) out.push(`Sem aviamento cadastrado no produto, fora da soma: OPs ${numbers(without)}.`);
  return out;
}

export function purchaseText(org: string, f: PurchaseFacts, links: { orders: string; fabrics: string }, today: string): string {
  const head = `O que comprar para as OPs abertas de ${oneLine(org)}, em ${formatDay(today)}.`;
  if (f.orders.length === 0) return [head, "Não há OPs abertas, então não há o que somar.", `Abrir Produção: ${links.orders}`].join("\n");

  const { counted, aside, used } = cutNeeds(f);
  const cutting = f.orders.filter((o) => o.stage === "corte").length;
  const past = f.orders.length - cutting;
  const intro = [
    head,
    `OPs abertas: ${f.orders.length}. No corte: ${cutting}. Já passaram do corte (fora da conta do tecido): ${past}.`,
  ];
  if (used.length > 0) intro.push(`No corte, mas com a baixa dos rolos já feita (fora da conta do tecido): OPs ${numbers(used)}.`);
  if (aside.length > 0) intro.push(`Atenção: ${plural(aside.length, "OP ficou", "OPs ficaram")} sem metragem, então a compra de tecido pode ser maior que a mostrada.`);

  const reserved = new Set(f.reservations.filter((r) => r.confirmed_at === null).map((r) => r.roll_id));
  const groups = [...Map.groupBy(counted, (n) => n.order.product.fabric_id!)]
    .map(([id, needs]) => ({ id, needs, name: oneLine(f.fabrics.find((x) => x.id === id)!.name) }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  const blocks = [intro.join("\n")];
  if (groups.length === 0) blocks.push("Tecido: nenhuma OP no corte com metragem para contar.");
  for (const g of groups.slice(0, FABRICS)) {
    blocks.push(fabricSection(g.name, g.needs, f.rolls.filter((r) => r.fabric_id === g.id), reserved).join("\n"));
  }
  if (groups.length > FABRICS) blocks.push(`E mais ${groups.length - FABRICS} tecidos, que não couberam nesta resposta. Veja em Produção.`);

  if (aside.length > 0) {
    blocks.push(["OPs no corte sem metragem:", ...capped(aside, ASIDE, (a) => `- OP ${a.order.number} · ${label(a.order.product)}: ${a.why}`)].join("\n"));
  }

  const check = counted.flatMap((n) => {
    const written = n.order.colorwayFabric?.trim();
    const fabric = f.fabrics.find((x) => x.id === n.order.product.fabric_id)!.name;
    const other = written && norm(oneLine(written)) !== norm(oneLine(fabric)) ? [`a variante de cor anota o tecido "${oneLine(written)}"; a conta usa ${oneLine(fabric)}`] : [];
    const notes = [...other, ...n.notes];
    return notes.length ? [{ number: n.order.number, notes }] : [];
  });
  if (check.length > 0) blocks.push(["Para conferir:", ...capped(check, ASIDE, (c) => `- OP ${c.number}: ${c.notes.join("; ")}.`)].join("\n"));

  blocks.push(trimLines(f).join("\n"));
  blocks.push(
    [
      "Não entram na conta: forro, contraste e entretela; zíper, viés e linha anotados na variante de cor; o que já foi pedido ao fornecedor; perdas e preço. Mostre os números como estão; quem decide a compra é a pessoa.",
      `Abrir Produção: ${links.orders}`,
      `Abrir Tecidos e rolos: ${links.fabrics}`,
    ].join("\n"),
  );
  return blocks.join("\n\n");
}
