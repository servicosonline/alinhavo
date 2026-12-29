import { segmentLengths, type PatternDocument, type Piece } from "./pattern";
import type { Point } from "./polygon";

/**
 * Nome de cada borda do molde (barra, gancho, entrepernas, lateral, cós,
 * ombro, decote, cava, cabeça da manga…), deduzido sem mudar o formato do
 * molde: pela dobra, pelas costuras e pela posição da borda na parte.
 * Decisão do Paulo (15/12/2026): a estilista procura "barra", não
 * "segmento 4". Quando a regra não acha um nome, fica `null` (a tela mostra
 * o número do segmento).
 *
 * Regras, nesta ordem:
 * 1. a dobra é o centro (da frente ou das costas);
 * 2. costura de um segmento com o mesmo segmento do par é o gancho (em cima, a costura do centro); na parte de
 *    baixo que não veste a perna (cós, pala, saia em par), também o centro (Fase 14.10: antes saía "gancho");
 * 3. costura entre manga e corpo: cabeça da manga do lado da manga, cava do lado do corpo;
 *    costura da manga com ela mesma (ou com o par) é a costura da manga;
 * 4. borda deitada no alto da parte: cintura (parte de baixo do corpo) ou ombro
 *    (parte de cima, costurada); borda deitada e solta embaixo: barra (ou barra da manga);
 * 5. na parte de cima do corpo, a borda solta do alto junto ao centro (dobra, costura do centro ou
 *    a reta solta em pé) é o decote, e a inclinada que não encosta nele é a cava; sem centro, sem nome;
 * 6. borda em pé costurada só em outra parte do mesmo lado do corpo (boca do bolso, recorte) é o recorte, não a lateral;
 * 7. na perna, a borda costurada que encosta no gancho é o entrepernas; as outras costuradas, a lateral;
 *    a de baixo do cós, costurada na calça, é a costura da cintura.
 * O capuz (`hoodNames`) tem regra própria: abertura do rosto, nuca (a costura das duas partes; a deitada em cima é
 * o alto do capuz) e base do capuz; no corpo, a borda costurada nele é o decote, não o ombro nem a lateral.
 * A peça interna (`internal`) fica sem nomes.
 * Nomes repetidos na mesma parte ganham "trecho 1 de 2"…, de cima para baixo.
 */
export type EdgeName = string | null;

/** Pontas, meio e direção de cada segmento, pelos pontos (as curvas pela corda). */
function chords(piece: Piece): { a: Point; b: Point; mid: Point }[] {
  const ids = [piece.start, ...piece.outline.map((s) => s.to)];
  return piece.outline.map((_, i) => {
    const a = piece.points[ids[i]!]!;
    const b = piece.points[ids[(i + 1) % piece.outline.length]!]!;
    return { a, b, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  });
}

const LOWER_ANCHORS = new Set(["cintura", "quadril"]);

/** A parte de baixo do corpo (cintura ou quadril, não a manga). */
function isLower(piece: Piece): boolean {
  return LOWER_ANCHORS.has(piece.placement?.anchor ?? "") && !piece.placement?.arm;
}

/**
 * As bordas da costura do gancho: cada segmento de uma parte de baixo costurado com o mesmo segmento do par,
 * na perna e também no centro do cós e da pala em parte separada (13.14: eles sobem o gancho até a cintura).
 * É a conta da Prova e da tabela da peça pronta, pela estrutura e não pelo nome: o nome do centro do cós é
 * "centro", não "gancho" (Fase 14.10).
 */
export function crotchSegments(doc: PatternDocument): Record<string, boolean[]> {
  const out: Record<string, boolean[]> = {};
  for (const piece of doc.pieces) {
    const flags = piece.outline.map(() => false);
    if (!piece.internal && isLower(piece)) {
      for (const s of doc.seams) {
        if (s.a.piece === piece.id && s.b.piece === piece.id && s.a.segment === s.b.segment && s.a.segment < flags.length) flags[s.a.segment] = true;
      }
    }
    out[piece.id] = flags;
  }
  return out;
}

/** Altura mínima do capuz, em mm: mais baixa que isso, a parte é uma gola. */
const HOOD_MIN_HEIGHT = 200;

/** Com quem cada segmento da parte é costurado. */
function partnersOf(doc: PatternDocument, piece: Piece): { piece: string; segment: number }[][] {
  const out: { piece: string; segment: number }[][] = piece.outline.map(() => []);
  for (const s of doc.seams) {
    if (s.a.piece === piece.id) out[s.a.segment]?.push(s.b);
    if (s.b.piece === piece.id) out[s.b.segment]?.push(s.a);
  }
  return out;
}

/**
 * Nomes das bordas do capuz, ou null se a parte não é um. É capuz a parte na
 * esquerda ou na direita do corpo, presa no alto, sem membro, com altura de
 * capuz, que tem costura com a outra metade (o próprio par, ou a parte
 * desenhada do outro lado), só é costurada na frente e nas costas pela borda
 * de baixo, no alto delas, e tem a abertura do rosto (solta, ou costurada na
 * vista ou no forro). A lateral de uma blusa em recortes e a gola em par não
 * passam.
 */
function hoodNames(doc: PatternDocument, piece: Piece): EdgeName[] | null {
  const at = piece.placement;
  if (!at || piece.internal || at.arm || at.leg || isLower(piece) || (at.side !== "esquerda" && at.side !== "direita")) return null;
  const c = chords(piece);
  const top = Math.min(...c.map((s) => s.a.y));
  const height = Math.max(...c.map((s) => s.a.y)) - top;
  if (height < HOOD_MIN_HEIGHT) return null;
  const byId = new Map(doc.pieces.map((p) => [p.id, p]));
  const flat = (i: number) => Math.abs(c[i]!.b.y - c[i]!.a.y) <= 0.45 * Math.abs(c[i]!.b.x - c[i]!.a.x);
  const low = (i: number) => (c[i]!.mid.y - top) / height >= 0.7;
  const names: EdgeName[] = [];
  for (const [i, ps] of partnersOf(doc, piece).entries()) {
    if (ps.length === 0) {
      names.push(flat(i) && low(i) ? null : "abertura do rosto");
      continue;
    }
    const kinds = ps.map((p) => {
      if (p.piece === piece.id) return p.segment === i ? "meio" : "outra";
      const other = byId.get(p.piece);
      const side = other?.placement?.side;
      if (!other || !side) return "outra"; // vista ou forro, sem posição na Prova
      if (other.placement!.arm || isLower(other)) return null;
      if (side !== "frente" && side !== "costas") return side !== at.side ? "meio" : "outra";
      const o = chords(other);
      const ys = o.map((s) => s.a.y);
      const rel = ((o[p.segment]?.mid.y ?? Infinity) - Math.min(...ys)) / Math.max(1, Math.max(...ys) - Math.min(...ys));
      return low(i) && rel <= 0.5 ? "base" : null;
    });
    if (kinds.includes(null)) return null;
    if (kinds.includes("base")) names.push("base do capuz");
    else if (kinds.includes("meio")) names.push(flat(i) ? "alto do capuz" : "nuca");
    else names.push(flat(i) ? null : "abertura do rosto");
  }
  const has = (...any: string[]) => any.some((n) => names.includes(n));
  return has("base do capuz") && has("nuca", "alto do capuz") && has("abertura do rosto") ? names : null;
}

export function edgeNames(doc: PatternDocument): Record<string, EdgeName[]> {
  const byId = new Map(doc.pieces.map((p) => [p.id, p]));
  const isArm = (id: string) => !!byId.get(id)?.placement?.arm;
  const out: Record<string, EdgeName[]> = {};
  const hoods = new Map(doc.pieces.flatMap((p) => {
    const names = hoodNames(doc, p);
    return names ? [[p.id, names] as const] : [];
  }));
  for (const piece of doc.pieces) {
    const hood = hoods.get(piece.id);
    if (hood) {
      out[piece.id] = numberRepeated(piece, hood);
      continue;
    }
    const n = piece.outline.length;
    const names: EdgeName[] = Array.from({ length: n }, () => null);
    if (piece.internal) {
      out[piece.id] = names; // por dentro, as bordas não são as da roupa (o pertingal não tem barra)
      continue;
    }
    const c = chords(piece);
    const ys = c.flatMap((s) => [s.a.y, s.b.y]);
    const top = Math.min(...ys);
    const bottom = Math.max(...ys);
    const height = Math.max(1, bottom - top);
    const arm = !!piece.placement?.arm;
    const lower = isLower(piece);
    // Com quem cada segmento é costurado.
    const partners = partnersOf(doc, piece);
    const sewn = (i: number) => partners[i]!.length > 0;
    const flat = (i: number) => {
      const { a, b } = c[i]!;
      return Math.abs(b.y - a.y) <= 0.45 * Math.abs(b.x - a.x);
    };
    const touches = (i: number, j: number) => {
      const p = c[i]!;
      const q = c[j]!;
      const same = (u: Point, v: Point) => Math.hypot(u.x - v.x, u.y - v.y) < 0.5;
      return same(p.a, q.a) || same(p.a, q.b) || same(p.b, q.a) || same(p.b, q.b);
    };
    const center = piece.placement?.side === "costas" ? "das costas" : "da frente";

    // 1. Dobra.
    if (piece.fold !== undefined && piece.fold < n) names[piece.fold] = `centro ${center} (dobra)`;
    for (let i = 0; i < n; i++) {
      if (names[i]) continue;
      const ps = partners[i]!;
      // 2. O segmento com ele mesmo no par: gancho na parte de baixo; em cima, a costura do centro.
      if (ps.some((p) => p.piece === piece.id && p.segment === i)) names[i] = lower ? "gancho" : `centro ${center} (costura)`;
      // 3. Manga.
      else if (arm && ps.some((p) => !isArm(p.piece))) names[i] = "cabeça da manga";
      else if (arm && ps.some((p) => isArm(p.piece))) names[i] = "costura da manga";
      else if (!arm && ps.some((p) => isArm(p.piece))) names[i] = "cava";
      // O decote costurado no capuz.
      else if (ps.some((p) => hoods.get(p.piece)?.[p.segment] === "base do capuz")) names[i] = "decote";
    }
    // 4. Bordas deitadas no alto e embaixo.
    for (let i = 0; i < n; i++) {
      if (names[i] || !flat(i)) continue;
      const rel = (c[i]!.mid.y - top) / height;
      if (rel <= 0.2) {
        if (lower) names[i] = "cintura";
        else if (arm) names[i] = null;
        else if (sewn(i)) names[i] = "ombro";
      } else if (rel >= 0.8 && !sewn(i)) names[i] = arm ? "barra da manga" : "barra";
    }
    // 5. Parte de cima do corpo: curvas soltas do alto.
    if (piece.placement && !lower && !arm) {
      // O centro: a dobra, a costura do centro ou, sem as duas, uma reta solta, em pé e comprida.
      let centerSeg: number | undefined = piece.fold ?? names.findIndex((x) => x?.startsWith("centro"));
      if (centerSeg === -1) {
        const straight = [...Array(n).keys()].filter((i) => {
          const { a, b } = c[i]!;
          return !names[i] && !sewn(i) && piece.outline[i]!.kind === "line" && Math.abs(b.x - a.x) <= 0.1 * Math.abs(b.y - a.y) && Math.abs(b.y - a.y) >= 0.4 * height;
        });
        centerSeg = straight.length === 1 ? straight[0] : undefined;
        if (centerSeg !== undefined) names[centerSeg] = `centro ${center}`;
      }
      for (let i = 0; i < n; i++) {
        if (names[i] || sewn(i)) continue;
        if ((c[i]!.mid.y - top) / height > 0.5) continue;
        // O decote das costas é raso (quase deitado); a cava, não.
        // Sem o centro não dá para separar decote de cava: fica sem nome.
        if (centerSeg === undefined) continue;
        if (touches(i, centerSeg)) names[i] = "decote";
        else if (!flat(i)) names[i] = "cava";
      }
    }
    // 6. Costura entre duas partes do mesmo lado (a boca do bolso no espelho, um recorte em pé). As duas pernas
    // desenhadas separadas ficam de fora: ali a costura é o gancho.
    const at = piece.placement;
    if (at && !arm) {
      for (let i = 0; i < n; i++) {
        if (names[i] || flat(i) || !sewn(i)) continue;
        const inner = partners[i]!.every((p) => {
          const other = byId.get(p.piece)?.placement;
          return p.piece !== piece.id && !!other && !other.arm && other.side === at.side && (at.side === "frente" || at.side === "costas") && (!other.leg || !at.leg || other.leg === at.leg);
        });
        if (inner) names[i] = "recorte";
      }
    }
    // 7. Costuras do comprido: entrepernas (encosta no gancho, na perna) e lateral.
    const crotch = names.findIndex((x) => x === "gancho");
    const long = (i: number) => !names[i] && sewn(i) && !flat(i);
    for (let i = 0; i < n; i++) {
      if (long(i) && lower && crotch >= 0 && touches(i, crotch) && c[i]!.mid.y > c[crotch]!.mid.y) names[i] = "entrepernas";
    }
    // A entrepernas dividida (o ponto do joelho do ajuste da Prova, Fase 10.5): a borda que a continua sem
    // canto também é entrepernas, mesmo sem encostar no gancho.
    const along = (i: number, j: number) => {
      const d = (k: number) => {
        const { a, b } = c[k]!;
        const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
      };
      const u = d(i);
      const v = d(j);
      return Math.abs(u.x * v.x + u.y * v.y) > Math.cos((35 * Math.PI) / 180);
    };
    for (let grew = true; grew; ) {
      grew = false;
      for (let i = 0; i < n; i++) {
        if (!long(i)) continue;
        if (names.some((x, j) => x === "entrepernas" && touches(i, j) && along(i, j))) {
          names[i] = "entrepernas";
          grew = true;
        }
      }
    }
    for (let i = 0; i < n; i++) if (long(i)) names[i] = "lateral";
    // O centro do cós, da pala ou da saia em par: o segmento com o par sem a perna embaixo. Pela entrepernas e
    // não só por `placement.leg`, porque calça antiga pode não ter a perna marcada.
    if (crotch >= 0 && !piece.placement?.leg && !names.includes("entrepernas")) {
      for (let i = 0; i < n; i++) if (names[i] === "gancho") names[i] = `centro ${center} (costura)`;
    }
    // Cós: a borda de baixo, deitada e costurada em outra parte do mesmo lado do corpo.
    for (let i = 0; i < n; i++) {
      if (names[i] || !lower || !flat(i) || !sewn(i) || (c[i]!.mid.y - top) / height < 0.5) continue;
      if (partners[i]!.every((p) => p.piece !== piece.id && byId.get(p.piece)?.placement?.side === at?.side)) names[i] = "costura da cintura";
    }
    // Manga sozinha (sem o corpo no molde): as curvas soltas do alto são a cabeça.
    if (arm) {
      for (let i = 0; i < n; i++) {
        if (names[i] || sewn(i) || flat(i)) continue;
        if ((c[i]!.mid.y - top) / height <= 0.5) names[i] = "cabeça da manga";
      }
    }
    // Manga no braço esquerdo: u crescente anda para trás (place.ts no cloth), então a
    // metade de u maior fica do lado das costas; no direito, o contrário.
    if (arm) {
      const us = c.flatMap((s) => [s.a.x, s.b.x]);
      const middle = (Math.min(...us) + Math.max(...us)) / 2;
      const backIsHigh = piece.placement?.arm !== "direita";
      const before = [...names];
      for (let i = 0; i < n; i++) {
        const name = before[i];
        if (name !== "cabeça da manga" && name !== "costura da manga") continue;
        if (before.filter((x) => x === name).length < 2) continue;
        const high = c[i]!.mid.x > middle;
        names[i] = `${name} (lado ${high === backIsHigh ? "das costas" : "da frente"})`;
      }
    }
    out[piece.id] = numberRepeated(piece, names);
  }
  return out;
}

/** Nomes repetidos na parte: trecho 1 de 2…, de cima para baixo. */
function numberRepeated(piece: Piece, names: readonly EdgeName[]): EdgeName[] {
  const out = [...names];
  const c = chords(piece);
  const lens = segmentLengths(piece);
  const groups = new Map<string, number[]>();
  names.forEach((name, i) => {
    if (name) groups.set(name, [...(groups.get(name) ?? []), i]);
  });
  for (const [name, list] of groups) {
    if (list.length < 2) continue;
    list.sort((i, j) => c[i]!.mid.y - c[j]!.mid.y || lens[i]! - lens[j]!);
    list.forEach((i, k) => (out[i] = `${name}, trecho ${k + 1} de ${list.length}`));
  }
  return out;
}
