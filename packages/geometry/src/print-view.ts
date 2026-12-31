import { resizeArea, rotateArea, finishArea, AREA_SIDE_MAX, AREA_SIDE_MIN, pieceCenterX } from "./area-edit";
import { addFinish, updateFinish, type NewFinish } from "./finishes";
import { addImageFinish, type NewImage, type NewImageFinish } from "./images";
import { flattenOutline, pieceAtSize, type Finish, type FinishArea, type PairMode, type PatternDocument, type Piece, type PrintOptions } from "./pattern";
import type { Point } from "./polygon";
import { finishOnPair, pairCopy, pairSide, unfoldPiece } from "./unfold";

/**
 * Modo Estampa (Fase 17.4): as peças como saem do corte, abertas pela dobra e nas duas cópias do par, para pôr a
 * arte onde ela vai aparecer. O molde continua guardando ponto + deslocamento na parte desenhada; aqui ficam a ida
 * e a volta entre o lugar na peça aberta (`PrintSpot`) e esse par, sempre pela mesma conta da Prova
 * (`garmentAtSize`). Funções puras.
 */

/** Uma peça cortada: a parte aberta, a parte de par desenhada ou a cópia dela. `key` é o id da peça na Prova. */
export type PrintView = {
  key: string;
  pieceId: string;
  /** A segunda peça de um cortar par: a posição sai espelhada da parte desenhada. */
  copy: boolean;
  /** Nome para a tela: no par com lado, diz de qual lado do corpo é. */
  name: string;
  /** A parte do molde no tamanho: é nas coordenadas dela que a estampa fica guardada. */
  source: Piece;
  /** O contorno da peça, sem dobra. */
  piece: Piece;
  /** O espelho entre a parte do molde e a cópia do par; ele desfaz a si mesmo. Ausente fora da cópia. */
  reflect?: (p: Point) => Point;
  /** O meio da peça na largura: na parte cortada na dobra, a própria dobra. */
  centerX: number;
  box: PrintBox;
};
export type PrintBox = { minX: number; minY: number; maxX: number; maxY: number };

/** Onde a arte está na peça que se vê: centro nas coordenadas da peça e giro como aparece nela. */
export type PrintSpot = { center: Point; width: number; height: number; rotation: number };

export type Print = Extract<Finish, { kind: "estampa" }>;

/** As estampas da parte, na ordem das camadas (a última fica por cima). */
export const printsOf = (piece: Piece | undefined): Print[] => (piece?.finishes ?? []).flatMap((f) => (f.kind === "estampa" ? [f] : []));

/** Vai e volta entre a peça que se vê e a parte do molde. */
export const toSource = (view: PrintView, p: Point): Point => view.reflect?.(p) ?? p;
const toSourceVector = (view: PrintView, d: Point): Point => (view.copy ? { x: -d.x, y: d.y } : d);

export function printBox(piece: Piece): PrintBox {
  const { polygon } = flattenOutline(piece, 0.5);
  const xs = polygon.map((p) => p.x);
  const ys = polygon.map((p) => p.y);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

/** As peças do modo Estampa num tamanho. A peça interna só aparece se já tem estampa: ninguém a vê vestida. */
export function printViews(doc: PatternDocument, size: string): PrintView[] {
  return doc.pieces.flatMap((p) => {
    if (p.outline.length < 3 || (p.internal && printsOf(p).length === 0)) return [];
    const source = pieceAtSize(p, size);
    const opened = unfoldPiece(source).piece;
    const paired = p.cutPair === true && p.fold === undefined;
    const side = paired ? pairSide(p) : null;
    const view = (piece: Piece, copy: boolean, name: string): PrintView => ({ key: piece.id, pieceId: p.id, copy, name, source, piece, centerX: pieceCenterX(piece), box: printBox(piece) });
    const drawn = view(opened, false, side ? `${p.name} (${side})` : p.name);
    if (!paired) return [drawn];
    const { piece, reflect } = pairCopy(source);
    const copy = view(piece, true, side ? `${p.name} (${side === "esquerda" ? "direita" : "esquerda"})` : piece.name);
    return [drawn, { ...copy, reflect }];
  });
}

/** As estampas que saem nesta peça, de baixo para cima (sem as escondidas nem as que são só da outra do par). */
export function viewPrints(view: PrintView): Print[] {
  return printsOf(view.source).filter((f) => !f.hidden && printOnView(view, f.id));
}

/** A estampa é desta peça? (a escondida também conta) */
export function printOnView(view: PrintView, finishId: string): boolean {
  if (!printsOf(view.source).some((f) => f.id === finishId)) return false;
  if (view.source.cutPair !== true || view.source.fold !== undefined) return true;
  const on = finishOnPair(view.source, finishId);
  return view.copy ? on.copy : on.drawn;
}

/** O lugar da estampa na peça que se vê. `flipped`: o desenho sai espelhado (par com "espelhar"). */
export function printSpot(view: PrintView, finishId: string): (PrintSpot & { flipped: boolean }) | null {
  const area = finishArea(view.source, finishId);
  if (!area) return null;
  const a = view.source.points[area.anchor]!;
  return {
    center: toSource(view, { x: a.x + area.offset.x, y: a.y + area.offset.y }),
    width: area.width,
    height: area.height,
    rotation: view.copy ? -area.rotation : area.rotation,
    flipped: view.copy && !finishOnPair(view.source, finishId).legible,
  };
}

/** Os cantos da moldura como se vê: alto à esquerda, alto à direita, baixo à direita, baixo à esquerda (antes do giro). */
export function spotCorners({ center, width, height, rotation }: PrintSpot): [Point, Point, Point, Point] {
  const r = (rotation * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const c = (x: number, y: number): Point => ({ x: center.x + x * cos - y * sin, y: center.y + x * sin + y * cos });
  return [c(-width / 2, -height / 2), c(width / 2, -height / 2), c(width / 2, height / 2), c(-width / 2, height / 2)];
}

/** Meia largura e meia altura da arte com o giro. */
function extents(spot: PrintSpot): { x: number; y: number } {
  const r = (spot.rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(r));
  const sin = Math.abs(Math.sin(r));
  return { x: (spot.width * cos + spot.height * sin) / 2, y: (spot.width * sin + spot.height * cos) / 2 };
}

/**
 * O ponto a que a arte se prende. Na peça na dobra, a ponta da dobra mais perto: a distância até o centro é a mesma
 * em todos os tamanhos, nas duas metades, e o peito segue o decote e a barra segue a barra. Nas outras, o ponto mais
 * perto, com o prumo valendo mais que a altura: os pontos da borda andam para o lado na gradação.
 */
export function printAnchor(source: Piece, center: Point): string {
  const fold = source.fold === undefined ? undefined : source.outline[source.fold];
  const ids = fold ? [source.fold === 0 ? source.start : source.outline[source.fold! - 1]!.to, fold.to] : [source.start, ...source.outline.map((s) => s.to)];
  const away = (id: string) => {
    const p = source.points[id]!;
    return Math.hypot((p.x - center.x) * (fold ? 1 : 3), p.y - center.y);
  };
  return ids.reduce((best, id) => (away(id) < away(best) - 1e-6 ? id : best));
}

const cents = (v: number) => Math.round(v * 100) / 100 + 0;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
/** Entre −180 (fora) e 180. */
const turn = (deg: number) => deg - 360 * Math.ceil((deg - 180) / 360) + 0;

/** O lugar na peça que se vê, como a parte do molde o guarda: ponto, deslocamento, medida e giro. */
export function spotToArea(view: PrintView, spot: PrintSpot): Omit<FinishArea, "id"> {
  const center = toSource(view, spot.center);
  const anchor = printAnchor(view.source, center);
  const a = view.source.points[anchor]!;
  return {
    anchor,
    offset: { x: cents(center.x - a.x), y: cents(center.y - a.y) },
    width: spot.width,
    height: spot.height,
    rotation: turn(view.copy ? -spot.rotation : spot.rotation),
  };
}

/** Põe a estampa neste lugar da peça. O próprio molde se nada muda (ou se o lugar não vale). */
export function setPrintSpot(doc: PatternDocument, view: PrintView, finishId: string, spot: PrintSpot): PatternDocument {
  const now = finishArea(view.source, finishId);
  if (!now) return doc;
  const next = spotToArea(view, spot);
  const same = now.anchor === next.anchor && now.offset.x === next.offset.x && now.offset.y === next.offset.y && now.width === next.width && now.height === next.height && now.rotation === next.rotation;
  return same ? doc : updateFinish(doc, view.pieceId, finishId, next);
}

/** Um pedaço da arte fica sempre sobre a peça: fora dela, não haveria o que pegar de volta. */
const KEEP_MM = 10;
function keepOnPiece(view: PrintView, spot: PrintSpot): PrintSpot {
  const e = extents(spot);
  const { minX, minY, maxX, maxY } = view.box;
  return { ...spot, center: { x: clamp(spot.center.x, minX - e.x + KEEP_MM, maxX + e.x - KEEP_MM), y: clamp(spot.center.y, minY - e.y + KEEP_MM, maxY + e.y - KEEP_MM) } };
}

// ---------------------------------------------------------------------------
// Gestos: `view` e `doc` são os do começo do gesto, e `delta` vem na peça que se vê.
// ---------------------------------------------------------------------------

/** Anda em mm inteiros a partir do meio da peça e encaixa nele a menos de `snap` mm. */
export function movePrint(doc: PatternDocument, view: PrintView, finishId: string, delta: Point, snap = 0): PatternDocument {
  const spot = printSpot(view, finishId);
  if (!spot) return doc;
  const kept = keepOnPiece(view, { ...spot, center: { x: spot.center.x + delta.x, y: spot.center.y + delta.y } });
  const fromMiddle = kept.center.x - view.centerX;
  const x = Math.abs(fromMiddle) <= snap ? view.centerX : delta.x === 0 ? spot.center.x : view.centerX + Math.round(fromMiddle);
  const at = view.source.points[printAnchor(view.source, toSource(view, kept.center))]!;
  const y = delta.y === 0 ? spot.center.y : at.y + Math.round(kept.center.y - at.y);
  return setPrintSpot(doc, view, finishId, { ...spot, center: { x, y } });
}

/** Depois de um gesto feito na parte do molde, prende a arte ao ponto certo sem tirá-la do lugar. */
function settle(doc: PatternDocument, view: PrintView, finishId: string): PatternDocument {
  const piece = doc.pieces.find((p) => p.id === view.pieceId);
  const area = finishArea(piece, finishId);
  if (!area) return doc;
  const a = view.source.points[area.anchor]!;
  const center = { x: a.x + area.offset.x, y: a.y + area.offset.y };
  const anchor = printAnchor(view.source, center);
  if (anchor === area.anchor) return doc;
  const to = view.source.points[anchor]!;
  return updateFinish(doc, view.pieceId, finishId, { anchor, offset: { x: cents(center.x - to.x), y: cents(center.y - to.y) } });
}

const MIRRORED_CORNER = [1, 0, 3, 2] as const;

/** Puxa um canto da moldura (na ordem de `spotCorners`): a proporção fica e o canto oposto não sai do lugar. */
export function resizePrint(doc: PatternDocument, view: PrintView, finishId: string, corner: 0 | 1 | 2 | 3, delta: Point): PatternDocument {
  return settle(resizeArea(doc, view.pieceId, finishId, view.copy ? MIRRORED_CORNER[corner] : corner, toSourceVector(view, delta)), view, finishId);
}

/** Gira em volta do centro o quanto o ponteiro andou de `from` até `to`. */
export function rotatePrint(doc: PatternDocument, view: PrintView, finishId: string, from: Point, to: Point): PatternDocument {
  return settle(rotateArea(doc, view.pieceId, finishId, toSource(view, from), toSource(view, to)), view, finishId);
}

/** Um quarto de volta no sentido do relógio, como se vê na peça. */
export function turnPrint(doc: PatternDocument, view: PrintView, finishId: string): PatternDocument {
  const spot = printSpot(view, finishId);
  return spot ? setPrintSpot(doc, view, finishId, { ...spot, rotation: turn(spot.rotation + 90) }) : doc;
}

/** Largura ou altura nova, com a proporção de agora e o centro parado. */
export function scalePrint(doc: PatternDocument, view: PrintView, finishId: string, side: "width" | "height", mm: number): PatternDocument {
  const spot = printSpot(view, finishId);
  if (!spot || !(mm > 0)) return doc;
  const k = clamp(mm / spot[side], AREA_SIDE_MIN / Math.min(spot.width, spot.height), AREA_SIDE_MAX / Math.max(spot.width, spot.height));
  return setPrintSpot(doc, view, finishId, { ...spot, width: cents(spot.width * k), height: cents(spot.height * k) });
}

export type PrintAlign = "esquerda" | "meio" | "direita" | "alto" | "baixo";

/** Encosta a arte num lado da peça, ou a centra na largura. */
export function alignPrint(doc: PatternDocument, view: PrintView, finishId: string, to: PrintAlign): PatternDocument {
  const spot = printSpot(view, finishId);
  if (!spot) return doc;
  const e = extents(spot);
  const { minX, minY, maxX, maxY } = view.box;
  const x = to === "esquerda" ? minX + e.x : to === "direita" ? maxX - e.x : to === "meio" ? view.centerX : spot.center.x;
  const y = to === "alto" ? minY + e.y : to === "baixo" ? maxY - e.y : spot.center.y;
  return setPrintSpot(doc, view, finishId, { ...spot, center: { x, y } });
}

// ---------------------------------------------------------------------------
// Camadas
// ---------------------------------------------------------------------------

/** Arte nova neste lugar da peça. Recusa (o mesmo molde e id null) se a imagem ou o lugar não valer. */
export function addPrint(doc: PatternDocument, view: PrintView, spot: PrintSpot, image: NewImage, options: Pick<PrintOptions, "name" | "pairMode"> = {}): { doc: PatternDocument; finishId: string | null } {
  return addImageFinish(doc, view.pieceId, { kind: "estampa", ...spotToArea(view, spot), ...given(options) } satisfies NewImageFinish, image);
}

const given = (o: { name?: string; pairMode?: PairMode }) => ({ ...(o.name ? { name: o.name } : {}), ...(o.pairMode ? { pairMode: o.pairMode } : {}) });

/** Uma cópia da estampa neste lugar, nesta peça (pode ser outra), com a mesma imagem. */
export function copyPrintTo(doc: PatternDocument, print: Print, view: PrintView, spot: PrintSpot): { doc: PatternDocument; finishId: string | null } {
  const { id: _id, hidden: _hidden, pairMode, ...rest } = print;
  const paired = view.source.cutPair === true && view.source.fold === undefined;
  return addFinish(doc, view.pieceId, { ...rest, ...spotToArea(view, spot), ...(paired && pairMode ? { pairMode } : {}) } as NewFinish);
}

/** A cópia ao lado: 1 cm para a direita e para baixo, por cima de todas. */
export function duplicatePrint(doc: PatternDocument, view: PrintView, finishId: string): { doc: PatternDocument; finishId: string | null } {
  const print = printsOf(view.source).find((f) => f.id === finishId);
  const spot = printSpot(view, finishId);
  if (!print || !spot) return { doc, finishId: null };
  return copyPrintTo(doc, print, view, keepOnPiece(view, { ...spot, center: { x: spot.center.x + 10, y: spot.center.y + 10 } }));
}

/** Troca a estampa de lugar com a vizinha de cima ou de baixo. Os outros acabamentos ficam onde estavam na lista. */
export function movePrintLayer(doc: PatternDocument, pieceId: string, finishId: string, to: "cima" | "baixo"): PatternDocument {
  const piece = doc.pieces.find((p) => p.id === pieceId);
  const order = printsOf(piece).map((f) => f.id);
  const i = order.indexOf(finishId);
  const other = order[to === "cima" ? i + 1 : i - 1];
  if (!piece || i < 0 || other === undefined) return doc;
  const list = [...piece.finishes!];
  const a = list.findIndex((f) => f.id === finishId);
  const b = list.findIndex((f) => f.id === other);
  [list[a], list[b]] = [list[b]!, list[a]!];
  return { ...doc, pieces: doc.pieces.map((p) => (p === piece ? { ...p, finishes: list } : p)) };
}

/** Esconde ou mostra a estampa. Escondida, ela fica no molde e não é desenhada em lugar nenhum. */
export function setPrintHidden(doc: PatternDocument, pieceId: string, finishId: string, hidden: boolean): PatternDocument {
  return updateFinish(doc, pieceId, finishId, { hidden: hidden || undefined } as Partial<NewFinish>);
}

/** Nome da camada; vazio tira o nome. */
export function renamePrint(doc: PatternDocument, pieceId: string, finishId: string, name: string): PatternDocument {
  return updateFinish(doc, pieceId, finishId, { name: name.trim() || undefined } as Partial<NewFinish>);
}
