import {
  cubicPoint,
  finishShapes,
  holeShapes,
  internalLineShapes,
  LABEL_CHAR_WIDTH,
  labelSpot,
  notchMarks,
  segmentStart,
  type LabelSpot,
  type PatternDocument,
  type Piece,
  type Point,
  type Polygon,
} from "@alinhavo/geometry";

/**
 * Os textos do canvas do editor (Fase 15.4): onde cada um é escrito e o espaço que ocupa. As camadas
 * desenham por estas contas e a etiqueta do molde desvia delas, então as duas não se desencontram.
 * As letras têm tamanho fixo na tela: `px` converte pixels em mm no zoom em vista.
 */

export type Px = (n: number) => number;
/** Um texto do canvas: `x`/`y` é a linha de base, na âncora. */
export type CanvasText = { text: string; x: number; y: number; size: number; anchor: "start" | "middle" | "end" };
type Box = { center: Point; hw: number; hh: number; /** Em graus. */ angle: number };
export type Segment = readonly [Point, Point];

/** Ponto do meio do segmento (para etiquetas). */
export function segmentMid(piece: Piece, index: number): Point {
  const seg = piece.outline[index]!;
  const a = piece.points[segmentStart(piece, index)]!;
  const b = piece.points[seg.to]!;
  return seg.kind === "cubic" ? cubicPoint({ p0: a, c1: seg.c1, c2: seg.c2, p3: b }, 0.5) : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** "dobra", do lado de fora da parte. */
export function foldText(piece: Piece, index: number, px: Px): CanvasText {
  const mid = segmentMid(piece, index);
  const list = Object.values(piece.points);
  const n = Math.max(list.length, 1);
  const c = { x: list.reduce((s, p) => s + p.x, 0) / n, y: list.reduce((s, p) => s + p.y, 0) / n };
  const len = Math.hypot(mid.x - c.x, mid.y - c.y) || 1;
  const out = { x: (mid.x - c.x) / len, y: (mid.y - c.y) / len };
  return {
    text: "dobra",
    x: mid.x + out.x * px(8),
    y: mid.y + out.y * px(8) + px(4),
    size: px(11),
    anchor: out.x < -0.3 ? "end" : out.x > 0.3 ? "start" : "middle",
  };
}

/** O rótulo da linha interna, logo acima do meio dela. */
export function internalLineText(l: ReturnType<typeof internalLineShapes>[number], px: Px): CanvasText | null {
  if (!l.label) return null;
  const mid = l.c1 && l.c2 ? cubicPoint({ p0: l.from, c1: l.c1, c2: l.c2, p3: l.to }, 0.5) : { x: (l.from.x + l.to.x) / 2, y: (l.from.y + l.to.y) / 2 };
  return { text: l.label, x: mid.x, y: mid.y - px(4), size: px(10), anchor: "middle" };
}

/** Os lugares do nome do pique em volta da ponta, em px, do preferido ao último: em cima, embaixo e dos lados, cada vez mais longe. */
const NOTCH_SPOTS = [0, 11, 20].flatMap((d) => [
  { dx: 0, dy: -3 - d, anchor: "middle" as const },
  { dx: 0, dy: 11 + d, anchor: "middle" as const },
  { dx: 4 + d, dy: 3, anchor: "start" as const },
  { dx: -4 - d, dy: 3, anchor: "end" as const },
]);

/** O nome do pique, num dos lugares em volta da ponta dele (`notchSpots`; 0 = em cima). */
export function notchText(m: ReturnType<typeof notchMarks>[number], px: Px, spot = 0): CanvasText | null {
  const tip = m.ticks[0]?.[1];
  const at = NOTCH_SPOTS[spot] ?? NOTCH_SPOTS[0]!;
  return m.label && tip ? { text: m.label, x: tip.x + px(at.dx), y: tip.y + px(at.dy), size: px(9), anchor: at.anchor } : null;
}

export const notchKey = (piece: string, notch: string) => `${piece}:${notch}`;

const overlap = (a: Box, b: Box) =>
  Math.max(0, a.hw + b.hw - Math.abs(a.center.x - b.center.x)) * Math.max(0, a.hh + b.hh - Math.abs(a.center.y - b.center.y));

/**
 * O lugar do nome de cada pique no degrau de zoom: o primeiro livre dos números das costuras, dos outros textos
 * e dos nomes já postos; sem lugar livre, o que menos encosta. Vale para o degrau inteiro, como a etiqueta.
 */
export function notchSpots(doc: PatternDocument, step: number): Map<string, number> {
  const { far, near } = stepPx(step);
  const fixed = canvasBoxes(doc, far, null);
  const taken = canvasBoxes(doc, near, null).map((b, i) => union(fixed[i]!, b));
  const out = new Map<string, number>();
  for (const piece of doc.pieces)
    for (const m of notchMarks(piece)) {
      if (!notchText(m, far)) continue;
      let best = { spot: 0, cost: Infinity, box: null as Box | null };
      for (let spot = 0; spot < NOTCH_SPOTS.length && best.cost > 0; spot++) {
        const box = union(textBox(notchText(m, far, spot)!), textBox(notchText(m, near, spot)!));
        const cost = taken.reduce((sum, b) => sum + overlap(box, b), 0);
        if (cost < best.cost) best = { spot, cost, box };
      }
      out.set(notchKey(piece.id, m.id), best.spot);
      taken.push(best.box!);
    }
  return out;
}

/** O texto da etiqueta de acabamento, a partir do centro dela (gira com ela). */
export function finishText(text: string, height: number, px: Px): CanvasText {
  const size = Math.min(height * 0.5, px(11));
  return { text: text || "Etiqueta", x: 0, y: size * 0.36, size, anchor: "middle" };
}

/** Raio do número da costura e do furo desenhados. */
export const seamRadius = (px: Px) => px(9);
export const holeRadius = (diameter: number, px: Px) => Math.max(diameter / 2, px(3));

/** Alto e baixo da letra em volta da linha de base, em alturas de letra. */
const ASCENT = 0.85;
const DESCENT = 0.25;

function textBox(t: CanvasText): Box {
  const w = t.text.length * LABEL_CHAR_WIDTH * t.size;
  const x = t.anchor === "middle" ? t.x : t.anchor === "start" ? t.x + w / 2 : t.x - w / 2;
  return { center: { x, y: t.y + ((DESCENT - ASCENT) / 2) * t.size }, hw: w / 2, hh: ((ASCENT + DESCENT) / 2) * t.size, angle: 0 };
}

/** Os textos e marcas de todas as partes que a etiqueta não deve cobrir, num zoom (`spots` nulo: sem os nomes dos piques). */
function canvasBoxes(doc: PatternDocument, px: Px, spots: Map<string, number> | null): Box[] {
  const out: Box[] = [];
  const add = (t: CanvasText | null) => t && out.push(textBox(t));
  const square = (center: Point, r: number) => out.push({ center, hw: r, hh: r, angle: 0 });
  for (const piece of doc.pieces) {
    if (piece.fold !== undefined && piece.outline[piece.fold]) add(foldText(piece, piece.fold, px));
    for (const l of internalLineShapes(piece)) add(internalLineText(l, px));
    if (spots) for (const m of notchMarks(piece)) add(notchText(m, px, spots.get(notchKey(piece.id, m.id))));
    for (const h of holeShapes(piece)) square(h.center, 2 * holeRadius(h.diameter, px));
    for (const s of finishShapes(piece)) {
      if (s.kind !== "etiqueta") continue;
      const f = piece.finishes?.find((x) => x.id === s.id);
      const t = textBox(finishText(f?.kind === "etiqueta" ? f.text : "", s.height, px));
      // O retângulo e o texto, que pode passar dele; os dois no mesmo centro.
      out.push({ center: s.center, hw: Math.max(s.width / 2, t.hw), hh: Math.max(s.height / 2, t.hh + Math.abs(t.center.y)), angle: s.rotation });
    }
    for (const seam of doc.seams)
      for (const e of [seam.a, seam.b]) if (e.piece === piece.id && piece.outline[e.segment]) square(segmentMid(piece, e.segment), seamRadius(px));
  }
  return out;
}

/** O lugar da etiqueta só é refeito quando o zoom muda de degrau (um quarto de oitava), não a cada passo da roda. */
export const labelStep = (scale: number) => 2 ** (Math.round(Math.log2(scale) * 4) / 4);
const HALF_STEP = 2 ** (1 / 8);
/** As duas pontas do degrau, em mm por pixel. */
const stepPx = (step: number) => ({ far: (n: number) => (n * HALF_STEP) / step, near: (n: number) => n / (step * HALF_STEP) });

/** Altura da letra da etiqueta na tela, em px: a normal e a menor que ainda se lê. */
const LABEL_PX = [11, 9] as const;
/** Só o nome, quando a etiqueta inteira não cabe: até um pouco menor. */
const NAME_PX = [11, 9, 8] as const;

/**
 * O que a etiqueta de uma parte deve evitar, além do que `labelObstacles` já dá: os textos do canvas, também
 * os das vizinhas que passam por cima dela. Vale para o degrau de zoom inteiro: em mm, o texto muda de tamanho
 * dentro dele, e a caixa cobre as duas pontas (as posições são lineares em px, então o meio fica dentro).
 */
export function canvasTextObstacles(doc: PatternDocument, step: number, spots = notchSpots(doc, step)): Map<string, Segment[]> {
  const px = stepPx(step);
  const far = canvasBoxes(doc, px.far, spots);
  const near = canvasBoxes(doc, px.near, spots);
  // Nenhuma etiqueta passa entre duas linhas da caixa: elas ficam mais perto que a menor letra.
  const gap = NAME_PX.at(-1)! / step;
  const boxes = far.map((b, i) => rows(union(b, near[i]!), gap));
  return new Map(
    doc.pieces.map((piece) => {
      const pts = piece.outline.flatMap((s) => (s.kind === "cubic" ? [s.c1, s.c2, piece.points[s.to]!] : [piece.points[s.to]!]));
      const [x0, x1] = [Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.x))];
      const [y0, y1] = [Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.y))];
      const touches = (s: Segment[]) =>
        Math.max(...s.flat().map((p) => p.x)) >= x0 &&
        Math.min(...s.flat().map((p) => p.x)) <= x1 &&
        Math.max(...s.flat().map((p) => p.y)) >= y0 &&
        Math.min(...s.flat().map((p) => p.y)) <= y1;
      return [piece.id, boxes.filter(touches).flat()];
    }),
  );
}

/** A caixa que cobre as duas. As giradas têm o mesmo centro nos dois zooms. */
function union(a: Box, b: Box): Box {
  if (a.angle) return { ...a, hw: Math.max(a.hw, b.hw), hh: Math.max(a.hh, b.hh) };
  const x0 = Math.min(a.center.x - a.hw, b.center.x - b.hw);
  const x1 = Math.max(a.center.x + a.hw, b.center.x + b.hw);
  const y0 = Math.min(a.center.y - a.hh, b.center.y - b.hh);
  const y1 = Math.max(a.center.y + a.hh, b.center.y + b.hh);
  return { center: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, hw: (x1 - x0) / 2, hh: (y1 - y0) / 2, angle: 0 };
}

/** A caixa em retas: os dois lados e linhas deitadas a no máximo `gap` uma da outra. */
function rows(b: Box, gap: number): Segment[] {
  const cos = Math.cos((b.angle * Math.PI) / 180);
  const sin = Math.sin((b.angle * Math.PI) / 180);
  const at = (x: number, y: number): Point => ({ x: b.center.x + x * cos - y * sin, y: b.center.y + x * sin + y * cos });
  const out: Segment[] = [
    [at(-b.hw, -b.hh), at(-b.hw, b.hh)],
    [at(b.hw, -b.hh), at(b.hw, b.hh)],
  ];
  const n = Math.max(1, Math.ceil((2 * b.hh) / gap));
  for (let i = 0; i <= n; i++) {
    const y = -b.hh + (2 * b.hh * i) / n;
    out.push([at(-b.hw, y), at(b.hw, y)]);
  }
  return out;
}

export type ScreenLabel = { spot: LabelSpot; lines: readonly string[]; kind: "completa" | "nome" };

/**
 * O que se escreve na parte neste zoom: a etiqueta inteira, se couber em lugar livre; senão só o nome, também em
 * lugar livre; senão nada (o nome continua na dica ao parar o mouse). No papel é diferente: a etiqueta sai sempre.
 */
export function screenLabel(polygon: Polygon, lines: readonly string[], name: string, obstacles: readonly Segment[], step: number): ScreenLabel | null {
  const full = labelSpot(polygon, lines, obstacles, LABEL_PX.map((h) => h / step));
  if (full.clear) return { spot: full, lines, kind: "completa" };
  const only = labelSpot(polygon, [name], obstacles, NAME_PX.map((h) => h / step));
  return only.clear ? { spot: only, lines: [name], kind: "nome" } : null;
}
