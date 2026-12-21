import { polygonArea, type Point } from "@alinhavo/geometry";
import {
  EndType,
  FillRule,
  JoinType,
  area,
  difference,
  inflatePaths,
  minkowskiDiff,
  ramerDouglasPeucker,
  triangulate,
  TriangulateResult,
  union,
  type Path64,
  type Paths64,
  type Point64,
} from "clipper2-ts";
import { copyKey, hasRepeat, matchEdges, matchMembers, type FabricRepeat, type MatchLink, type MatchMember } from "./match";
import { freeSpans, lastInPhase, nextInPhase, type Phase } from "./scan";

/**
 * Motor de encaixe: posiciona as peças num risco de largura fixa, gastando o
 * menor comprimento de tecido. Puro e determinístico (mesma entrada, mesmo
 * risco), para rodar em Web Worker.
 *
 * Coordenadas do risco, em mm: X ao longo do comprimento do tecido (o fio
 * reto), começando em 0; Y na largura, de 0 a `widthMm`. Toda peça é girada
 * para o fio dela ficar paralelo a X.
 *
 * Método: polígono de não-sobreposição (NFP, pela soma de Minkowski do
 * Clipper2) e posição mais à esquerda (a que menos alonga o risco), depois
 * mais embaixo. As peças entram da maior para a menor. Peças são
 * simplificadas e inchadas (`toleranceMm` + metade da `gapMm`) antes do
 * cálculo: a forma usada sempre CONTÉM a peça real, então nunca há
 * sobreposição, só uma folga de no máximo `toleranceMm` a mais.
 */

/** Uma peça a encaixar (uma forma, em várias cópias iguais). */
export type NestPiece = {
  id: string;
  /** Contorno de corte (com margem), em mm, nas coordenadas do molde. */
  outline: readonly Point[];
  /** Direção do fio reto nas coordenadas do molde (não precisa ser unitária). */
  grain: Point;
  /** A peça vai espelhada (pelo fio): a segunda de um cortar par. */
  mirrored?: boolean;
  /** Quantas cópias cortar. */
  quantity: number;
  /**
   * Meia peça com a dobra na dobra do tecido tubular: as pontas da linha da
   * dobra, paralela ao fio. Ela fica exatamente numa das bordas do risco, e
   * pode ir espelhada (a peça aberta sai a mesma).
   */
  fold?: readonly [Point, Point];
  /** Roupas servidas por cada cópia: 2 = a peça sai das duas camadas do tubo e cada uma vai para uma roupa. */
  yields?: 1 | 2;
};

export type NestRotation = 0 | 90 | 180 | 270;
export type NestRotationMode = "two_way" | "one_way" | "cross_grain";

export type NestOptions = {
  /** Largura útil do tecido, mm. */
  widthMm: number;
  /** Distância mínima entre peças, mm (a borda do tecido recebe a metade). Padrão 0. */
  gapMm?: number;
  /** Tecido com sentido (pelo, estampa direcional): todas as peças no mesmo sentido, sem girar 180°. */
  oneWay?: boolean;
  /**
   * Modo explícito de giro no risco:
   * - "two_way" (padrão): 0° e 180° (fio longitudinal nos dois sentidos).
   * - "one_way": apenas 0° (tecido com sentido/pé, veludo, estampa direcional).
   * - "cross_grain": 0°, 90°, 180° e 270° (permite 90° no contrafio: malha, entretela, forro; em tecido plano a tela avisa).
   */
  rotationMode?: NestRotationMode;
  /**
   * Erro máximo da simplificação do contorno, mm (sempre para fora). Padrão
   * 1: no conjunto calça + top, 0,5 mm leva ~4× mais tempo pelo mesmo
   * aproveitamento (o custo do NFP cresce com os pontos das curvas côncavas).
   */
  toleranceMm?: number;
  /** Chamado depois de cada cópia (posta ou não): quantas foram e o total. */
  onProgress?: (done: number, total: number) => void;
  /**
   * Critério de posição (só em `nest`; a busca tenta todos): "right" (padrão) = a posição que menos alonga o
   * risco; "left" = encosto; "hole" = buraco primeiro, onde a peça encosta em mais coisas sem alongar o risco.
   */
  placement?: NestPlacementCriterion;
  /**
   * Casar listra ou xadrez: as peças ligadas por `links` ficam no mesmo giro e
   * na mesma fase do rapport. Com rapport ninguém vai a 90° (a listra viraria).
   */
  match?: { repeat: FabricRepeat; links: readonly MatchLink[] };
};

/** Transformação afim do molde para o risco: x' = a·x + c·y + tx, y' = b·x + d·y + ty. */
export type Affine = { a: number; b: number; c: number; d: number; tx: number; ty: number };

export type NestPlacement = {
  pieceId: string;
  /** Cópia da peça, de 0 a quantity − 1. */
  copy: number;
  /** Giro extra além do alinhamento ao fio. */
  rotation: NestRotation;
  mirrored: boolean;
  transform: Affine;
};

export type NestResult = {
  placements: NestPlacement[];
  /** Cópias que não couberam (peça mais larga que o tecido). */
  unplaced: { pieceId: string; copy: number }[];
  widthMm: number;
  /** Comprimento do risco: do começo do tecido até o fim da última peça, mm. */
  lengthMm: number;
  /** Área das peças encaixadas (contorno real), mm². */
  piecesAreaMm2: number;
  /** Área das peças ÷ área do risco (largura × comprimento), de 0 a 1. */
  efficiency: number;
};

/** Escala interna do Clipper (inteiros): 1 unidade = 0,1 mm. */
export const SCALE = 10;

export type Variant = {
  key: string;
  rotation: NestRotation;
  mirrored: boolean;
  /** Peça na dobra do tubo: o único deslocamento em Y que põe a dobra na borda, em mm (exato, sem arredondar). */
  edgeTy?: number;
  /** Do molde para o risco, sem a translação. */
  linear: Affine;
  /** Forma inchada, na escala interna, já transformada. */
  shape: Path64;
  /** A forma em partes convexas (para o NFP); null quando não deu para dividir. */
  parts: Path64[] | null;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

/** Cópia casada com outras: o grupo (a roupa) e o deslocamento dela nele (mm, no giro 0). */
type Grouped = MatchMember & { extent: Map<NestRotation, [number, number]> };

type Instance = {
  match?: Grouped;
  piece: NestPiece;
  copy: number;
  area: number;
  /** Giros que esta cópia pode usar (na busca, às vezes um só). */
  variants: Variant[];
  /** Todos os giros da peça (`variants` pode ser só um deles). */
  all: Variant[];
};

export function applyAffine(t: Affine, p: Point): Point {
  return { x: t.a * p.x + t.c * p.y + t.tx, y: t.b * p.x + t.d * p.y + t.ty };
}

/** Contorno de uma peça como ficou no risco, em mm. */
export function placedOutline(piece: Pick<NestPiece, "outline">, placement: Pick<NestPlacement, "transform">): Point[] {
  return piece.outline.map((p) => applyAffine(placement.transform, p));
}

/** Giro (e espelho pelo fio) que leva o fio da peça para +X (e aplica o giro extra 0/90/180/270). */
function linearFor(grain: Point, rotation: NestRotation, mirrored: boolean): Affine {
  const len = Math.hypot(grain.x, grain.y);
  if (!(len > 0)) throw new Error("Fio da peça sem direção.");
  // Rotação que leva o fio para +X, mais o giro extra (0, 90, 180 ou 270).
  const baseCos = grain.x / len;
  const baseSin = -grain.y / len;
  let cos = baseCos;
  let sin = baseSin;
  if (rotation === 180) {
    cos = -baseCos;
    sin = -baseSin;
  } else if (rotation === 90) {
    cos = -baseSin;
    sin = baseCos;
  } else if (rotation === 270) {
    cos = baseSin;
    sin = -baseCos;
  }
  // R = [cos −sin; sin cos]; espelho pelo fio (eixo antes do giro extra).
  // Primeiro alinha ao fio + espelha, depois gira pelo ângulo extra.
  const m = mirrored ? -1 : 1;
  const a0 = baseCos;
  const b0 = m * baseSin;
  const c0 = -baseSin;
  const d0 = m * baseCos;
  if (rotation === 0) return { a: a0, b: b0, c: c0, d: d0, tx: 0, ty: 0 };
  if (rotation === 180) return { a: -a0, b: -b0, c: -c0, d: -d0, tx: 0, ty: 0 };
  if (rotation === 90) return { a: -b0, b: a0, c: -d0, d: c0, tx: 0, ty: 0 };
  return { a: b0, b: -a0, c: d0, d: -c0, tx: 0, ty: 0 };
}

function toPath(points: readonly Point[], t: Affine): Path64 {
  return points.map((p) => {
    const q = applyAffine(t, p);
    return { x: Math.round(q.x * SCALE), y: Math.round(q.y * SCALE) };
  });
}

function outerPath(paths: Paths64): Path64 | null {
  let best: Path64 | null = null;
  let bestArea = 0;
  for (const p of paths) {
    const a = Math.abs(area(p));
    if (a > bestArea) {
      bestArea = a;
      best = p;
    }
  }
  if (!best) return null;
  return area(best) < 0 ? [...best].reverse() : best;
}

function makeVariant(piece: NestPiece, rotation: NestRotation, mirrored: boolean, widthMm: number, inflate: number, tolerance: number): Variant {
  const linear = linearFor(piece.grain, rotation, mirrored);
  const v = variantOf(piece.id, piece.outline, rotation, linear, inflate, tolerance, mirrored);
  return piece.fold ? { ...v, edgeTy: foldShift(piece.fold, piece.outline, linear, widthMm) } : v;
}

/** Quanto andar em Y (mm) para a linha da dobra cair na borda do tubo, com a peça para dentro do tecido. */
export function foldShift(fold: readonly [Point, Point], outline: readonly Point[], linear: Affine, widthMm: number): number {
  const at = (p: Point) => linear.b * p.x + linear.d * p.y;
  const line = (at(fold[0]) + at(fold[1])) / 2;
  const ys = outline.map(at);
  const below = Math.max(...ys) - line;
  const above = line - Math.min(...ys);
  return (below >= above ? 0 : widthMm) - line;
}

/** Quanto a forma de cálculo incha (metade da folga mais a tolerância), na escala interna. */
export function inflation(gapMm = 0, toleranceMm = 1): { inflate: number; tolerance: number } {
  const tolerance = Math.max(0.01, toleranceMm) * SCALE;
  return { tolerance, inflate: tolerance + (Math.max(0, gapMm) / 2) * SCALE };
}

/** Forma de cálculo de uma peça com a transformação já pronta (também para mexer à mão, em `manual.ts`). */
export function variantOf(id: string, outline: readonly Point[], rotation: NestRotation, linear: Affine, inflate: number, tolerance: number, mirrored = false): Variant {
  let path = toPath(outline, linear);
  if (area(path) < 0) path = [...path].reverse();
  // Simplificação: todo ponto do contorno real fica a até `tolerance` do
  // simplificado. Inchar pela tolerância (mais a folga) devolve uma forma
  // que contém a peça real.
  const simple = ramerDouglasPeucker(path, tolerance);
  const shape = outerPath(inflatePaths([simple], inflate, JoinType.Miter, EndType.Polygon, 2));
  if (!shape) throw new Error(`Peça "${id}" sem área.`);
  const xs = shape.map((p) => p.x);
  const ys = shape.map((p) => p.y);
  return {
    key: `${id}|${rotation}${mirrored ? "m" : ""}`,
    rotation,
    mirrored,
    linear,
    shape,
    parts: convexParts(shape),
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  };
}

const cross = (o: Point64, a: Point64, b: Point64) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

function isConvex(poly: Path64): boolean {
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    if (cross(poly[i]!, poly[(i + 1) % n]!, poly[(i + 2) % n]!) < 0) return false;
  }
  return true;
}

/**
 * Partes convexas do polígono (anti-horário): triangulação do Clipper e
 * junção de triângulos vizinhos enquanto o resultado continuar convexo
 * (Hertel–Mehlhorn). null = não deu para dividir: a triangulação do Clipper
 * às vezes diz que deu certo e devolve só um pedaço da peça (comum em blusa
 * e camiseta), e o que falta viraria sobreposição no risco. Por isso a área
 * é conferida.
 */
export function convexParts(shape: Path64): Path64[] | null {
  const { result, solution } = triangulate([shape], false);
  if (result !== TriangulateResult.success) return null;
  const whole = Math.abs(area(shape));
  const covered = solution.reduce((s, t) => s + Math.abs(area(t)), 0);
  if (Math.abs(covered - whole) > Math.max(1, whole * 1e-9)) return null;
  const polys: (Path64 | null)[] = solution.map((t) => (area(t) < 0 ? [...t].reverse() : t));
  const key = (a: Point64, b: Point64) => `${a.x},${a.y}>${b.x},${b.y}`;
  // Aresta orientada → polígono dono.
  const owner = new Map<string, number>();
  polys.forEach((p, i) => p!.forEach((a, k) => owner.set(key(a, p![(k + 1) % p!.length]!), i)));

  for (let i = 0; i < polys.length; i++) {
    let changed = true;
    while (changed && polys[i]) {
      changed = false;
      const p = polys[i]!;
      for (let k = 0; k < p.length; k++) {
        const a = p[k]!;
        const b = p[(k + 1) % p.length]!;
        const j = owner.get(key(b, a));
        if (j === undefined || j === i || !polys[j]) continue;
        const q = polys[j]!;
        const qa = q.findIndex((v, m) => v.x === b.x && v.y === b.y && q[(m + 1) % q.length]!.x === a.x && q[(m + 1) % q.length]!.y === a.y);
        if (qa < 0) continue;
        // p de b até a (voltando por p), depois q de depois de a até antes de b.
        const merged: Path64 = [];
        for (let s = 0; s < p.length; s++) merged.push(p[(k + 1 + s) % p.length]!);
        for (let s = 2; s < q.length; s++) merged.push(q[(qa + s) % q.length]!);
        if (!isConvex(merged)) continue;
        polys[i] = merged;
        polys[j] = null;
        merged.forEach((v, m) => owner.set(key(v, merged[(m + 1) % merged.length]!), i));
        changed = true;
        break;
      }
    }
  }
  return polys.filter((p): p is Path64 => p !== null);
}

/** Fecho convexo (cadeia monótona), anti-horário. */
function convexHull(points: Point64[]): Path64 {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (pts.length < 3) return pts;
  const lower: Point64[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Point64[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/**
 * Posições (do ponto de origem da forma móvel) em que ela invade a forma
 * fixa: fixa ⊕ (−móvel), pela união das somas das partes convexas (cada
 * uma é o fecho das somas dos vértices). O contorno de fora é guardado; os
 * buracos são descartados (posições dentro de reentrâncias ficam
 * proibidas: perde-se um pouco, nunca sobrepõe).
 */
export function noFitPolygon(fixed: Variant, moving: Variant): Path64 {
  // Sem as partes, a soma de Minkowski direta do Clipper, pelo contorno das duas formas: o mesmo resultado.
  const direct = () => outerPath(minkowskiDiff(moving.shape, fixed.shape, true));
  if (!fixed.parts || !moving.parts) {
    const nfp = direct();
    if (!nfp) throw new Error("NFP vazio.");
    return nfp;
  }
  const sums: Paths64 = [];
  for (const a of fixed.parts) {
    for (const b of moving.parts) {
      const pts: Point64[] = [];
      for (const p of a) for (const q of b) pts.push({ x: p.x - q.x, y: p.y - q.y });
      sums.push(convexHull(pts));
    }
  }
  const nfp = outerPath(union(sums, FillRule.NonZero)) ?? direct();
  if (!nfp) throw new Error("NFP vazio.");
  return nfp;
}

export function rotationsForMode(mode?: NestRotationMode, oneWay?: boolean): NestRotation[] {
  if (mode === "cross_grain") return [0, 180, 90, 270];
  if (mode === "one_way" || (mode === undefined && oneWay)) return [0];
  return [0, 180];
}

const inWidth = (y: number, widthMm: number) => y >= -0.01 && y <= widthMm + 0.01;

type Prepared = {
  instances: Instance[];
  widthMm: number;
  W: number;
  maxLength: number;
  nfpCache: Map<string, Path64>;
  /** Rapport na escala interna (0 = sem trava naquele sentido); null sem casamento. */
  repeat: { x: number; y: number } | null;
  /** Por cópia e giro: onde ela pode começar a roupa na trama (`groupStarts`). */
  starts: Map<string, Uint8Array | null>;
  groups: Map<number, Grouped[]>;
};

/** Giros deste encaixe: com rapport, nunca 90° (a listra viraria). */
function rotationsFor(options: Pick<NestOptions, "rotationMode" | "oneWay" | "match">): NestRotation[] {
  const all = rotationsForMode(options.rotationMode, options.oneWay);
  return hasRepeat(options.match?.repeat) ? all.filter((r) => r === 0 || r === 180) : all;
}

/** Formas, giros e o cache de NFP: tudo o que não depende da ordem (reaproveitado entre as tentativas da busca). */
function prepare(pieces: readonly NestPiece[], options: Omit<NestOptions, "onProgress">): Prepared {
  const widthMm = options.widthMm;
  if (!(widthMm > 0)) throw new Error("Largura do tecido inválida.");
  const { inflate, tolerance } = inflation(options.gapMm, options.toleranceMm);
  const rotations = rotationsFor(options);

  const instances: Instance[] = [];
  for (const piece of pieces) {
    if (!Number.isInteger(piece.quantity) || piece.quantity < 0) throw new Error(`Quantidade inválida em "${piece.id}".`);
    if (piece.quantity === 0) continue;
    const pieceArea = polygonArea(piece.outline as Point[]);
    const variants = piece.fold
      ? rotations
          .filter((r) => r === 0 || r === 180)
          .flatMap((r) => [false, true].map((m) => makeVariant(piece, r, m, widthMm, inflate, tolerance)))
          // Na dobra, a forma inchada passa da borda de propósito; do outro lado a peça de verdade tem de caber.
          .filter((v) => piece.outline.every((p) => inWidth(v.linear.b * p.x + v.linear.d * p.y + v.edgeTy!, widthMm)))
      : rotations.map((r) => makeVariant(piece, r, piece.mirrored === true, widthMm, inflate, tolerance));
    for (let copy = 0; copy < piece.quantity; copy++) instances.push({ piece, copy, area: pieceArea, variants, all: variants });
  }
  // Maiores primeiro; empate pela ordem de entrada (estável).
  instances.sort((x, y) => y.area - x.area);

  // Comprimento máximo do risco: todas as peças enfileiradas.
  const match = hasRepeat(options.match?.repeat) ? options.match : undefined;
  const repeat = match ? { x: match.repeat.warpMm * SCALE, y: match.repeat.weftMm * SCALE } : null;
  const groups = new Map<number, Grouped[]>();
  if (match) {
    const linear = new Map(pieces.map((p) => [p.id, linearFor(p.grain, 0, p.mirrored === true)]));
    const members = matchMembers(matchEdges(match.links, pieces), (p) => applyAffine(linear.get(p.pieceId)!, p));
    for (const inst of instances) {
      const m = members.get(copyKey(inst.piece.id, inst.copy));
      if (!m) continue;
      inst.match = { ...m, extent: new Map(inst.variants.map((v) => [v.rotation, [v.minY, v.maxY]])) };
      groups.set(m.group, [...(groups.get(m.group) ?? []), inst.match]);
    }
  }

  // Cada peça casada pode deixar até um rapport de vão antes dela.
  const slack = repeat && groups.size > 0 ? instances.length * Math.ceil(repeat.x) : 0;
  const maxLength = instances.reduce((s, i) => s + Math.max(0, ...i.variants.map((v) => v.maxX - v.minX)), 0) + 10 * SCALE + slack;
  return { instances, widthMm, W: Math.round(widthMm * SCALE), maxLength, nfpCache: new Map(), repeat, starts: new Map(), groups };
}

/**
 * Com rapport na trama, a primeira peça da roupa decide onde as outras
 * podem ficar na largura. Uma peça quase tão larga quanto o tecido só cabe
 * em algumas fases, então a primeira só pode começar onde todas ainda
 * caibam. Devolve, a partir de `y0`, quais posições servem (null = todas).
 */
function groupStarts(prep: Prepared, inst: Instance, rotation: NestRotation, y0: number, y1: number): Uint8Array | null {
  const key = `${copyKey(inst.piece.id, inst.copy)}|${rotation}`;
  const known = prep.starts.get(key);
  if (known !== undefined) return known;
  const R = prep.repeat!.y;
  const me = inst.match!;
  const sign = rotation === 180 ? -1 : 1;
  const tight: { lo: number; hi: number; offset: number }[] = [];
  for (const m of prep.groups.get(me.group) ?? []) {
    const extent = m.extent.get(rotation);
    if (!extent || m === me) continue;
    const lo = -extent[0];
    const hi = prep.W - extent[1];
    // Com um rapport inteiro de sobra, qualquer fase tem lugar; mais larga que o tecido, não cabe em nenhuma.
    if (hi >= lo && hi - lo < R + 1) tight.push({ lo, hi, offset: sign * (m.y - me.y) * SCALE });
  }
  let out: Uint8Array | null = null;
  if (tight.length) {
    out = new Uint8Array(y1 - y0 + 1);
    for (let y = y0; y <= y1; y++) out[y - y0] = tight.every((t) => nextInPhase(t.lo, { m: R, at: y + t.offset }) <= t.hi) ? 1 : 0;
  }
  prep.starts.set(key, out);
  return out;
}

type Placed = {
  placements: NestPlacement[];
  unplaced: NestResult["unplaced"];
  piecesArea: number;
  lengthMm: number;
};

/**
 * Critério de posição:
 * - "right": a que menos alonga o risco (o fim da peça mais à esquerda), depois a mais embaixo;
 * - "left": encosto (o começo da peça mais à esquerda, depois embaixo), que preenche o vão de trás antes de avançar;
 * - "hole": buraco primeiro. Se a peça cabe sem alongar o risco, vai para onde encosta em mais coisas (outras
 *   peças e as bordas do tecido), o vão mais justo; senão, a que menos alonga. É o que põe as peças pequenas,
 *   que vão por último, nos buracos que as grandes deixaram.
 */
export type NestPlacementCriterion = "right" | "left" | "hole";
type Criterion = NestPlacementCriterion;

/** Distância (em unidades de SCALE) abaixo da qual um ponto conta como encostado numa borda. */
const CONTACT_EPS = 1;

/** Ponto sobre o contorno do polígono (a menos de `CONTACT_EPS`)? */
function onBoundary(q: { x: number; y: number }, path: Path64): boolean {
  for (let i = 0; i < path.length; i++) {
    const a = path[i]!;
    const b = path[(i + 1) % path.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / len2));
    const ex = a.x + t * dx - q.x;
    const ey = a.y + t * dy - q.y;
    if (ex * ex + ey * ey <= CONTACT_EPS * CONTACT_EPS) return true;
  }
  return false;
}

type Deadline = { at: number; now: () => number };

type PlaceOptions = {
  onProgress?: (done: number, total: number) => void;
  /** Desiste (null) assim que o risco passa desse comprimento em mm: na busca, uma ordem que já perdeu não precisa terminar. */
  bound?: number;
  criterion?: Criterion;
  /** Desiste (null) se o relógio passar disto no meio da ordem (o prazo da busca). */
  deadline?: Deadline;
};

/** Põe as cópias na ordem dada, cada uma pelo critério de posição (padrão: a que menos alonga o risco). */
function placeInOrder(prep: Prepared, order: readonly Instance[], opts: PlaceOptions = {}): Placed | null {
  const { onProgress, bound, criterion = "right", deadline } = opts;
  const { W, maxLength, nfpCache } = prep;
  const placed: { variant: Variant; x: number; y: number }[] = [];
  const placements: NestPlacement[] = [];
  const unplaced: NestResult["unplaced"] = [];
  let piecesArea = 0;
  let lengthMm = 0;
  /** Fim do risco até agora, nas formas de cálculo (inchadas), em unidades de SCALE. */
  let usedX = 0;
  /** Onde cada roupa casada ficou: o giro e a translação do grupo, pela primeira peça dela. */
  const leaders = new Map<number, { rotation: NestRotation; x: number; y: number }>();

  for (const [index, inst] of order.entries()) {
    if (index > 0) onProgress?.(index, order.length);
    if (deadline && deadline.now() > deadline.at) return null;
    let best: { variant: Variant; x: number; y: number } | null = null;
    // Para "hole": [fora do buraco (0/1), −encostos, fim da peça, y]; menor ganha.
    let bestScore: number[] | null = null;
    const { repeat } = prep;
    const leader = inst.match && leaders.get(inst.match.group);
    // As outras peças da roupa seguem o giro da primeira.
    const variants = leader ? inst.all.filter((v) => v.rotation === leader.rotation) : inst.variants;
    for (const v of variants) {
      // Posições em que a forma fica dentro do tecido (o "inner fit").
      const x0 = -v.minX;
      const x1 = maxLength - v.maxX;
      const edge = v.edgeTy === undefined ? null : Math.round(v.edgeTy * SCALE);
      const y0 = edge ?? -v.minY;
      const y1 = edge ?? W - v.maxY;
      if (y1 < y0) continue;
      const starts = repeat && repeat.y > 0 && inst.match && !leader ? groupStarts(prep, inst, v.rotation, y0, y1) : null;
      if (starts && !starts.includes(1)) continue;
      const fit: Path64 = [
        { x: x0, y: y0 },
        { x: x1, y: y0 },
        { x: x1, y: y1 },
        { x: x0, y: y1 },
      ];
      const blocked: Paths64 = placed.map((p) => {
        const key = `${p.variant.key}>${v.key}`;
        let nfp = nfpCache.get(key);
        if (!nfp) {
          nfp = noFitPolygon(p.variant, v);
          nfpCache.set(key, nfp);
        }
        return nfp.map((q) => ({ x: q.x + p.x, y: q.y + p.y }));
      });
      const consider = (q: { x: number; y: number }) => {
        if (criterion === "hole") {
          const right = q.x + v.maxX;
          const inHole = placed.length > 0 && right <= usedX;
          let contacts = 0;
          if (inHole) {
            if (q.y - y0 <= CONTACT_EPS) contacts++;
            if (y1 - q.y <= CONTACT_EPS) contacts++;
            if (q.x - x0 <= CONTACT_EPS) contacts++;
            for (const b of blocked) if (onBoundary(q, b)) contacts++;
          }
          const score = [inHole ? 0 : 1, -contacts, right, q.y];
          if (!bestScore || lexLess(score, bestScore)) {
            bestScore = score;
            best = { variant: v, x: q.x, y: q.y };
          }
          return;
        }
        const key = criterion === "right" ? q.x + v.maxX : q.x + v.minX;
        const bestKey = best ? (criterion === "right" ? best.x + best.variant.maxX : best.x + best.variant.minX) : 0;
        if (!best || key < bestKey || (key === bestKey && q.y < best.y)) best = { variant: v, x: q.x, y: q.y };
      };

      const sign = v.rotation === 180 ? -1 : 1;
      const phase = (m: number, start: number, offset: number) => (m > 0 ? { m, at: start + sign * offset * SCALE } : null);
      const px = leader && repeat ? phase(repeat.x, leader.x, inst.match!.x) : null;
      const py = leader && repeat ? phase(repeat.y, leader.y, inst.match!.y) : null;
      if (edge !== null || px || py) {
        onLines({ blocked, x0, y0, y1, px, py, ends: criterion === "hole", until: usedX - v.maxX }, consider);
        continue;
      }

      const allowed = (y: number) => !starts || starts[Math.round(y) - y0] === 1;
      if (starts) {
        // Além dos encaixes de sempre, o começo de cada faixa permitida da largura.
        for (let y = y0; y <= y1; y++) {
          if (!allowed(y) || (y > y0 && allowed(y - 1))) continue;
          onLines({ blocked, x0, y0: y, y1: y, px: null, py: null, ends: criterion === "hole", until: usedX - v.maxX }, consider);
        }
      }
      const free = blocked.length ? difference([fit], union(blocked, FillRule.NonZero), FillRule.NonZero) : [fit];
      for (const path of free) {
        for (const q of path) {
          // Dentro da faixa (o recorte pode devolver ponto na borda exata).
          if (q.y < y0 || q.y > y1 || q.x < x0 || !allowed(q.y)) continue;
          consider(q);
        }
      }
    }
    if (!best) {
      unplaced.push({ pieceId: inst.piece.id, copy: inst.copy });
      continue;
    }
    best = best as { variant: Variant; x: number; y: number };
    placed.push(best);
    if (inst.match && !leader) {
      const sign = best.variant.rotation === 180 ? -1 : 1;
      leaders.set(inst.match.group, {
        rotation: best.variant.rotation,
        x: best.x - sign * inst.match.x * SCALE,
        y: best.y - sign * inst.match.y * SCALE,
      });
    }
    usedX = Math.max(usedX, best.x + best.variant.maxX);
    const transform: Affine = { ...best.variant.linear, tx: best.x / SCALE, ty: best.variant.edgeTy ?? best.y / SCALE };
    placements.push({ pieceId: inst.piece.id, copy: inst.copy, rotation: best.variant.rotation, mirrored: best.variant.mirrored, transform });
    piecesArea += inst.area;
    for (const p of inst.piece.outline) lengthMm = Math.max(lengthMm, applyAffine(transform, p).x);
    if (bound !== undefined && lengthMm > bound) return null;
  }

  onProgress?.(order.length, order.length);
  return { placements, unplaced, piecesArea, lengthMm };
}

/**
 * Candidatos quando a peça só pode ficar em certas retas: casada (a fase do
 * rapport fixa x, y ou os dois) ou na dobra do tubo (y fixo). `until`: até
 * esse x a peça ainda cabe dentro do risco; `ends` pede também o fim de
 * cada vão (o encaixe nos buracos).
 */
function onLines(
  l: { blocked: Paths64; x0: number; y0: number; y1: number; px: Phase | null; py: Phase | null; ends: boolean; until: number },
  consider: (q: { x: number; y: number }) => void,
) {
  const { x0, y0, y1, px, py, ends, until } = l;
  const boxes = l.blocked.map((path) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of path) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    return { path, minX, maxX, minY, maxY };
  });

  if (px && y0 < y1) {
    // Retas em pé, uma por repetição no fio, até a primeira com lugar (para buracos, todas as de dentro do risco).
    const last = boxes.reduce((s, b) => Math.max(s, b.maxX), x0) + px.m + 1;
    for (let x = nextInPhase(x0, px); x <= last; x = nextInPhase(x + 1, px)) {
      let found = false;
      for (const s of freeSpans(boxes.filter((b) => b.minX < x && b.maxX > x).map((b) => b.path), x, "x", y0, y1)) {
        const y = py ? nextInPhase(s.from, py) : s.from;
        if (y > s.to) continue;
        found = true;
        consider({ x, y });
        if (ends && s.to > y) consider({ x, y: py ? lastInPhase(s.to, py) : s.to });
        if (!ends) break;
      }
      if (found && (!ends || x > until)) return;
    }
    return;
  }

  // Retas deitadas: a borda do tubo, ou uma por repetição na trama.
  for (let y = py ? nextInPhase(y0, py) : y0; y <= y1; y = py ? nextInPhase(y + 1, py) : y + 1) {
    const near = boxes.filter((b) => b.minY < y && b.maxY > y).map((b) => b.path);
    for (const s of freeSpans(near, y, "y", x0, Infinity)) {
      const x = px ? nextInPhase(s.from, px) : s.from;
      if (x > s.to) continue;
      consider({ x, y });
      if (!ends) break;
      const end = px && s.to !== Infinity ? lastInPhase(s.to, px) : s.to;
      if (end !== Infinity && end > x) consider({ x: end, y });
    }
  }
}

function lexLess(a: number[], b: number[]): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! < b[i]!;
  return false;
}

function toResult(prep: Prepared, r: Placed): NestResult {
  return {
    placements: r.placements,
    unplaced: r.unplaced,
    widthMm: prep.widthMm,
    lengthMm: r.lengthMm,
    piecesAreaMm2: r.piecesArea,
    efficiency: r.lengthMm > 0 ? r.piecesArea / (r.lengthMm * prep.widthMm) : 0,
  };
}

/** Uma passada: as peças da maior para a menor. Rápido e determinístico; a base da busca. */
export function nest(pieces: readonly NestPiece[], options: NestOptions): NestResult {
  const prep = prepare(pieces, options);
  return toResult(prep, placeInOrder(prep, prep.instances, { onProgress: options.onProgress, criterion: options.placement })!);
}

export type NestSearchOptions = Omit<NestOptions, "onProgress"> & {
  /** Tentativas além das ordens iniciais (padrão 200). Com o mesmo número, o mesmo risco. */
  iterations?: number;
  /** Teto de tempo em ms (padrão: sem teto). Passado o teto, devolve o melhor até ali. */
  timeLimitMs?: number;
  /** Semente do sorteio das trocas (padrão 1). */
  seed?: number;
  /** Relógio (para teste); padrão `performance.now`/`Date.now`. */
  now?: () => number;
  /** Chamado a cada tentativa: quantas foram, o total e o melhor risco até agora. */
  onProgress?: (done: number, total: number, best: NestResult) => void;
  /** Para a busca (o usuário pediu): devolve o melhor até ali. */
  shouldStop?: () => boolean;
};

/** Gerador pseudoaleatório pequeno e repetível (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const better = (a: Placed, b: Placed) => a.unplaced.length < b.unplaced.length || (a.unplaced.length === b.unplaced.length && a.lengthMm < b.lengthMm - 1e-6);

/**
 * Busca de um risco melhor: o mesmo posicionamento guloso, em várias ordens.
 * Começa pelas ordens clássicas (área, comprimento, largura, caixa), nos dois
 * critérios de posição (o que menos alonga e o encosto), e depois
 * troca peças de lugar a partir da melhor, guardando o menor comprimento.
 * Uma tentativa que já passou do melhor é abandonada no meio. Determinística
 * para o mesmo número de tentativas e a mesma semente; com `timeLimitMs`,
 * pode parar antes num computador lento (sempre com o melhor até ali, nunca
 * pior que `nest`).
 */
export function nestSearch(pieces: readonly NestPiece[], options: NestSearchOptions): NestResult {
  const now = options.now ?? (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
  const deadline: Deadline | undefined = options.timeLimitMs === undefined ? undefined : { at: now() + options.timeLimitMs, now };
  const iterations = Math.max(0, Math.trunc(options.iterations ?? 200));
  const mode = options.rotationMode ?? (options.oneWay ? "one_way" : "two_way");
  if (mode !== "cross_grain" || hasRepeat(options.match?.repeat)) return searchOnce(pieces, options, iterations, deadline, true, options.onProgress)!;

  // Com 90° liberado, metade da busca fica só em 0° e 180°: o guloso pega o 90° quando ele parece melhor
  // para a peça e a busca segue dali, perdendo o risco que fecha com o fio no comprimento (na saia de
  // teste, 83% contra 94%). A metade em quatro sentidos vai primeiro: a passada dela é a de `nest`, o
  // piso do resultado; a outra metade fica com o que sobrar do prazo e pode desistir no meio.
  const firstIts = Math.floor(iterations / 2);
  const firstDeadline = deadline && options.timeLimitMs !== undefined ? { at: deadline.at - options.timeLimitMs / 2, now } : undefined;
  const total = 2 * SEARCH_STARTS + iterations;
  const a = searchOnce(pieces, options, firstIts, firstDeadline, true, (done, _t, best) => options.onProgress?.(Math.min(total, done), total, best))!;
  const offset = SEARCH_STARTS + firstIts;
  const b = searchOnce(pieces, { ...options, rotationMode: "two_way", oneWay: false }, iterations - firstIts, deadline, false, (done, _t, best) =>
    options.onProgress?.(Math.min(total, offset + done), total, notWorse(best, a) ? best : a),
  );
  return b && notWorse(b, a) && b.lengthMm < a.lengthMm ? b : a;
}

const notWorse = (a: NestResult, b: NestResult) => a.unplaced.length < b.unplaced.length || (a.unplaced.length === b.unplaced.length && a.lengthMm <= b.lengthMm);

/** Ordens iniciais × critérios de posição, antes das trocas. */
const START_ORDERS = 4;
const CRITERIA: Criterion[] = ["right", "left", "hole"];
const SEARCH_STARTS = START_ORDERS * CRITERIA.length;

/**
 * Uma busca num modo de giro. Com `mandatoryBase`, a primeira passada (a de `nest`) sempre termina; sem,
 * até ela respeita o prazo e a busca pode devolver null.
 */
function searchOnce(
  pieces: readonly NestPiece[],
  options: NestSearchOptions,
  iterations: number,
  deadline: Deadline | undefined,
  mandatoryBase: boolean,
  onProgress: NestSearchOptions["onProgress"],
): NestResult | null {
  const prep = prepare(pieces, options);
  const outOfTime = () => (deadline !== undefined && deadline.now() > deadline.at) || options.shouldStop?.() === true;

  const ext = (i: Instance, f: (v: Variant) => number) => Math.max(...i.variants.map(f));
  const len = (i: Instance) => ext(i, (v) => v.maxX - v.minX);
  const wid = (i: Instance) => ext(i, (v) => v.maxY - v.minY);
  const base = prep.instances;
  const starts: Instance[][] = [
    base,
    [...base].sort((x, y) => len(y) - len(x)),
    [...base].sort((x, y) => wid(y) - wid(x)),
    [...base].sort((x, y) => len(y) * wid(y) - len(x) * wid(x)),
  ];
  const total = SEARCH_STARTS + iterations;

  const first = placeInOrder(prep, base, mandatoryBase ? {} : { deadline });
  if (!first) return null;
  let best = first;
  let bestOrder = base;
  let bestCriterion: Criterion = "right";
  let done = 1;
  onProgress?.(done, total, toResult(prep, best));
  const boundOf = () => (best.unplaced.length === 0 ? best.lengthMm : undefined);
  for (const criterion of CRITERIA) {
    for (const order of starts) {
      if (order === base && criterion === "right") continue;
      if (outOfTime()) return toResult(prep, best);
      const r = placeInOrder(prep, order, { bound: boundOf(), criterion, deadline });
      if (r && better(r, best)) {
        best = r;
        bestOrder = order;
        bestCriterion = criterion;
      }
      onProgress?.(++done, total, toResult(prep, best));
    }
  }

  const random = rng(options.seed ?? 1);
  const n = bestOrder.length;
  for (let k = 0; k < iterations && n > 1; k++) {
    if (outOfTime()) break;
    const order = [...bestOrder];
    const i = Math.floor(random() * n);
    let j = Math.floor(random() * (n - 1));
    if (j >= i) j++;
    const kind = random();
    const inst = order[i]!;
    if (kind < 0.25 && inst.all.length > 1) {
      // Fixa o giro de uma cópia (ou a deixa livre de novo): o guloso escolhe o giro de cada peça
      // olhando só para ela, e às vezes o giro "pior" agora encaixa melhor as próximas.
      const pick = Math.floor(random() * (inst.all.length + 1));
      order[i] = { ...inst, variants: pick === inst.all.length ? inst.all : [inst.all[pick]!] };
    } else if (kind < 0.625) {
      // Troca duas peças de lugar.
      [order[i], order[j]] = [order[j]!, order[i]!];
    } else {
      // Leva uma peça para outra posição.
      const [moved] = order.splice(i, 1);
      order.splice(j, 0, moved!);
    }
    // Só trocou cópias da mesma peça com os mesmos giros: o risco sai igual.
    if (order.every((x, m) => x.piece === bestOrder[m]!.piece && x.variants.length === bestOrder[m]!.variants.length && x.variants[0] === bestOrder[m]!.variants[0])) {
      onProgress?.(++done, total, toResult(prep, best));
      continue;
    }
    const r = placeInOrder(prep, order, { bound: boundOf(), criterion: bestCriterion, deadline });
    if (r && better(r, best)) {
      best = r;
      bestOrder = order;
    }
    onProgress?.(++done, total, toResult(prep, best));
  }
  return toResult(prep, best);
}
