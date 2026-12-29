import type { Point } from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { saia } from "./fixture";
import { buildMarkerLayout, layoutOutline, type MarkerLayout, type MarkerSettings } from "./layout";
import {
  freePlacement,
  layoutPlacements,
  layoutRotations,
  markerConflicts,
  movePlacement,
  rotatePlacement,
  rotationFits,
  slidePlacement,
  type SlideDirection,
} from "./manual";
import { nest, type NestPlacement } from "./nest";
import { overlappingPairs } from "./overlap";
import { patternNestPieces, type PatternNestPiece } from "./pattern";

const rect = (w: number, h: number): Point[] => [
  { x: 0, y: 0 },
  { x: w, y: 0 },
  { x: w, y: h },
  { x: 0, y: h },
];

/** Peças retangulares com o fio já no comprimento, nas posições dadas. */
function bench(boxes: { w: number; h: number; x: number; y: number }[], settings: Partial<MarkerSettings> = {}) {
  const s: MarkerSettings = { widthMm: 1000, gapMm: 0, oneWay: false, rotationMode: "two_way", demand: { M: 1 }, ...settings };
  const pieces: PatternNestPiece[] = boxes.map((b, i) => ({
    id: `p${i}@M`,
    patternPieceId: `p${i}`,
    name: `Peça ${i}`,
    size: "M",
    pairCopy: false,
    outline: rect(b.w, b.h),
    grain: { x: 1, y: 0 },
    quantity: 1,
  }));
  const placements: NestPlacement[] = boxes.map((b, i) => ({
    pieceId: `p${i}@M`,
    copy: 0,
    rotation: 0,
    mirrored: false,
    transform: { a: 1, b: 0, c: 0, d: 1, tx: b.x, ty: b.y },
  }));
  return { pieces, settings: s, layout: buildMarkerLayout(pieces, placements, s) };
}

const box = (layout: MarkerLayout, i: number) => {
  const o = layoutOutline(layout, layout.placements[i]!);
  return { x0: Math.min(...o.map((p) => p.x)), y0: Math.min(...o.map((p) => p.y)), x1: Math.max(...o.map((p) => p.x)), y1: Math.max(...o.map((p) => p.y)) };
};

function saiaLayout(settings: Partial<MarkerSettings> = {}) {
  const s: MarkerSettings = { widthMm: 1500, gapMm: 0, oneWay: false, rotationMode: "two_way", demand: { P: 1, M: 2, G: 1 }, ...settings };
  const pieces = patternNestPieces(saia(), s.demand);
  return { pieces, settings: s, layout: buildMarkerLayout(pieces, nest(pieces, s).placements, s) };
}

describe("sobreposição", () => {
  it("encostar vale, entrar não; com folga, perto demais também não", () => {
    const a = rect(100, 100);
    const at = (x: number) => rect(100, 100).map((p) => ({ x: p.x + x, y: p.y }));
    expect(overlappingPairs([a, at(100)])).toEqual([]);
    expect(overlappingPairs([a, at(99.5)])).toEqual([[0, 1]]);
    expect(overlappingPairs([a, at(105)], 5)).toEqual([]);
    expect(overlappingPairs([a, at(104)], 5)).toEqual([[0, 1]]);
    // Uma peça inteira dentro da outra também é sobreposição.
    expect(overlappingPairs([a, rect(10, 10).map((p) => ({ x: p.x + 40, y: p.y + 40 }))])).toEqual([[0, 1]]);
    // Só a peça 2 contra as outras.
    expect(overlappingPairs([a, at(50), at(500), at(450)], 0, 2)).toEqual([[2, 3]]);
  });

  it("o servidor recusa as posições sobrepostas e diz quais peças", () => {
    const { pieces, settings, layout } = bench([{ w: 200, h: 200, x: 0, y: 0 }, { w: 200, h: 200, x: 200, y: 0 }]);
    const bad = movePlacement(layout, 1, -20, 0);
    expect(markerConflicts(bad)).toEqual([[0, 1]]);
    expect(() => buildMarkerLayout(pieces, layoutPlacements(bad), settings)).toThrow(/"Peça 0" \(M\) e "Peça 1" \(M\) se sobrepõem/);
    expect(() => bench([{ w: 200, h: 200, x: 0, y: 0 }, { w: 200, h: 200, x: 202, y: 0 }], { gapMm: 5 })).toThrow(/folga/);
  });

  it("todo risco do motor passa, com e sem folga, nos três modos de giro", () => {
    for (const rotationMode of ["two_way", "one_way", "cross_grain"] as const)
      for (const gapMm of [0, 5]) expect(markerConflicts(saiaLayout({ rotationMode, gapMm }).layout)).toEqual([]);
  });
});

describe("mover e girar", () => {
  it("mover recalcula comprimento e aproveitamento e não sai do tecido", () => {
    const { layout } = bench([{ w: 200, h: 200, x: 0, y: 0 }, { w: 200, h: 200, x: 200, y: 0 }]);
    const far = movePlacement(layout, 1, 100, 50);
    expect(far.lengthMm).toBe(500);
    expect(far.efficiency).toBeCloseTo(80000 / (500 * 1000), 5);
    expect(box(far, 1)).toMatchObject({ x0: 300, y0: 50 });
    expect(box(movePlacement(layout, 1, -900, -900), 1)).toMatchObject({ x0: 0, y0: 0 });
    expect(box(movePlacement(layout, 1, 0, 5000), 1)).toMatchObject({ y1: 1000 });
    // O risco de antes não muda (desfazer guarda o anterior).
    expect(box(layout, 1)).toMatchObject({ x0: 200, y0: 0 });
  });

  it("gira 180° no lugar, e duas vezes volta ao que era", () => {
    const { layout, pieces, settings } = saiaLayout();
    const once = rotatePlacement(layout, 2, 180);
    expect(once.placements[2]!.rotation).toBe((layout.placements[2]!.rotation + 180) % 360);
    expect(box(once, 2).x0).toBeCloseTo(box(layout, 2).x0, 6);
    const twice = rotatePlacement(once, 2, 180);
    twice.placements[2]!.transform.forEach((v, i) => expect(v).toBeCloseTo(layout.placements[2]!.transform[i]!, 6));
    expect(() => buildMarkerLayout(pieces, layoutPlacements(twice), settings)).not.toThrow();
  });

  it("90° só no contrafio e só se couber na largura; tecido com sentido não gira", () => {
    const boxes = [{ w: 1200, h: 100, x: 0, y: 0 }, { w: 300, h: 100, x: 0, y: 100 }];
    const two = bench(boxes).layout;
    expect(rotatePlacement(two, 1, 90)).toBe(two);
    const one = bench(boxes, { rotationMode: "one_way" }).layout;
    expect(layoutRotations(one)).toEqual([0]);
    expect(rotatePlacement(one, 1, 180)).toBe(one);
    const cross = bench(boxes, { rotationMode: "cross_grain" });
    expect(rotationFits(cross.layout, 0, 90)).toBe(false);
    expect(rotatePlacement(cross.layout, 0, 90)).toBe(cross.layout);
    let l = movePlacement(cross.layout, 1, 1300, 300);
    for (const rotation of [90, 180, 270, 0]) {
      l = rotatePlacement(l, 1, 90);
      expect(l.placements[1]!.rotation).toBe(rotation);
      // O servidor confere o fio e o espelho em cada giro.
      expect(() => buildMarkerLayout(cross.pieces, layoutPlacements(l), cross.settings)).not.toThrow();
    }
  });
});

describe("encostar", () => {
  it("para na vizinha, na borda e no fim do risco", () => {
    const { layout } = bench([
      { w: 200, h: 200, x: 0, y: 0 },
      { w: 100, h: 100, x: 500, y: 50 },
      { w: 100, h: 100, x: 900, y: 800 },
    ]);
    const left = box(slidePlacement(layout, 1, "left"), 1);
    expect(left.x0).toBeGreaterThanOrEqual(200);
    expect(left.x0).toBeLessThan(203);
    expect(left.y0).toBeCloseTo(50, 6);
    expect(box(slidePlacement(layout, 1, "up"), 1).y0).toBeLessThan(2);
    expect(box(slidePlacement(layout, 1, "down"), 1).y1).toBeGreaterThan(998);
    const right = slidePlacement(layout, 1, "right");
    expect(right.lengthMm).toBeLessThanOrEqual(layout.lengthMm);
    expect(box(right, 1).x1).toBeGreaterThan(998);
  });

  it("respeita a folga do risco", () => {
    const { layout } = bench([{ w: 200, h: 200, x: 0, y: 0 }, { w: 100, h: 100, x: 500, y: 50 }], { gapMm: 10 });
    const slid = slidePlacement(layout, 1, "left");
    expect(box(slid, 1).x0).toBeGreaterThanOrEqual(210);
    expect(markerConflicts(slid)).toEqual([]);
  });

  it("peça já encostada de um lado desliza rente à vizinha", () => {
    const { layout } = bench([{ w: 600, h: 200, x: 0, y: 0 }, { w: 100, h: 100, x: 400, y: 600 }]);
    const up = slidePlacement(layout, 1, "up");
    const along = slidePlacement(up, 1, "left");
    expect(box(along, 1).x0).toBeLessThan(2);
    expect(box(along, 1).y0).toBeCloseTo(box(up, 1).y0, 1);
  });

  it("solta em cima de outra, vai ao lugar livre mais perto", () => {
    const { layout } = bench([{ w: 200, h: 200, x: 0, y: 0 }, { w: 100, h: 100, x: 500, y: 50 }]);
    const over = movePlacement(layout, 1, -330, 0);
    expect(markerConflicts(over)).toEqual([[0, 1]]);
    const free = freePlacement(over, 1)!;
    expect(markerConflicts(free)).toEqual([]);
    expect(box(free, 1).x0).toBeLessThan(203);
    expect(box(free, 1).y0).toBeCloseTo(50, 1);
    expect(freePlacement(free, 1)!.placements[1]!.transform[4]).toBeCloseTo(free.placements[1]!.transform[4], 1);
  });

  it("propriedade: encostar e tirar de cima nunca criam sobreposição, e o servidor aceita", () => {
    let s = 7;
    const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const dirs: SlideDirection[] = ["left", "right", "up", "down"];
    for (const gapMm of [0, 4]) {
      const { pieces, settings, layout } = saiaLayout({ gapMm });
      let cur = layout;
      for (let k = 0; k < 60; k++) {
        const i = Math.floor(rand() * cur.placements.length);
        let next = movePlacement(cur, i, (rand() - 0.5) * 900, (rand() - 0.5) * 900);
        if (rand() < 0.3) next = rotatePlacement(next, i, 180);
        next = freePlacement(next, i)!;
        expect(markerConflicts(next)).toEqual([]);
        const before = next.lengthMm;
        next = slidePlacement(next, i, dirs[Math.floor(rand() * 4)]!);
        expect(next.lengthMm).toBeLessThanOrEqual(before);
        // A conferência de uma peça só dá o mesmo que a do risco inteiro.
        expect(markerConflicts(next, { index: i, before: [] })).toEqual(markerConflicts(next));
        const checked = buildMarkerLayout(pieces, layoutPlacements(next), settings);
        expect(checked.lengthMm).toBeCloseTo(next.lengthMm, 0);
        expect(checked.efficiency).toBeCloseTo(next.efficiency, 3);
        cur = next;
      }
    }
  }, 30_000);
});

it("a conferência de 400 peças cabe num pedido do servidor", () => {
  const boxes = Array.from({ length: 400 }, (_, i) => Array.from({ length: 80 }, (_, k) => ({ x: Math.floor(i / 10) * 100 + 50 + 49 * Math.cos(k / 12.74), y: (i % 10) * 100 + 50 + 49 * Math.sin(k / 12.74) })));
  const t = performance.now();
  expect(overlappingPairs(boxes)).toEqual([]);
  expect(performance.now() - t).toBeLessThan(10_000);
});
