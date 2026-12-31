import { AREA_SIDE_MAX, AREA_SIDE_MIN } from "./area-edit";
import { edgeNames, type EdgeName } from "./edge-names";
import type { BodyArm, PairMode, PatternDocument, Piece } from "./pattern";
import { removeFinish, updateFinish, type NewFinish } from "./finishes";
import { copyPrintTo, printSpot, printsOf, printViews, setPrintSpot, toSource, type PrintSpot, type PrintView } from "./print-view";
import { pairSide } from "./unfold";

/**
 * Lugares prontos do modo Estampa ("Posicionar em"). As medidas são as comuns de camiseta adulta, não uma norma:
 * faltam ser revistas com uma modelista. O lugar só existe se o molde tem a peça, achada pela posição na Prova e
 * pelos nomes das bordas.
 */
export type PrintPlaceId = "peito" | "logo-peito" | "barra-frente" | "costas" | "nuca" | "manga-direita" | "manga-esquerda";

export const PRINT_PLACE_NAME: Record<PrintPlaceId, string> = {
  peito: "Peito",
  "logo-peito": "Logo no peito esquerdo",
  "barra-frente": "Barra da frente",
  costas: "Costas",
  nuca: "Nuca",
  "manga-direita": "Manga direita",
  "manga-esquerda": "Manga esquerda",
};

/** Medidas iniciais, em mm. `width` e `height` são o máximo: a arte cabe nos dois, com a proporção dela. */
export const PRINT_PLACE_MM = {
  /** `below`: do decote, no centro, até o alto da arte. */
  peito: { width: 280, height: 360, below: 70 },
  costas: { width: 300, height: 400, below: 100 },
  nuca: { width: 70, height: 70, below: 30 },
  /** Do ponto mais alto do ombro até o centro do logo, e do centro da frente até ele. */
  logo: { width: 90, height: 90, below: 190, aside: 100 },
  /** Da barra pronta até a faixa. A faixa passa das laterais de propósito: quem corta é a peça. */
  barra: { height: 120, above: 30, beyond: 20 },
  /** Do alto da cabeça da manga até o centro da arte. */
  manga: { width: 90, height: 90, below: 140 },
} as const;

export type PrintPlace = { id: PrintPlaceId; view: PrintView; spot: PrintSpot; pairMode?: PairMode };

/** A arte (largura ÷ altura) dentro do máximo, na proporção dela e nos limites do molde. */
export function fitArt(aspect: number, width: number, height: number): { width: number; height: number } {
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const w = Math.min(width, height * ratio, AREA_SIDE_MAX, AREA_SIDE_MAX * ratio);
  const side = (v: number) => Math.min(AREA_SIDE_MAX, Math.max(AREA_SIDE_MIN, Math.round(v)));
  return { width: side(w), height: side(w / ratio) };
}

const isUpper = (p: Piece) => p.placement?.anchor === "ombro" || p.placement?.anchor === "busto";
const isShell = (p: Piece) => !p.internal && p.fabricRole !== "forro" && p.fabricRole !== "entretela";
const area = (v: PrintView) => (v.box.maxX - v.box.minX) * (v.box.maxY - v.box.minY);
const biggest = (views: PrintView[]) => views.reduce<PrintView | null>((best, v) => (best && area(best) >= area(v) ? best : v), null);
/** "barra" ou "barra, trecho 1 de 2", e não "barra da manga". */
const isHem = (name: EdgeName) => name === "barra" || !!name?.startsWith("barra,");

/** A peça vai de um lado ao outro do corpo: cortada na dobra em pé, ou inteira, sem costura ou abertura no centro. */
function isWhole(view: PrintView, names: readonly EdgeName[]): boolean {
  const { source } = view;
  if (source.cutPair) return false;
  if (source.fold === undefined) return !names.some((n) => n?.startsWith("centro"));
  return Math.abs(ends(source, source.fold)[0]!.x - ends(source, source.fold)[1]!.x) < 1;
}

const ends = (p: Piece, i: number) => [p.points[i === 0 ? p.start : p.outline[i - 1]!.to]!, p.points[p.outline[i]!.to]!];

/** O alto da peça no centro (o decote): a ponta de cima da dobra ou o ponto mais baixo do decote. */
function centerTop(view: PrintView, names: readonly EdgeName[]): number {
  const { source } = view;
  if (source.fold !== undefined) return Math.min(...ends(source, source.fold).map((p) => p.y));
  const neck = names.flatMap((n, i) => (n?.startsWith("decote") ? ends(source, i).map((p) => p.y) : []));
  return neck.length > 0 ? Math.max(...neck) : view.box.minY;
}

/** A barra da peça: a altura dela no centro e a largura, aberta. Null se a peça não tem barra. */
function hemOf(view: PrintView, names: readonly EdgeName[]): { y: number; width: number; x: number } | null {
  const { source } = view;
  const pts = names.flatMap((n, i) => (isHem(n) ? ends(source, i).map((p) => toSource(view, p)) : []));
  if (pts.length === 0) return null;
  const xs = pts.map((p) => p.x);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  if (source.fold === undefined) return { y: pts.reduce((s, p) => s + p.y, 0) / pts.length, width: x1 - x0, x: (x0 + x1) / 2 };
  const onFold = pts.reduce((best, p) => (Math.abs(p.x - view.centerX) < Math.abs(best.x - view.centerX) ? p : best));
  return { y: onFold.y, width: 2 * Math.max(Math.abs(x0 - view.centerX), Math.abs(x1 - view.centerX)), x: view.centerX };
}

/** Os lugares que este molde tem, no tamanho base, para uma arte desta proporção (largura ÷ altura). */
export function printPlaces(doc: PatternDocument, aspect: number): PrintPlace[] {
  const names = edgeNames(doc);
  const views = printViews(doc, doc.baseSize).filter((v) => isShell(v.source));
  const body = (side: "frente" | "costas") => views.filter((v) => !v.copy && v.source.placement?.side === side && !v.source.placement.arm);
  const whole = (side: "frente" | "costas") => biggest(body(side).filter((v) => isUpper(v.source) && isWhole(v, names[v.pieceId]!)));
  const out: PrintPlace[] = [];
  /** Arte centrada na peça, com o alto a `below` mm do decote. */
  const centered = (id: PrintPlaceId, view: PrintView | null, m: { width: number; height: number; below: number }) => {
    if (!view) return;
    const top = centerTop(view, names[view.pieceId]!) + m.below;
    const size = fitArt(aspect, Math.min(m.width, (view.box.maxX - view.box.minX) * 0.6), Math.min(m.height, Math.max(AREA_SIDE_MIN, (view.box.maxY - top) * 0.8)));
    out.push({ id, view, spot: { center: { x: view.centerX, y: top + size.height / 2 }, ...size, rotation: 0 } });
  };

  const front = whole("frente");
  centered("peito", front, PRINT_PLACE_MM.peito);

  // Frente aberta (cortar par): o logo vai na peça da esquerda, que é a desenhada, como na Prova.
  const logo = PRINT_PLACE_MM.logo;
  const chest = front ?? biggest(body("frente").filter((v) => isUpper(v.source) && v.source.cutPair === true));
  if (chest) {
    const width = chest.box.maxX - chest.box.minX;
    const size = fitArt(aspect, Math.min(logo.width, width * 0.3), Math.min(logo.height, width * 0.3));
    // Vista de fora, a esquerda de quem veste fica à direita de quem olha a frente.
    const x = front ? chest.centerX + Math.min(logo.aside, width * 0.2) : chest.centerX;
    // Em blusa de alça ou decote fundo, o alto do logo fica abaixo do decote, onde a peça já é larga.
    const y = Math.max(chest.box.minY + Math.min(logo.below, (chest.box.maxY - chest.box.minY) * 0.4), centerTop(chest, names[chest.pieceId]!) + 10 + size.height / 2);
    out.push({ id: "logo-peito", view: chest, spot: { center: { x, y }, ...size, rotation: 0 }, ...(front ? {} : { pairMode: "esquerda" as const }) });
  }

  const hems = body("frente").filter((v) => hemOf(v, names[v.pieceId]!));
  const hemmed = biggest(hems.filter((v) => isUpper(v.source))) ?? biggest(hems);
  if (hemmed) {
    const hem = hemOf(hemmed, names[hemmed.pieceId]!)!;
    // A arte tem a mesma medida em todos os tamanhos: a faixa cobre a barra do maior.
    const widest = Math.max(...doc.sizes.map((s) => hemOf(printViews({ ...doc, pieces: doc.pieces.filter((p) => p.id === hemmed.pieceId) }, s)[0]!, names[hemmed.pieceId]!)!.width));
    const size = fitArt(aspect, widest + 2 * PRINT_PLACE_MM.barra.beyond, PRINT_PLACE_MM.barra.height);
    out.push({ id: "barra-frente", view: hemmed, spot: { center: { x: hem.x, y: hem.y - PRINT_PLACE_MM.barra.above - size.height / 2 }, ...size, rotation: 0 } });
  }

  const back = whole("costas");
  centered("costas", back, PRINT_PLACE_MM.costas);
  centered("nuca", back, PRINT_PLACE_MM.nuca);

  for (const arm of ["direita", "esquerda"] as const) {
    const view = sleeve(views, arm);
    if (!view) continue;
    const m = PRINT_PLACE_MM.manga;
    const height = view.box.maxY - view.box.minY;
    const size = fitArt(aspect, Math.min(m.width, (view.box.maxX - view.box.minX) * 0.4), Math.min(m.height, height * 0.5));
    // O alto da cabeça é o meio do braço, do lado de fora.
    const crown = Object.values(view.piece.points).reduce((best, p) => (p.y < best.y ? p : best));
    out.push({
      id: `manga-${arm}`,
      view,
      spot: { center: { x: crown.x, y: view.box.minY + Math.min(m.below, height * 0.55) }, ...size, rotation: 0 },
      ...(view.source.cutPair ? { pairMode: arm } : {}),
    });
  }
  return out;
}

/** A manga daquele braço: a maior parte que o veste (o punho em parte separada é menor). */
function sleeve(views: PrintView[], arm: BodyArm): PrintView | null {
  return biggest(views.filter((v) => v.piece.placement?.arm === arm));
}

/** De que lado do corpo é a peça de um par; sem lado na posição, a desenhada é a esquerda (`finishOnPair`). */
const sideOf = (v: PrintView) => (v.source.cutPair ? (pairSide(v.piece) ?? (v.copy ? "direita" : "esquerda")) : null);

/**
 * A mesma arte do outro lado do corpo (frente ↔ costas), na mesma altura a partir da barra e no mesmo lado de quem
 * veste: a faixa continua na lateral. Null se não há peça do outro lado com barra.
 */
export function oppositeSpot(doc: PatternDocument, view: PrintView, finishId: string): { view: PrintView; spot: PrintSpot; side: "frente" | "costas" } | null {
  const at = view.source.placement;
  const spot = printSpot(view, finishId);
  if (!spot || !at || at.arm || (at.side !== "frente" && at.side !== "costas")) return null;
  const names = edgeNames(doc);
  const hem = hemOf(view, names[view.pieceId]!);
  const side = at.side === "frente" ? "costas" : "frente";
  const other = biggest(
    printViews(doc, doc.baseSize).filter(
      (v) => v.source.placement?.side === side && !v.source.placement.arm && sideOf(v) === sideOf(view) && isShell(v.source) && isUpper(v.source) === isUpper(view.source) && hemOf(v, names[v.pieceId]!),
    ),
  );
  if (!hem || !other) return null;
  const to = hemOf(other, names[other.pieceId]!)!;
  return { view: other, side, spot: { ...spot, center: { x: to.x - (spot.center.x - hem.x), y: to.y - (hem.y - spot.center.y) }, rotation: -spot.rotation + 0 } };
}

export function copyToOpposite(doc: PatternDocument, view: PrintView, finishId: string): { doc: PatternDocument; finishId: string | null; view: PrintView | null } {
  const to = oppositeSpot(doc, view, finishId);
  const print = printsOf(view.source).find((f) => f.id === finishId);
  if (!to || !print) return { doc, finishId: null, view: null };
  return { ...copyPrintTo(doc, print, to.view, to.spot), view: to.view };
}

/** Leva a estampa para um lugar pronto, na medida dele e na proporção de agora. Em outra parte, ela sai da de antes. */
export function sendPrintTo(doc: PatternDocument, pieceId: string, finishId: string, id: PrintPlaceId): { doc: PatternDocument; finishId: string; view: PrintView | null } {
  const print = printsOf(doc.pieces.find((p) => p.id === pieceId)).find((f) => f.id === finishId);
  const place = print && printPlaces(doc, print.width / print.height).find((p) => p.id === id);
  if (!print || !place) return { doc, finishId, view: null };
  const { view, spot, pairMode } = place;
  if (view.pieceId === pieceId) {
    const moved = setPrintSpot(doc, view, finishId, spot);
    return { doc: print.pairMode === pairMode ? moved : updateFinish(moved, pieceId, finishId, { pairMode } as Partial<NewFinish>), finishId, view };
  }
  const r = copyPrintTo(doc, { ...print, pairMode }, view, spot);
  return r.finishId ? { doc: removeFinish(r.doc, pieceId, finishId), finishId: r.finishId, view } : { doc, finishId, view: null };
}
