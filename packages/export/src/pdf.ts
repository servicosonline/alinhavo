import {
  dartShapes,
  holeShapes,
  internalLineShapes,
  labelLineCenter,
  labelObstacles,
  labelSpot,
  notchMarks,
  pieceAtSize,
  pieceLabel,
  type LabelInfo,
  type PatternDocument,
  type Piece,
  type Point,
} from "@alinhavo/geometry";
import {
  clip,
  degrees,
  endPath,
  PDFDocument,
  type PDFFont,
  type PDFPage,
  type RGB,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
  StandardFonts,
} from "pdf-lib";
import { bounds, pieceOutlines } from "./outlines";
import { arrange, PLOT_PAD, type Placement } from "./plot-layout";

/**
 * PDF do molde em escala real (1:1), num tamanho ou no ninho (todos os
 * tamanhos sobrepostos, um traço por tamanho).
 * - A4: dividido em folhas para imprimir em casa e emendar. A primeira folha é
 *   de conferência: um quadrado de 10 cm para medir com a régua e o mapa das folhas.
 * - Plotter (A0 ou largura do rolo): as partes são arrumadas no papel
 *   (`arrange`, em `plot-layout.ts`) e o quadrado e a legenda vão no alto da
 *   primeira folha.
 * Cada parte leva a etiqueta do molde (`pieceLabel`).
 */

/** Pontos PDF por mm (1 pt = 1/72 pol). */
export const MM_TO_PT = 72 / 25.4;
export const A4 = { w: 210, h: 297 } as const;

export type Box = { minX: number; minY: number; maxX: number; maxY: number };
export type Tile = { row: number; col: number; label: string; ox: number; oy: number };
export type TileLayout = {
  orientation: "retrato" | "paisagem";
  pageW: number;
  pageH: number;
  margin: number;
  areaW: number;
  areaH: number;
  cols: number;
  rows: number;
  tiles: Tile[];
  /** Rolo: comprimento usado do papel, em mm (as páginas param nele). */
  usedH?: number;
};

const PAD = 5; // mm de folga em volta das peças

/** Divide a área do molde em folhas, escolhendo a orientação que gasta menos papel. */
export function tileLayout(box: Box, marginMm = 10): TileLayout {
  const w = box.maxX - box.minX + PAD * 2;
  const h = box.maxY - box.minY + PAD * 2;
  const make = (orientation: TileLayout["orientation"]): TileLayout => {
    const pageW = orientation === "retrato" ? A4.w : A4.h;
    const pageH = orientation === "retrato" ? A4.h : A4.w;
    const areaW = pageW - marginMm * 2;
    const areaH = pageH - marginMm * 2;
    const cols = Math.max(1, Math.ceil(w / areaW));
    const rows = Math.max(1, Math.ceil(h / areaH));
    const tiles: Tile[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        tiles.push({
          row: r,
          col: c,
          label: `${String.fromCharCode(65 + (r % 26))}${c + 1}`,
          ox: box.minX - PAD + c * areaW,
          oy: box.minY - PAD + r * areaH,
        });
      }
    }
    return { orientation, pageW, pageH, margin: marginMm, areaW, areaH, cols, rows, tiles };
  };
  const portrait = make("retrato");
  const landscape = make("paisagem");
  return landscape.tiles.length < portrait.tiles.length ? landscape : portrait;
}

/**
 * Folhas que têm alguma peça. As vazias (o espaço entre peças distantes) não
 * são impressas: só gastariam papel e atrapalhariam a emenda.
 */
export function usedTiles(layout: TileLayout, boxes: Box[]): Tile[] {
  return layout.tiles.filter((t) =>
    boxes.some((b) => b.maxX > t.ox && b.minX < t.ox + layout.areaW && b.maxY > t.oy && b.minY < t.oy + layout.areaH),
  );
}

/** Ponto do molde (mm, Y para baixo) → ponto na folha (pt, Y para cima). */
export function toPage(layout: TileLayout, tile: Tile, p: Point): Point {
  return {
    x: (layout.margin + p.x - tile.ox) * MM_TO_PT,
    y: (layout.pageH - layout.margin - (p.y - tile.oy)) * MM_TO_PT,
  };
}

/** Papel do PDF: A4 para emendar, ou plotter (A0 ou rolo, com o comprimento que o molde pedir). */
export type PdfPaper = "a4" | "a0" | "rolo-90" | "rolo-120" | "rolo-160";

export const PDF_PAPERS: Record<PdfPaper, { label: string; widthMm: number; heightMm: number | null }> = {
  a4: { label: "Folhas A4", widthMm: A4.w, heightMm: A4.h },
  a0: { label: "Plotter, folha A0", widthMm: 841, heightMm: 1189 },
  "rolo-90": { label: "Plotter, rolo de 90 cm", widthMm: 900, heightMm: null },
  "rolo-120": { label: "Plotter, rolo de 120 cm", widthMm: 1200, heightMm: null },
  "rolo-160": { label: "Plotter, rolo de 160 cm", widthMm: 1600, heightMm: null },
};

/** Página mais comprida do rolo: os leitores de PDF param em 14.400 pt (5,08 m). Mais que isso vira outra página. */
export const ROLL_PAGE_MAX_MM = 5000;

export type PdfOptions = {
  title: string;
  /** Tamanho impresso. Com `nest`, não é usado. */
  size: string;
  /** Todos os tamanhos da grade sobrepostos, um traço por tamanho (sem a linha de costura). */
  nest?: boolean;
  paper?: PdfPaper;
  /** Referência e tecido do produto, para a etiqueta de cada parte. */
  label?: LabelInfo;
};

const INK = rgb(0.11, 0.106, 0.094);
const SOFT = rgb(0.36, 0.34, 0.3);
const RED = rgb(0.76, 0.25, 0.18);
const GUIDE = rgb(0.75, 0.75, 0.75);

/** A fonte padrão do PDF só tem Latin-1: troca o resto por "-". */
const latin1 = (t: string) => t.replace(/[^\x20-\x7e\xa0-\xff]/g, "-");

const pathOf = (pts: Point[]) => `M${pts.map((p) => `${p.x} ${p.y}`).join("L")}Z`;

type Stroke = { color: RGB; width: number; dash?: number[] };
type Ink = Stroke & { d: string };

/** Tracejados do ninho: separam os tamanhos até na plotter de uma cor só. */
const NEST_DASHES: (number[] | undefined)[] = [
  undefined,
  [8, 2],
  [4, 2],
  [1.5, 1.5],
  [12, 2, 2, 2],
  [8, 2, 2, 2, 2, 2],
  [16, 4],
  [4, 4],
  [12, 2, 5, 2],
  [2, 5],
];
const NEST_COLORS = [INK, RED, rgb(0.12, 0.35, 0.62), rgb(0.13, 0.47, 0.27), rgb(0.5, 0.2, 0.55), rgb(0.65, 0.4, 0.05), rgb(0.1, 0.5, 0.52)];

/** O traço de um tamanho do ninho, pela posição dele na grade. */
export function nestStroke(index: number): Stroke {
  const dash = NEST_DASHES[index % NEST_DASHES.length];
  return { color: NEST_COLORS[index % NEST_COLORS.length]!, width: 0.35, ...(dash ? { dash } : {}) };
}

/** Uma parte pronta para desenhar, já no lugar dela no papel. */
type Drawn = {
  inks: Ink[];
  /** Pontos da linha de corte (todos os tamanhos), para a caixa da parte. */
  points: Point[];
  label: { lines: string[]; polygon: Point[]; obstacles: [Point, Point][] };
};

/** Os traços de uma parte num tamanho. `nest` = o traço do tamanho; sem ele, o desenho completo. */
function pieceInks(piece: Piece, at: (p: Point) => Point, nest?: Stroke): Ink[] {
  const { sew, cut, hasAllowance } = pieceOutlines(piece);
  const inks: Ink[] = [];
  const color = nest?.color ?? INK;
  // Espessuras e tracejados em mm: a escala do desenho vale também para eles.
  const ink = (d: string, width: number, dash?: number[]) => {
    const own = nest ? nest.dash : dash;
    inks.push({ d, width, color, ...(own ? { dash: own } : {}) });
  };
  const xy = (p: Point) => {
    const q = at(p);
    return `${q.x} ${q.y}`;
  };

  ink(pathOf(cut.points.map(at)), 0.35);
  if (hasAllowance && !nest) inks.push({ d: pathOf(sew.points.map(at)), width: 0.25, color: RED, dash: [3, 2] });
  for (const mark of notchMarks(piece)) {
    for (const [p0, p1] of mark.ticks) inks.push({ d: `M${xy(p0)}L${xy(p1)}`, width: 0.45, color });
  }
  for (const dart of dartShapes(piece)) ink(`M${xy(dart.left)}L${xy(dart.apex)}L${xy(dart.right)}`, 0.3);
  for (const l of internalLineShapes(piece)) {
    ink(l.c1 && l.c2 ? `M${xy(l.from)}C${xy(l.c1)} ${xy(l.c2)} ${xy(l.to)}` : `M${xy(l.from)}L${xy(l.to)}`, 0.3, [4, 1.5]);
  }
  for (const h of holeShapes(piece)) {
    // Círculo no diâmetro e uma cruz de 2× o diâmetro, para achar a broca.
    const r = h.diameter / 2;
    const { x, y } = at(h.center);
    const k = 0.5523 * r;
    const circle = `M${x + r} ${y}C${x + r} ${y + k} ${x + k} ${y + r} ${x} ${y + r}C${x - k} ${y + r} ${x - r} ${y + k} ${x - r} ${y}C${x - r} ${y - k} ${x - k} ${y - r} ${x} ${y - r}C${x + k} ${y - r} ${x + r} ${y - k} ${x + r} ${y}Z`;
    const cross = `M${x - 2 * r} ${y}L${x + 2 * r} ${y}M${x} ${y - 2 * r}L${x} ${y + 2 * r}`;
    inks.push({ d: circle + cross, width: 0.3, color });
  }
  return inks;
}

/** A parte nos tamanhos pedidos; fio e etiqueta uma vez só, no tamanho `labelSize`. */
function drawPiece(piece: Piece, sizes: string[], labelSize: string, nest: boolean, info: LabelInfo, at: (p: Point) => Point): Drawn {
  const graded = sizes.map((s) => pieceAtSize(piece, s));
  const inks = graded.flatMap((p, i) => pieceInks(p, at, nest ? nestStroke(i) : undefined));
  const main = pieceAtSize(piece, labelSize);
  if (main.grainline) {
    const from = at(main.grainline.from);
    const to = at(main.grainline.to);
    inks.push({ d: `M${from.x} ${from.y}L${to.x} ${to.y}${arrowHead(from, to)}${arrowHead(to, from)}`, width: 0.3, color: INK });
  }
  return {
    inks,
    points: graded.flatMap((p) => pieceOutlines(p).cut.points.map(at)),
    label: {
      lines: pieceLabel(piece, sizes, info).map(latin1),
      // No ninho, dentro do menor tamanho: assim a etiqueta não cruza os contornos.
      polygon: pieceOutlines(graded[0]!).sew.points.map(at),
      obstacles: [...graded, main].flatMap((p) => labelObstacles(p)).map(([a, b]) => [at(a), at(b)]),
    },
  };
}

export async function exportPdf(doc: PatternDocument, options: PdfOptions): Promise<Uint8Array> {
  const nest = options.nest ?? false;
  const paper = options.paper ?? "a4";
  if (!nest && !doc.sizes.includes(options.size)) throw new Error(`O tamanho ${options.size} não está na grade.`);
  if (doc.pieces.length === 0) throw new Error("O molde não tem partes para imprimir.");

  const sizes = nest ? doc.sizes : [options.size];
  const labelSize = nest ? doc.baseSize : options.size;
  const info: LabelInfo = { title: options.title, ...options.label };
  const draw = (at: (i: number) => (p: Point) => Point) => doc.pieces.map((p, i) => drawPiece(p, sizes, labelSize, nest, info, at(i)));
  let pieces = draw(() => (p) => p);

  let layout: TileLayout;
  if (paper === "a4") {
    layout = tileLayout(bounds(pieces.flatMap((p) => p.points)));
  } else {
    const boxes = pieces.map((p) => bounds(p.points));
    const plot = plotLayout(paper, boxes);
    layout = plot.layout;
    pieces = draw((i) => placer(boxes[i]!, plot.placements[i]!));
  }
  const used = usedTiles(layout, pieces.map((p) => bounds(p.points)));
  // Na plotter, o quadrado de conferência e a legenda vão na primeira folha, mesmo sem parte nela.
  if (paper !== "a4" && used[0] !== layout.tiles[0]) used.unshift(layout.tiles[0]!);
  const usedLabels = new Set(used.map((t) => t.label));

  const what = nest ? `ninho ${sizes.join(", ")}` : `tamanho ${options.size}`;
  const sheet: SheetInfo = { title: options.title, what, nestSizes: nest ? sizes : [], paper };

  const pdf = await PDFDocument.create();
  pdf.setTitle(latin1(`${options.title} - ${what}`));
  pdf.setCreator("Alinhavo");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  if (paper === "a4") conferencePage(pdf, font, bold, layout, usedLabels, sheet);

  // Uma vez por parte, e não por folha: a etiqueta cai no mesmo lugar em todas.
  const spots = pieces.map((p) => labelSpot(p.label.polygon, p.label.lines, p.label.obstacles));

  used.forEach((tile, i) => {
    const own = tileSize(layout, tile);
    const page = pdf.addPage([own.pageW * MM_TO_PT, own.pageH * MM_TO_PT]);
    const origin = toPage(own, tile, { x: 0, y: 0 });

    // Só a área da folha recebe o desenho; a margem fica livre para emendar.
    page.pushOperators(
      pushGraphicsState(),
      rectangle(own.margin * MM_TO_PT, own.margin * MM_TO_PT, own.areaW * MM_TO_PT, own.areaH * MM_TO_PT),
      clip(),
      endPath(),
    );
    pieces.forEach((piece, n) => {
      for (const ink of piece.inks) {
        page.drawSvgPath(ink.d, {
          x: origin.x,
          y: origin.y,
          scale: MM_TO_PT,
          borderColor: ink.color,
          borderWidth: ink.width,
          ...(ink.dash ? { borderDashArray: ink.dash } : {}),
        });
      }
      const spot = spots[n]!;
      const { lines } = piece.label;
      const size = spot.height * MM_TO_PT;
      lines.forEach((text, l) => {
        const c = toPage(own, tile, labelLineCenter(spot, l, lines.length));
        const half = bold.widthOfTextAtSize(text, size) / 2;
        const drop = size * 0.35; // do meio da linha até o pé da letra
        page.drawText(text, {
          ...(spot.angle === 0 ? { x: c.x - half, y: c.y - drop } : { x: c.x + drop, y: c.y - half, rotate: degrees(90) }),
          size,
          font: bold,
          color: INK,
        });
      });
    });
    page.pushOperators(popGraphicsState());

    tileFrame(page, font, own, usedLabels, tile, i, sheet);
    if (paper !== "a4" && tile === layout.tiles[0]) plotHeader(page, font, bold, own, sheet);
  });

  return pdf.save();
}

/** Altura do cabeçalho da plotter (o quadrado de 10 cm, o título e a legenda). */
const PLOT_HEADER_MM = 120;

/** Folhas da plotter: partes arrumadas na largura do papel; no A0, a orientação que gasta menos folhas. */
export function plotLayout(paper: Exclude<PdfPaper, "a4">, boxes: Box[], margin = 10): { layout: TileLayout; placements: Placement[] } {
  const { widthMm, heightMm } = PDF_PAPERS[paper];
  const items = boxes.map((b) => ({ w: b.maxX - b.minX, h: b.maxY - b.minY }));
  const make = (pageW: number, pageH: number, orientation: TileLayout["orientation"]) => {
    const areaW = pageW - margin * 2;
    const areaH = pageH - margin * 2;
    const { placements, width, height } = arrange(items, { width: areaW, pageHeight: areaH, top: PLOT_HEADER_MM });
    const cols = Math.max(1, Math.ceil(width / areaW));
    const rows = Math.max(1, Math.ceil(height / areaH));
    const tiles: Tile[] = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        tiles.push({ row, col, label: `${String.fromCharCode(65 + (row % 26))}${col + 1}`, ox: col * areaW, oy: row * areaH });
      }
    }
    const layout: TileLayout = { orientation, pageW, pageH, margin, areaW, areaH, cols, rows, tiles };
    // Rolo: a última página termina onde o molde termina.
    if (heightMm === null) layout.usedH = height;
    return { layout, placements };
  };
  if (heightMm === null) return make(widthMm, ROLL_PAGE_MAX_MM, "retrato");
  const portrait = make(widthMm, heightMm, "retrato");
  const landscape = make(heightMm, widthMm, "paisagem");
  return landscape.layout.tiles.length < portrait.layout.tiles.length ? landscape : portrait;
}

/** A folha com o comprimento dela (no rolo, só o que é usado). */
function tileSize(layout: TileLayout, tile: Tile): TileLayout {
  if (layout.usedH === undefined) return layout;
  const areaH = Math.min(layout.areaH, layout.usedH - tile.row * layout.areaH);
  return { ...layout, areaH, pageH: areaH + layout.margin * 2 };
}

/** Leva um ponto do molde para o lugar da parte no papel (girada 90° ou não, nunca espelhada). */
function placer(box: Box, to: Placement): (p: Point) => Point {
  return to.turned
    ? (p) => ({ x: to.x + (box.maxY - p.y), y: to.y + (p.x - box.minX) })
    : (p) => ({ x: to.x + (p.x - box.minX), y: to.y + (p.y - box.minY) });
}

type SheetInfo = {
  title: string;
  /** "tamanho M" ou "ninho P, M, G". */
  what: string;
  /** Tamanhos do ninho, para a legenda (vazio = um tamanho só). */
  nestSizes: string[];
  paper: PdfPaper;
};

const PRINT_REAL_SIZE = "Imprima em tamanho real (100%), sem 'ajustar à página'.";
const LEGEND_ONE = "Linha cheia: corte. Tracejada vermelha: costura. Seta dupla: fio do tecido.";
const LEGEND_NEST = "Ninho: linha de corte, piques e marcações, um traço por tamanho. Sem a linha de costura. Seta dupla: fio.";

/** O quadrado de 10 cm, com a medida embaixo e do lado. `x`, `y`: canto de baixo, em pt. */
function checkSquare(page: PDFPage, bold: PDFFont, x: number, y: number) {
  const sq = 100 * MM_TO_PT;
  page.drawRectangle({ x, y, width: sq, height: sq, borderColor: INK, borderWidth: 1 });
  page.drawText("10 cm", { x: x + sq / 2 - 12, y: y - 14, size: 10, font: bold, color: INK });
  page.drawText("10 cm", { x: x + sq + 13, y: y + sq / 2 - 14, size: 10, font: bold, color: INK, rotate: degrees(90) });
}

const LEGEND_ROWS = 8;

/** Qual traço é de qual tamanho, em colunas de 8. `x`, `y`: a primeira linha, em pt. */
function nestLegend(page: PDFPage, font: PDFFont, x: number, y: number, sizes: string[]) {
  const k = MM_TO_PT;
  sizes.forEach((size, i) => {
    const s = nestStroke(i);
    const cx = x + Math.floor(i / LEGEND_ROWS) * 45 * k;
    const cy = y - (i % LEGEND_ROWS) * 5.5 * k;
    page.drawSvgPath("M0 0L25 0", {
      x: cx,
      y: cy,
      scale: k,
      borderColor: s.color,
      borderWidth: s.width,
      ...(s.dash ? { borderDashArray: s.dash } : {}),
    });
    page.drawText(latin1(size), { x: cx + 27 * k, y: cy - 3, size: 10, font, color: INK });
  });
}

/** Alto da primeira folha da plotter: quadrado de conferência, título e legenda. */
function plotHeader(page: PDFPage, font: PDFFont, bold: PDFFont, layout: TileLayout, sheet: SheetInfo) {
  const k = MM_TO_PT;
  const left = (layout.margin + PLOT_PAD) * k;
  const top = (layout.pageH - layout.margin - PLOT_PAD) * k;
  checkSquare(page, bold, left, top - 100 * k);
  const x = left + 112 * k;
  let y = top - 8 * k;
  const line = (text: string, size: number, f = font, color = INK) => {
    page.drawText(latin1(text), { x, y, size, font: f, color });
    y -= size * 1.5;
  };
  line(sheet.title, 24, bold);
  line(`${sheet.what} · ${PDF_PAPERS[sheet.paper].label} · escala real (1:1)`, 12, font, SOFT);
  line(`${PRINT_REAL_SIZE} O quadrado ao lado tem que medir 10 cm.`, 11);
  line(sheet.nestSizes.length ? LEGEND_NEST : LEGEND_ONE, 11);
  if (sheet.nestSizes.length) nestLegend(page, font, x, y - 4 * k, sheet.nestSizes);
}

/** Duas pernas de seta na ponta `to` do fio. */
function arrowHead(from: Point, to: Point): string {
  const ang = Math.atan2(to.y - from.y, to.x - from.x);
  const len = 8;
  const a1 = ang + Math.PI - 0.45;
  const a2 = ang + Math.PI + 0.45;
  return `M${to.x + Math.cos(a1) * len} ${to.y + Math.sin(a1) * len}L${to.x} ${to.y}L${to.x + Math.cos(a2) * len} ${to.y + Math.sin(a2) * len}`;
}

/** Borda da área, marcas de canto, cabeçalho e com quais folhas esta emenda. */
function tileFrame(
  page: PDFPage,
  font: PDFFont,
  layout: TileLayout,
  usedLabels: Set<string>,
  tile: Tile,
  index: number,
  sheet: SheetInfo,
) {
  const k = MM_TO_PT;
  const x0 = layout.margin * k;
  const y0 = layout.margin * k;
  const w = layout.areaW * k;
  const h = layout.areaH * k;
  page.drawRectangle({ x: x0, y: y0, width: w, height: h, borderColor: GUIDE, borderWidth: 0.5 });
  const mark = 6 * k;
  for (const [cx, cy] of [
    [x0, y0],
    [x0 + w, y0],
    [x0, y0 + h],
    [x0 + w, y0 + h],
  ] as const) {
    page.drawLine({ start: { x: cx - mark / 2, y: cy }, end: { x: cx + mark / 2, y: cy }, thickness: 0.6, color: INK });
    page.drawLine({ start: { x: cx, y: cy - mark / 2 }, end: { x: cx, y: cy + mark / 2 }, thickness: 0.6, color: INK });
  }

  const header = latin1(
    `${sheet.title} · ${sheet.what} · folha ${tile.label} (${index + 1} de ${usedLabels.size})`,
  );
  page.drawText(header, { x: x0, y: y0 + h + 3 * k, size: 9, font, color: SOFT });

  const neighbor = (r: number, c: number) => {
    const label = layout.tiles.find((t) => t.row === r && t.col === c)?.label;
    return label && usedLabels.has(label) ? label : undefined;
  };
  const size = 8;
  const right = neighbor(tile.row, tile.col + 1);
  const below = neighbor(tile.row + 1, tile.col);
  const left = neighbor(tile.row, tile.col - 1);
  const above = neighbor(tile.row - 1, tile.col);
  if (right) page.drawText(`emenda com ${right}`, { x: x0 + w + 2, y: y0 + h / 2, size, font, color: SOFT, rotate: degrees(-90) });
  if (left) page.drawText(`emenda com ${left}`, { x: x0 - 4, y: y0 + h / 2, size, font, color: SOFT, rotate: degrees(90) });
  if (below) page.drawText(`emenda com ${below}`, { x: x0 + w / 2 - 25, y: y0 - 4 * k, size, font, color: SOFT });
  if (above) page.drawText(`emenda com ${above}`, { x: x0 + w - 60, y: y0 + h + 3 * k, size, font, color: SOFT });
}

function conferencePage(
  pdf: PDFDocument,
  font: PDFFont,
  bold: PDFFont,
  layout: TileLayout,
  usedLabels: Set<string>,
  sheet: SheetInfo,
) {
  const k = MM_TO_PT;
  const page = pdf.addPage([A4.w * k, A4.h * k]);
  const left = 20 * k;
  let y = (A4.h - 25) * k;
  const line = (text: string, size = 11, f = font, color = INK) => {
    page.drawText(latin1(text), { x: left, y, size, font: f, color });
    y -= size * 1.6;
  };
  line(sheet.title, 20, bold);
  line(`${sheet.what[0]!.toUpperCase()}${sheet.what.slice(1)} · escala real (1:1) · ${usedLabels.size} folhas A4 (${layout.orientation})`, 11, font, SOFT);
  y -= 10;
  line("Antes de cortar o tecido:", 12, bold);
  line(`1. ${PRINT_REAL_SIZE}`);
  line("2. Meça o quadrado abaixo com a régua: ele tem que ter 10 cm de cada lado.");
  line("3. Recorte uma das folhas na linha cinza e emende as vizinhas pelas marcas de canto.");
  line(sheet.nestSizes.length ? LEGEND_NEST : LEGEND_ONE, 10, font, SOFT);

  // Quadrado de 10 cm
  const sq = 100 * k;
  const sqY = y - 20 - sq;
  checkSquare(page, bold, left, sqY);
  if (sheet.nestSizes.length) nestLegend(page, font, left, sqY - 14 * k, sheet.nestSizes);

  // Mapa das folhas
  const mapX = left + sq + 30 * k;
  const cell = Math.min(((A4.w - 20) * k - mapX) / layout.cols, (sq * 1.2) / layout.rows, 20 * k);
  page.drawText("Mapa das folhas", { x: mapX, y: sqY + sq + 6, size: 10, font: bold, color: INK });
  for (const t of layout.tiles) {
    const cx = mapX + t.col * cell;
    const cy = sqY + sq - (t.row + 1) * cell;
    if (usedLabels.has(t.label)) {
      page.drawRectangle({ x: cx, y: cy, width: cell, height: cell, borderColor: SOFT, borderWidth: 0.6 });
      page.drawText(t.label, { x: cx + 3, y: cy + 3, size: Math.min(9, cell / 2.5), font, color: INK });
    } else {
      // folha vazia: não é impressa
      page.drawRectangle({ x: cx, y: cy, width: cell, height: cell, borderColor: GUIDE, borderWidth: 0.4, borderDashArray: [2, 2] });
    }
  }
}
