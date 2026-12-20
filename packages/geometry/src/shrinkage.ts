import { scalePieceByGrain } from "./edit";
import { segmentPolyline, slicePolyline } from "./finishes";
import { SHRINKAGE_MAX_PCT, type PatternDocument, type Piece, type ShrinkageRecord } from "./pattern";

/**
 * Encolhimento com memória (Fase 12.9). Vale sempre para o molde inteiro: o
 * registro (`doc.shrinkage`) é do documento, então ampliar uma parte só
 * deixaria o registro mentindo e o desfazer encolheria partes nunca ampliadas.
 */

export type ShrinkageInput = { warpPct: number; weftPct: number; fabricId?: string };
export type ShrinkageResult = { doc: PatternDocument; error?: string };

/** Fator de ampliação para um encolhimento de `pct`%: a peça lavada volta à medida. */
export function shrinkageFactor(pct: number): number {
  return 1 / (1 - pct / 100);
}

/** Confere um % de encolhimento (0 a SHRINKAGE_MAX_PCT). */
export function validShrinkagePct(pct: number): boolean {
  return Number.isFinite(pct) && pct >= 0 && pct <= SHRINKAGE_MAX_PCT;
}

/**
 * Amplia o molde inteiro pelo encolhimento (urdume no fio de cada parte, trama
 * na perpendicular) e grava o registro. Recusa um molde já compensado
 * (decisão 4 da Fase 12: desfaça antes e aplique de novo). `appliedAt` vem de
 * fora para a função continuar pura.
 */
export function applyShrinkage(doc: PatternDocument, input: ShrinkageInput, appliedAt: string): ShrinkageResult {
  if (doc.shrinkage) {
    return { doc, error: "O encolhimento já foi aplicado neste molde. Desfaça o encolhimento antes de aplicar outro." };
  }
  const { warpPct, weftPct, fabricId } = input;
  if (!validShrinkagePct(warpPct) || !validShrinkagePct(weftPct)) {
    return { doc, error: `Informe o encolhimento entre 0 e ${SHRINKAGE_MAX_PCT}%.` };
  }
  if (warpPct === 0 && weftPct === 0) return { doc, error: "Informe o encolhimento em pelo menos um dos sentidos." };
  if (Number.isNaN(Date.parse(appliedAt))) return { doc, error: "Data inválida." };
  const kWarp = shrinkageFactor(warpPct);
  const kWeft = shrinkageFactor(weftPct);
  const record: ShrinkageRecord = { warpPct, weftPct, appliedAt };
  if (fabricId) record.fabricId = fabricId;
  return {
    doc: { ...doc, pieces: doc.pieces.map((p) => scalePieceByGrain(p, kWarp, kWeft)), shrinkage: record },
  };
}

/**
 * Desfaz o encolhimento gravado: a conta inversa (mesmos fios, mesmo centro
 * de cada parte) e tira o registro. A volta é exata a menos do arredondamento
 * ao décimo de mm. Edições feitas depois de aplicar encolhem junto, como o
 * tecido faria.
 */
export function undoShrinkage(doc: PatternDocument): ShrinkageResult {
  const s = doc.shrinkage;
  if (!s) return { doc, error: "Este molde não tem encolhimento aplicado." };
  const kWarp = 1 / shrinkageFactor(s.warpPct);
  const kWeft = 1 / shrinkageFactor(s.weftPct);
  const next: PatternDocument = { ...doc, pieces: doc.pieces.map((p) => scalePieceByGrain(p, kWarp, kWeft)) };
  delete next.shrinkage;
  return { doc: next };
}

/** Meia janela (fração do comprimento) em que a direção da borda é lida em volta de um lugar dela. */
const DIRECTION_WINDOW = 0.01;

/**
 * Quanto mover a borda no molde ampliado para ela andar `mm` **na peça lavada**
 * (Fase 13.7): na Prova da peça lavada, o valor digitado é o dela, e o molde
 * salvo é o ampliado.
 *
 * Com N a perpendicular da borda no molde e S a ampliação (urdume no fio,
 * trama atravessada), uma borda que anda D no molde anda D ÷ |S·N| na peça
 * lavada; então D = `mm` × |S·N|. A borda no fio (lateral) usa a trama, a
 * atravessada (barra) usa o urdume, e a inclinada fica entre as duas. A direção
 * é a da corda, como em `moveSegment`; com `at` (fração do comprimento), a da
 * borda naquele lugar, como em `moveEdgesAt`.
 */
export function patternOffset(piece: Piece, segment: number, mm: number, shrinkage: Pick<ShrinkageRecord, "warpPct" | "weftPct">, at?: number): number {
  const whole = segmentPolyline(piece, segment);
  if (whole.length < 2) return mm;
  const line = at === undefined ? whole : slicePolyline(whole, Math.max(0, at - DIRECTION_WINDOW), Math.min(1, at + DIRECTION_WINDOW));
  const a = line[0]!;
  const b = line.at(-1)!;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 1e-6) return mm;
  const normal = { x: (b.y - a.y) / len, y: -(b.x - a.x) / len };
  // Fio da parte; sem fio desenhado, o eixo Y (como em `scalePieceByGrain`).
  const g = piece.grainline;
  const gx = g ? g.to.x - g.from.x : 0;
  const gy = g ? g.to.y - g.from.y : 1;
  const gl = Math.hypot(gx, gy);
  const grain = gl > 1e-6 ? { x: gx / gl, y: gy / gl } : { x: 0, y: 1 };
  const along = normal.x * grain.x + normal.y * grain.y;
  const across = normal.x * -grain.y + normal.y * grain.x;
  return mm * Math.hypot(along * shrinkageFactor(shrinkage.warpPct), across * shrinkageFactor(shrinkage.weftPct));
}
