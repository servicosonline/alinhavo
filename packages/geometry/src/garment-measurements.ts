import { scalePieceByGrain } from "./edit";
import { crotchSegments, edgeNames } from "./edge-names";
import { segmentPolyline } from "./finishes";
import { ANTITWIST_HIP_FRACTION, ANTITWIST_KNEE_FROM_CROTCH } from "./notch-pairs";
import { dartShapes } from "./notches-darts";
import { flattenOutline, pieceAtSize, segmentLengths, type PatternDocument, type Piece } from "./pattern";
import { distance, type Point } from "./polygon";

/**
 * Medidas da peça pronta (Fase 12.11), tiradas do molde 2D num tamanho, na
 * linha de costura e com as pences fechadas. São as medidas que a facção e o
 * controle de qualidade conferem, e não as do corpo.
 *
 * - As bordas vêm de `edgeNames` (a parte desenhada em pé, Y para baixo).
 * - Volta do corpo (cintura, quadril, barra): a parte na dobra conta duas
 *   vezes e a de cortar par também. Volta da perna e da manga: uma só.
 * - Quadril, coxa e joelho: a altura é andada **ao longo da costura** (lateral
 *   ou entreperna), porque a frente e as costas têm alturas de desenho
 *   diferentes e a costura é o que põe as duas na mesma linha do corpo. Quadril
 *   e joelho ficam na altura dos piques antitorção.
 * - Molde com mais de uma roupa (conjunto): cada uma é medida por si.
 * - O que não tem regra segura fica de fora, com um aviso em português.
 */
export type GarmentMeasureKey =
  | "cintura"
  | "quadril"
  | "gancho_frente"
  | "gancho_costas"
  | "coxa"
  | "joelho"
  | "boca"
  | "entrepernas"
  | "lateral"
  | "ombro"
  | "decote"
  | "cava"
  | "barra"
  | "boca_manga";

/** Nome de cada medida, na ordem da tabela. */
export const GARMENT_MEASURE_NAME: Record<GarmentMeasureKey, string> = {
  cintura: "Cintura (volta)",
  quadril: "Quadril (volta)",
  gancho_frente: "Gancho da frente",
  gancho_costas: "Gancho das costas",
  coxa: "Coxa (volta de uma perna)",
  joelho: "Joelho (volta de uma perna)",
  boca: "Boca da perna (volta)",
  entrepernas: "Entrepernas",
  lateral: "Lateral",
  ombro: "Ombro",
  decote: "Decote (volta)",
  cava: "Cava (volta)",
  barra: "Barra (volta)",
  boca_manga: "Boca da manga (volta)",
};
export const GARMENT_MEASURE_KEYS = Object.keys(GARMENT_MEASURE_NAME) as GarmentMeasureKey[];

export function isGarmentMeasureKey(v: unknown): v is GarmentMeasureKey {
  return typeof v === "string" && Object.hasOwn(GARMENT_MEASURE_NAME, v);
}

export type GarmentMeasurements = { values: Partial<Record<GarmentMeasureKey, number>>; warnings: string[] };

/** A coxa é medida esta distância (mm) abaixo da ponta do gancho, pela entreperna. */
export const THIGH_BELOW_CROTCH_MM = 25;

type Part = {
  piece: Piece;
  side: string;
  /** Nome de cada borda, sem "trecho 1 de 2" nem o lado. */
  names: (string | null)[];
  sewn: boolean[];
  /** Comprimento de cada borda com as pences fechadas. */
  lengths: number[];
};

const round = (v: number) => Math.round(v * 10) / 10;
/** Quantas vezes a parte aparece na volta do corpo. */
const around = (p: Piece) => (p.fold !== undefined ? 2 : 1) * (p.cutPair ? 2 : 1);
/** Parte desenhada inteira (sem dobra nem par) traz os dois lados do corpo. */
const sides = (p: Piece) => (p.fold !== undefined || p.cutPair ? 1 : 2);

/** As bordas com esse nome, de cima para baixo, numa linha só que desce. */
function downward(part: Part, name: string): Point[] {
  return part.names
    .flatMap((n, i) => (n === name ? [segmentPolyline(part.piece, i)] : []))
    .map((l) => (l[0]!.y <= l.at(-1)!.y ? l : [...l].reverse()))
    .sort((a, b) => a[0]!.y - b[0]!.y)
    .flat();
}

/** O ponto a `at` mm do começo da linha; null se ela acaba antes. */
function pointAlong(line: readonly Point[], at: number): Point | null {
  let walked = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const step = distance(a, b);
    if (step > 1e-9 && walked + step >= at) {
      const t = (at - walked) / step;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    walked += step;
  }
  return null;
}

/** Quanto da horizontal `y` fica dentro do polígono. */
function widthAt(polygon: readonly Point[], y: number): number {
  const xs: number[] = [];
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length]!;
    if (a.y <= y !== b.y <= y) xs.push(a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y));
  });
  xs.sort((p, q) => p - q);
  let width = 0;
  for (let i = 1; i < xs.length; i += 2) width += xs[i]! - xs[i - 1]!;
  return width;
}

/** Largura da parte costurada na altura `y`: sem o que as pences fecham ali. */
function sewnWidthAt(piece: Piece, y: number): number {
  const darts = dartShapes(piece).reduce((s, d) => s + widthAt([d.left, d.right, d.apex], y), 0);
  return widthAt(flattenOutline(piece).polygon, y) - darts;
}

/**
 * As roupas do molde: grupos de partes ligadas por costura. Só separa quando
 * há mais de um grupo com frente e costas (conjunto calça + top); senão o molde
 * é uma roupa só, mesmo com partes ainda por costurar. As duas pernas
 * desenhadas (sem cortar par) são da mesma roupa, ligadas pelo gancho.
 */
function garments(doc: PatternDocument): Piece[][] {
  const group = new Map(doc.pieces.map((p) => [p.id, p.id]));
  const join = (x: string, y: string) => {
    const a = group.get(x);
    const b = group.get(y);
    if (a === undefined || b === undefined || a === b) return;
    for (const [id, g] of group) if (g === b) group.set(id, a);
  };
  for (const s of doc.seams) join(s.a.piece, s.b.piece);
  const drawnLegs = doc.pieces.filter((p) => p.placement?.leg && !p.cutPair);
  for (const p of drawnLegs) join(drawnLegs[0]!.id, p.id);
  const list = [...new Set(group.values())].map((g) => doc.pieces.filter((p) => group.get(p.id) === g));
  const whole = list.filter((ps) =>
    (["frente", "costas"] as const).every((side) => ps.some((p) => p.placement?.side === side && (p.fabricRole ?? "principal") === "principal")),
  );
  return whole.length > 1 ? whole : [doc.pieces];
}

export function garmentMeasurements(doc: PatternDocument, size: string = doc.baseSize): GarmentMeasurements {
  const list = garments(doc);
  if (list.length === 1) return measureGarment(doc, list[0]!, size);
  // Mais de uma roupa no molde: cada uma por si. Medida que sai em duas não tem dono, então fica de fora.
  const each = list.map((pieces) => measureGarment(doc, pieces, size));
  const values: GarmentMeasurements["values"] = {};
  const repeated: string[] = [];
  for (const key of GARMENT_MEASURE_KEYS) {
    const found = each.flatMap((g) => g.values[key] ?? []);
    if (found.length === 1) values[key] = found[0]!;
    else if (found.length > 1) repeated.push(GARMENT_MEASURE_NAME[key]);
  }
  const warnings = [...new Set(each.flatMap((g) => g.warnings))];
  if (repeated.length > 0) warnings.push(`O molde tem mais de uma roupa, e estas medidas aparecem em mais de uma: ${repeated.join(", ")}. Para tê-las na tabela, separe as roupas em moldes.`);
  const loose = doc.pieces.filter((p) => !p.internal && !list.some((ps) => ps.includes(p)));
  if (loose.length > 0) warnings.push(`Fora da conta, por não estar costurada a nenhuma das roupas: ${loose.map((p) => p.name).join(", ")}.`);
  return { values, warnings };
}

function measureGarment(doc: PatternDocument, pieces: readonly Piece[], size: string): GarmentMeasurements {
  const values: Partial<Record<GarmentMeasureKey, number>> = {};
  const warnings: string[] = [];
  const allNames = edgeNames(doc);
  // A costura do gancho pela estrutura: o centro do cós e da pala em parte separada se chama "centro", mas
  // continua no gancho (13.14, 14.10).
  const crotch = crotchSegments(doc);
  const isSewn = new Set(doc.seams.flatMap((s) => [`${s.a.piece}:${s.a.segment}`, `${s.b.piece}:${s.b.segment}`]));

  const out: string[] = [];
  const parts: Part[] = [];
  for (const p of pieces) {
    if (p.internal) continue; // por dentro de propósito: não é medida nem avisada
    if (!p.placement || (p.fabricRole ?? "principal") !== "principal") {
      out.push(p.name);
      continue;
    }
    const piece = pieceAtSize(p, size);
    const lengths = segmentLengths(piece);
    for (const d of piece.darts ?? []) lengths[d.segment] = Math.max(0, lengths[d.segment]! - d.width);
    parts.push({
      piece,
      side: p.placement.side,
      names: allNames[p.id]!.map((n, i) => (crotch[p.id]![i] ? "gancho" : (n?.split(/[,(]/)[0]!.trim() ?? null))),
      sewn: p.outline.map((_, i) => isSewn.has(`${p.id}:${i}`)),
      lengths,
    });
  }
  if (out.length > 0) warnings.push(`Fora da conta, por não ter posição no corpo ou não ser do tecido principal: ${out.join(", ")}.`);

  const body = parts.filter((p) => !p.piece.placement!.arm);
  const front = body.filter((p) => p.side === "frente");
  const back = body.filter((p) => p.side === "costas");
  const has = (p: Part, name: string) => p.names.includes(name);
  const sum = (p: Part, name: string, pick: (i: number) => boolean = () => true) =>
    p.lengths.reduce((s, l, i) => (p.names[i] === name && pick(i) ? s + l : s), 0);
  const total = (list: Part[], fn: (p: Part) => number) => list.reduce((s, p) => s + fn(p), 0);
  const set = (key: GarmentMeasureKey, mm: number) => {
    if (mm > 0.05) values[key] = round(mm);
  };

  /** Volta do corpo por uma borda: só vale com a frente e as costas no molde. */
  const loop = (key: GarmentMeasureKey, name: string, list: Part[], pick?: (p: Part, i: number) => boolean) => {
    const using = list.filter((p) => p.names.some((n, i) => n === name && (!pick || pick(p, i))));
    if (using.length === 0) return;
    if (!using.some((p) => p.side === "frente") || !using.some((p) => p.side === "costas")) {
      warnings.push(`${GARMENT_MEASURE_NAME[key]}: falta a frente ou as costas no molde.`);
      return;
    }
    set(key, total(using, (p) => sum(p, name, pick && ((i) => pick(p, i))) * around(p.piece)));
  };

  // Cintura: a borda de cima solta (o cós, se houver); toda costurada, a própria costura.
  const openWaist = body.some((p) => p.names.some((n, i) => n === "cintura" && !p.sewn[i]));
  loop("cintura", "cintura", body, openWaist ? (p, i) => !p.sewn[i] : undefined);

  const isLeg = (p: Part) => !!p.piece.placement!.leg || has(p, "entrepernas");
  const legs = body.filter(isLeg);
  loop("barra", "barra", body.filter((p) => !isLeg(p)));
  loop("decote", "decote", body);

  // Uma perna: a parte em par é uma perna; desenhadas as duas, metade da soma.
  const oneLeg = (list: Part[], fn: (p: Part) => number) => {
    const drawn = new Set(list.filter((p) => !p.piece.cutPair).map((p) => p.piece.placement!.leg ?? "?")).size;
    return total(list, (p) => fn(p) / (p.piece.cutPair ? 1 : Math.max(1, drawn)));
  };
  const legsFront = legs.filter((p) => p.side === "frente");
  const legsBack = legs.filter((p) => p.side === "costas");
  const boca = () => {
    if (legsFront.some((p) => has(p, "barra")) && legsBack.some((p) => has(p, "barra"))) set("boca", oneLeg(legs, (p) => sum(p, "barra")));
  };
  if (legs.length > 0 && !legs.some((p) => has(p, "gancho"))) {
    // Sem o gancho reconhecido, `edgeNames` chama de lateral todas as costuras compridas da perna.
    boca();
    warnings.push("Gancho, entrepernas, lateral, quadril, coxa e joelho: o gancho não foi reconhecido (a perna precisa ser cortada em par, com o gancho costurado no próprio par).");
    return { values, warnings };
  }
  if (legs.length > 0) {
    set("gancho_frente", oneLeg(front.filter((p) => has(p, "gancho")), (p) => sum(p, "gancho")));
    set("gancho_costas", oneLeg(back.filter((p) => has(p, "gancho")), (p) => sum(p, "gancho")));
    const inseamSide = legsFront.some((p) => has(p, "entrepernas")) ? legsFront : legsBack;
    set("entrepernas", oneLeg(inseamSide, (p) => sum(p, "entrepernas")));
    boca();

    // Alturas: a perna inteira numa parte só de cada lado (gancho, entreperna e lateral). Acima dela podem vir o cós,
    // a pala e o espelho do bolso, que contam para andar a lateral a partir do alto da roupa.
    const isWholeLeg = (p: Part) => ["lateral", "gancho", "entrepernas"].every((n) => has(p, n));
    const sideOf = (list: Part[]) => {
      const leg = list.filter(isWholeLeg);
      const upper = list.filter((p) => !isWholeLeg(p));
      // Outra parte da perna (recorte em pé) ou peça em cima que não é em par como a perna: sem regra segura.
      if (leg.length !== 1 || upper.some((p) => has(p, "entrepernas") || has(p, "barra"))) return null;
      const lines = upper.map((p) => downward(p, "lateral")).filter((l) => l.length > 0);
      return {
        leg: leg[0]!,
        /** Quanto da lateral fica nas partes de cima: pelo comprimento e na vertical. */
        along: total(upper, (p) => sum(p, "lateral") / sides(p.piece)),
        rise: lines.reduce((s, l) => s + l.at(-1)!.y - l[0]!.y, 0),
      };
    };
    const f = sideOf(front);
    const b = sideOf(back);
    // Sem a cintura no molde (o cós ainda sem posição, com a perna já costurada nele), a altura não tem começo.
    const topOpen = [front, back].every((l) => l.some((p) => p.names.some((n, i) => n === "cintura" && !p.sewn[i])));
    if (f && b && topOpen) {
      const whole = [f, b];
      const depth = downward(f.leg, "entrepernas")[0]!.y - downward(f.leg, "lateral")[0]!.y + f.rise;
      const level = (key: GarmentMeasureKey, edge: "lateral" | "entrepernas", at: number): boolean => {
        const widths = whole.map(({ leg, along }) => {
          const from = edge === "lateral" ? at - along : at;
          const q = from >= 0 ? pointAlong(downward(leg, edge), from) : null;
          return q ? sewnWidthAt(leg.piece, q.y) : null;
        });
        if (widths.some((w) => w === null)) return false;
        const w = new Map(whole.map(({ leg }, i) => [leg, widths[i]!]));
        const list = whole.map(({ leg }) => leg);
        set(key, key === "quadril" ? total(list, (p) => w.get(p)! * around(p.piece)) : oneLeg(list, (p) => w.get(p)!));
        return true;
      };
      if (depth > 10) {
        if (!level("quadril", "lateral", ANTITWIST_HIP_FRACTION * depth)) warnings.push("Quadril: fica na altura de uma parte de cima (pala, bolso), e a perna não tem a volta toda ali.");
        level("coxa", "entrepernas", THIGH_BELOW_CROTCH_MM);
        if (!level("joelho", "entrepernas", ANTITWIST_KNEE_FROM_CROTCH * depth)) warnings.push("Joelho: a barra fica acima dele.");
      }
    } else {
      warnings.push("Quadril, coxa e joelho: só são medidos com a perna inteira numa parte da frente e numa das costas (sem recorte no meio da perna) e a cintura no molde.");
    }
  } else if (body.some((p) => has(p, "cintura"))) {
    warnings.push("Quadril: sem o gancho, o molde não diz em que altura medir.");
  } else if (body.length > 0) {
    warnings.push("Busto e comprimento total: o molde não diz em que altura ou linha medir.");
  }

  // Comprimentos de um lado do corpo, pela frente (a costura iguala as costas).
  const oneSide = (list: Part[], name: string) => total(list, (p) => sum(p, name) / sides(p.piece));
  const measured = (name: string) => (front.some((p) => has(p, name)) ? front : back);
  set("lateral", oneSide(measured("lateral"), "lateral"));
  set("ombro", oneSide(measured("ombro"), "ombro"));
  if (front.some((p) => has(p, "cava")) && back.some((p) => has(p, "cava"))) set("cava", oneSide(front, "cava") + oneSide(back, "cava"));

  // Manga: em par é uma; com as duas desenhadas, metade.
  const sleeves = parts.filter((p) => p.piece.placement!.arm && has(p, "barra da manga"));
  const arms = new Set(sleeves.filter((p) => !p.piece.cutPair).map((p) => p.piece.placement!.arm)).size;
  set("boca_manga", total(sleeves, (p) => sum(p, "barra da manga") / (p.piece.cutPair ? 1 : Math.max(1, arms))));

  return { values, warnings };
}

/**
 * O molde depois da lavanderia: cada parte reduzida pelo encolhimento do
 * tecido no seu fio (o inverso de `applyShrinkage`), para medir de novo. Assim
 * o fio inclinado e a curva do gancho saem certos. As pences encolhem junto
 * (`scalePieceByGrain` guarda a boca em mm). Só para medir: não é molde de corte.
 */
export function washedPattern(doc: PatternDocument, warpPct: number, weftPct: number): PatternDocument {
  const kWarp = 1 - warpPct / 100;
  const kWeft = 1 - weftPct / 100;
  return {
    ...doc,
    pieces: doc.pieces.map((p) => {
      const next = scalePieceByGrain(p, kWarp, kWeft);
      if (!p.darts?.length) return next;
      const before = segmentLengths(p);
      const after = segmentLengths(next);
      return {
        ...next,
        darts: p.darts.map((d) => {
          const along = before[d.segment]! > 0 ? after[d.segment]! / before[d.segment]! : 1;
          return { ...d, width: d.width * along, depth: (d.depth * kWarp * kWeft) / along };
        }),
      };
    }),
  };
}
