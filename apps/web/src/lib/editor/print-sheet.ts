import type { PrintBox } from "@alinhavo/geometry";

/** Entre uma peça e outra, em mm. Em cima de cada uma cabem o nome e a medida. */
const GAP_X = 50;
const GAP_Y = 110;

/** Onde cada peça fica no quadro do modo Estampa: some à coordenada da peça. */
export type PrintSheet = { places: Record<string, { x: number; y: number }>; box: PrintBox };

/**
 * Arruma as peças abertas em fileiras, na ordem do molde, do jeito que as deixa maiores num quadro desta proporção
 * (largura ÷ altura). Sai só dos contornos: arrastar a arte nunca muda uma peça de lugar.
 */
export function printSheet(views: readonly { key: string; box: PrintBox }[], aspect: number): PrintSheet {
  const items = views.map((v) => ({ key: v.key, box: v.box, w: v.box.maxX - v.box.minX, h: v.box.maxY - v.box.minY }));
  let best: PrintSheet | null = null;
  let bestScale = 0;
  // Cada largura de fileira que muda a arrumação: a de um trecho seguido de peças.
  const widths = new Set(items.flatMap((_, i) => items.slice(i).map((__, k) => rowWidth(items.slice(i, i + k + 1)))));
  for (const max of [...widths].sort((a, b) => a - b)) {
    if (items.some((i) => i.w > max)) continue;
    const rows: (typeof items)[] = [];
    for (const item of items) {
      const row = rows.at(-1);
      if (row && rowWidth([...row, item]) <= max) row.push(item);
      else rows.push([item]);
    }
    const width = Math.max(...rows.map(rowWidth));
    const heights = rows.map((r) => Math.max(...r.map((i) => i.h)));
    const height = heights.reduce((s, h) => s + h, 0) + GAP_Y * rows.length;
    const scale = Math.min(aspect / width, 1 / height);
    if (scale <= bestScale * (1 + 1e-9)) continue;
    bestScale = scale;
    const places: PrintSheet["places"] = {};
    let y = 0;
    rows.forEach((row, r) => {
      let x = (width - rowWidth(row)) / 2;
      for (const i of row) {
        places[i.key] = { x: x - i.box.minX, y: y - i.box.minY };
        x += i.w + GAP_X;
      }
      y += heights[r]! + GAP_Y;
    });
    // O alto leva o nome da primeira fileira.
    best = { places, box: { minX: 0, minY: -GAP_Y * 0.6, maxX: width, maxY: height - GAP_Y } };
  }
  return best ?? { places: {}, box: { minX: 0, minY: 0, maxX: 1, maxY: 1 } };
}

const rowWidth = (row: readonly { w: number }[]) => row.reduce((s, i) => s + i.w, 0) + GAP_X * (row.length - 1);
