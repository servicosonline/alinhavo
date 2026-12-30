import { pairNotchAcrossSeam, polygonArea, addNotch, type PatternDocument, type Point } from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { saia } from "./fixture";
import { buildMarkerLayout, clothWidthMm, cutCount, matchGaps, openWidthMm, type MarkerSettings } from "./layout";
import { freePlacement, layoutPlacements, layoutRotations, markerConflicts, matchConflicts, matchPlacement, matchStep, movePlacement, rotatePlacement, slidePlacement } from "./manual";
import { MATCH_TOLERANCE_MM, type FabricRepeat, type MatchLink } from "./match";
import { nest, nestSearch, placedOutline, type NestPiece } from "./nest";
import { overlappingPairs } from "./overlap";
import { patternMatchLinks, patternNestPieces, tableWidthMm } from "./pattern";
import { freeSpans } from "./scan";

const G = { x: 1, y: 0 };

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function star(rand: () => number, r: number, n: number): Point[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const k = r * (0.5 + 0.5 * rand());
    return { x: Math.cos(a) * k, y: Math.sin(a) * k };
  });
}

const gap = (v: number, m: number) => Math.abs(v - Math.round(v / m) * m);

/** A saia de teste costurada na lateral, com dois piques em par e um no centro das costas. */
function saiaCasada(): PatternDocument {
  let doc = saia();
  doc.seams = [
    { id: "lateral", a: { piece: "frente", segment: 1 }, b: { piece: "costas", segment: 1 }, direction: "same" },
    { id: "centro", a: { piece: "costas", segment: 3 }, b: { piece: "costas", segment: 3 }, direction: "same" },
  ];
  for (const t of [0.3, 0.8]) {
    const n = addNotch(doc, "frente", { segment: 1, t, label: t === 0.3 ? "quadril" : "barra" });
    doc = pairNotchAcrossSeam(n.doc, "frente", n.notchId!).doc;
  }
  return addNotch(doc, "costas", { segment: 3, t: 0.5 }).doc;
}

describe("capuz em par no decote na dobra", () => {
  it("o pique em par casa uma vez de cada lado do corpo, sem repetir", () => {
    const line = (to: string) => ({ kind: "line" as const, to });
    const doc: PatternDocument = {
      ...saia(),
      sizes: ["M"],
      baseSize: "M",
      pieces: [
        { id: "costas", name: "Costas", points: { A: { x: 0, y: 0 }, B: { x: 100, y: 0 }, C: { x: 100, y: 500 }, D: { x: 0, y: 500 } }, start: "A", outline: [line("B"), line("C"), line("D"), line("A")], fold: 3, seamAllowance: 10, placement: { side: "costas", anchor: "ombro", offset: 0 } },
        { id: "capuz", name: "Capuz", points: { A: { x: 300, y: 0 }, B: { x: 400, y: 0 }, C: { x: 400, y: 300 }, D: { x: 300, y: 300 } }, start: "A", outline: [line("B"), line("C"), line("D"), line("A")], cutPair: true, seamAllowance: 10, placement: { side: "esquerda", anchor: "ombro", offset: 300 } },
      ],
      seams: [{ id: "decote", a: { piece: "capuz", segment: 2 }, b: { piece: "costas", segment: 0 }, direction: "same" }],
    };
    const n = addNotch(doc, "capuz", { segment: 2, t: 0.4 });
    const links = patternMatchLinks([pairNotchAcrossSeam(n.doc, "capuz", n.notchId!).doc], { M: 1 });
    expect(links).toHaveLength(2);
    expect(new Set(links.map((l) => l.a.pieceId)).size).toBe(2);
    expect(new Set(links.map((l) => l.b.x)).size).toBe(2);
  });
});

describe("vãos livres numa reta", () => {
  const box = (x0: number, y0: number, x1: number, y1: number) => [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
  it("a borda conta como livre, o miolo não", () => {
    const b = [box(10, 10, 20, 20)];
    expect(freeSpans(b, 15, "x", 0, 50)).toEqual([{ from: 0, to: 10 }, { from: 20, to: 50 }]);
    expect(freeSpans(b, 10, "x", 0, 50)).toEqual([{ from: 0, to: 50 }]);
    expect(freeSpans(b, 20, "x", 0, 50)).toEqual([{ from: 0, to: 50 }]);
    expect(freeSpans(b, 15, "y", 0, Infinity)).toEqual([{ from: 0, to: 10 }, { from: 20, to: Infinity }]);
  });
  it("entre duas peças encostadas sobra só o ponto em que elas se tocam", () => {
    expect(freeSpans([box(0, 0, 9, 10), box(0, 10, 9, 20)], 5, "x", 0, 20)).toEqual([
      { from: 0, to: 0 },
      { from: 10, to: 10 },
      { from: 20, to: 20 },
    ]);
  });
});

describe("casar listra e xadrez", () => {
  const repeats: FabricRepeat[] = [
    { warpMm: 6.35, weftMm: 0 },
    { warpMm: 37, weftMm: 0 },
    { warpMm: 0, weftMm: 52.5 },
    { warpMm: 80, weftMm: 60 },
  ];

  it.each(repeats)("formas quaisquer: os pontos caem na mesma fase e nada sobrepõe (%o)", (repeat) => {
    const rand = rng(11);
    const pieces: NestPiece[] = Array.from({ length: 5 }, (_, i) => ({
      id: `s${i}`,
      outline: star(rand, 60 + 60 * rand(), 9 + i),
      grain: { x: rand() - 0.5, y: 1 },
      mirrored: i % 2 === 1,
      quantity: 3,
    }));
    // 0–1–2 formam uma roupa; 3 e 4 ficam soltas.
    const links: MatchLink[] = [0, 1].map((i) => ({
      a: { pieceId: `s${i}`, ...pieces[i]!.outline[1]! },
      b: { pieceId: `s${i + 1}`, ...pieces[i + 1]!.outline[4]! },
      garments: 3,
      label: `${i}`,
    }));
    const results = [
      ...(["right", "left", "hole"] as const).map((placement) => nest(pieces, { widthMm: 500, placement, match: { repeat, links } })),
      nestSearch(pieces, { widthMm: 500, iterations: 40, rotationMode: "cross_grain", match: { repeat, links } }),
    ];
    for (const r of results) {
      expect(r.unplaced).toEqual([]);
      const outlines = r.placements.map((pl) => placedOutline(pieces.find((p) => p.id === pl.pieceId)!, pl));
      expect(overlappingPairs(outlines)).toEqual([]);
      for (const p of outlines.flat()) {
        expect(p.x).toBeGreaterThanOrEqual(-1e-6);
        expect(p.y).toBeGreaterThanOrEqual(-1e-6);
        expect(p.y).toBeLessThanOrEqual(500 + 1e-6);
      }
      const find = (id: string, copy: number) => r.placements.find((p) => p.pieceId === id && p.copy === copy)!;
      for (const l of links) {
        for (let c = 0; c < 3; c++) {
          const a = find(l.a.pieceId, c);
          const b = find(l.b.pieceId, c);
          expect(a.rotation).toBe(b.rotation);
          expect([0, 180]).toContain(a.rotation);
          const pa = placedOutline({ outline: [l.a] }, a)[0]!;
          const pb = placedOutline({ outline: [l.b] }, b)[0]!;
          if (repeat.warpMm) expect(gap(pa.x - pb.x, repeat.warpMm)).toBeLessThanOrEqual(MATCH_TOLERANCE_MM);
          if (repeat.weftMm) expect(gap(pa.y - pb.y, repeat.weftMm)).toBeLessThanOrEqual(MATCH_TOLERANCE_MM);
        }
      }
    }
  }, 30_000);

  it("peça quase da largura do tecido: a primeira só começa onde a outra ainda cabe", () => {
    const rect = (w: number, h: number) => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
    const pieces: NestPiece[] = [
      { id: "larga", outline: rect(300, 450), grain: G, quantity: 1 },
      { id: "outra", outline: rect(290, 450), grain: G, quantity: 1 },
    ];
    // Os pontos estão a 30 mm de diferença na largura: com rapport de 200, só se as duas usarem o vão de 50.
    const links: MatchLink[] = [{ a: { pieceId: "larga", x: 0, y: 30 }, b: { pieceId: "outra", x: 0, y: 0 }, garments: 1, label: "" }];
    const r = nest(pieces, { widthMm: 500, oneWay: true, match: { repeat: { warpMm: 0, weftMm: 200 }, links } });
    expect(r.unplaced).toEqual([]);
    // Com 100 mm de diferença não há lugar: as duas ficam de fora, nunca desencontradas.
    const none = nest(pieces, { widthMm: 500, oneWay: true, match: { repeat: { warpMm: 0, weftMm: 200 }, links: [{ ...links[0]!, a: { pieceId: "larga", x: 0, y: 100 } }] } });
    expect(none.unplaced).toHaveLength(2);
  });

  const demand = { P: 1, M: 2 };
  const doc = saiaCasada();
  const run = (extra: Partial<MarkerSettings>) => {
    const settings: MarkerSettings = { widthMm: 1500, gapMm: 0, oneWay: false, demand, ...extra };
    const opts = { lay: settings.lay };
    const pieces = patternNestPieces(doc, demand, opts);
    const links = patternMatchLinks([doc], demand, opts);
    const result = nest(pieces, { widthMm: tableWidthMm(settings.widthMm, settings.lay), match: settings.repeat && { repeat: settings.repeat, links } });
    expect(result.unplaced).toEqual([]);
    return { settings, pieces, links, result, layout: buildMarkerLayout(pieces, result.placements, settings, { links }) };
  };

  it("tira os pontos dos piques em par: o centro primeiro, e a lateral dos dois lados do corpo", () => {
    const links = patternMatchLinks([doc], { M: 2 });
    expect(links.map((l) => l.label)).toEqual([
      "Costas × par (M)",
      ...["quadril", "barra", "quadril", "barra"].map((l) => `Frente × Costas, ${l} (M)`),
    ]);
    const lateral = links.slice(1);
    expect(new Set(lateral.map((l) => l.b.pieceId))).toEqual(new Set(["costas@M", "costas@M~par"]));
    // Os dois lados da frente aberta: um de cada lado da dobra (x = 0), na mesma altura.
    const hips = lateral.filter((l) => l.label.includes("quadril"));
    expect(hips[0]!.a.x).toBeCloseTo(-hips[1]!.a.x, 6);
    expect(hips[0]!.a.y).toBeCloseTo(hips[1]!.a.y, 6);
  });

  it("a saia em listra casa na lateral; em xadrez, a volta que não fecha vira aviso com os mm", () => {
    const listra = run({ repeat: { warpMm: 60, weftMm: 0 } });
    expect(matchGaps(listra.layout).broken).toEqual([]);
    // A frente e as costas têm laterais de comprimento quase igual: o segundo pique foge poucos mm.
    for (const g of matchGaps(listra.layout).open) expect(g.warp).toBeLessThan(12);
    const xadrez = run({ repeat: { warpMm: 60, weftMm: 80 } });
    const gaps = matchGaps(xadrez.layout);
    expect(gaps.broken).toEqual([]);
    expect(gaps.open.some((g) => g.weft > 1)).toBe(true);
    expect(gaps.open.every((g) => !g.turned)).toBe(true);
  });

  it("o servidor recusa peça fora da fase, giro trocado e 90°", () => {
    const { settings, pieces, links, result } = run({ repeat: { warpMm: 60, weftMm: 0 } });
    const shifted = result.placements.map((p) => (p.pieceId === "costas@P" ? { ...p, transform: { ...p.transform, tx: p.transform.tx + 5000 + 7 } } : p));
    expect(() => buildMarkerLayout(pieces, shifted, settings, { links })).toThrow(/não casa/);
    const byRepeat = result.placements.map((p) => (p.pieceId === "costas@P" ? { ...p, transform: { ...p.transform, tx: p.transform.tx + 6000 } } : p));
    expect(() => buildMarkerLayout(pieces, byRepeat, settings, { links })).not.toThrow();
    const cross = { ...settings, rotationMode: "cross_grain" as const };
    const turned = result.placements.map((p, i) => (i === 0 ? { ...p, rotation: 90 } : p));
    expect(() => buildMarkerLayout(pieces, turned, cross, { links })).toThrow(/90°/);
  });

  it("mexer à mão: anda de repetição em repetição, e casar traz a peça de volta", () => {
    const { layout, settings, pieces, links } = run({ repeat: { warpMm: 60, weftMm: 0 } });
    const i = layout.placements.findIndex((p) => p.pieceId === "costas@P");
    expect(matchStep(layout, i)).toEqual({ warp: 60, weft: 0 });
    expect(layoutRotations({ ...layout, rotationMode: "cross_grain" })).toEqual([0, 180]);
    const off = movePlacement(layout, i, 4017, 0);
    expect(matchConflicts(off).length).toBeGreaterThan(0);
    const back = matchPlacement(off, i);
    expect(matchConflicts(back)).toEqual([]);
    expect(Math.abs(back.placements[i]!.transform[4] - off.placements[i]!.transform[4])).toBeLessThanOrEqual(30);
    const slid = slidePlacement(back, i, "left");
    expect(slid.placements[i]!.transform[4]).toBeLessThan(back.placements[i]!.transform[4]);
    expect(matchConflicts(slid)).toEqual([]);
    expect(markerConflicts(slid)).toEqual([]);
    // Girada sozinha, deixa de casar; casar põe de volta no giro da vizinha.
    const turned = rotatePlacement(back, i, 180);
    expect(matchConflicts(turned).length).toBeGreaterThan(0);
    expect(matchConflicts(matchPlacement(turned, i))).toEqual([]);
    // Em cima de outra: o vão livre mais perto também casa.
    const other = layout.placements.findIndex((p) => p.pieceId === "frente@M");
    const onTop = movePlacement(layout, i, layout.placements[other]!.transform[4] - layout.placements[i]!.transform[4], 40);
    const freed = freePlacement(onTop, i)!;
    expect(markerConflicts(freed)).toEqual([]);
    expect(matchConflicts(freed)).toEqual([]);
    expect(() => buildMarkerLayout(pieces, layoutPlacements(freed), settings, { links })).not.toThrow();
  });

  describe("tubo fechado", () => {
    it("um risco corta as duas camadas: o par sai junto e a frente vai meia, na dobra", () => {
      const pieces = patternNestPieces(doc, demand, { lay: "tube" });
      expect(pieces.map((p) => [p.id, p.quantity, p.layers])).toEqual([
        ["frente@P", 1, "dobra"],
        ["costas@P", 1, "par"],
        ["frente@M", 2, "dobra"],
        ["costas@M", 2, "par"],
      ]);
      const open = patternNestPieces(doc, demand);
      const area = (ps: typeof pieces) => ps.reduce((s, p) => s + polygonArea(p.outline as Point[]) * p.quantity, 0);
      // A mesa tem metade da largura e as peças metade da área: o consumo por metro é o mesmo do tecido aberto.
      expect(area(pieces) * 2).toBeCloseTo(area(open), -1);
    });

    it.each([{}, { repeat: { warpMm: 60, weftMm: 0 } }])("a dobra da peça fica exatamente na borda (%o)", (extra) => {
      const { layout, settings, pieces, links } = run({ lay: "tube", widthMm: 1201, ...extra });
      expect(layout.widthMm).toBe(600.5);
      expect(openWidthMm(layout)).toBe(1201);
      // A largura ocupada também é a do tecido aberto.
      expect(layout.usedWidthMm).toBeGreaterThan(601);
      expect(layout.usedWidthMm).toBeLessThanOrEqual(1201);
      const folds = layout.placements.filter((p) => p.pieceId.startsWith("frente"));
      expect(folds).toHaveLength(3);
      for (const p of folds) expect(Math.min(Math.abs(p.transform[5]), Math.abs(p.transform[5] - 600.5))).toBeLessThan(0.011);
      expect(cutCount(layout)).toBe(9);
      const i = layout.placements.indexOf(folds[0]!);
      // À mão, ela só anda no comprimento; girada, vai para a outra dobra.
      const moved = movePlacement(layout, i, 5000, 200);
      expect(moved.placements[i]!.transform[5]).toBeCloseTo(layout.placements[i]!.transform[5], 9);
      const turned = movePlacement(rotatePlacement(layout, i, 180), i, 5000, 0);
      expect(Math.abs(turned.placements[i]!.transform[5] - layout.placements[i]!.transform[5])).toBeCloseTo(600.5, 6);
      expect(slidePlacement(moved, i, "down")).toBe(moved);
      const slid = slidePlacement(matchPlacement(moved, i), i, "left");
      expect(markerConflicts(slid)).toEqual([]);
      expect(() => buildMarkerLayout(pieces, layoutPlacements(slid), settings, { links })).not.toThrow();
      const off = layoutPlacements(layout).map((p, k) => (k === i ? { ...p, transform: { ...p.transform, ty: p.transform.ty + 1, tx: p.transform.tx + 9000 } } : p));
      expect(() => buildMarkerLayout(pieces, off, settings, { links })).toThrow(/dobra do tubo|sai do tecido/);
    });

    it("peça simétrica serve a duas roupas; a sem simetria deixa uma sobra", () => {
      const d = saia();
      const rect = { A: { x: 0, y: 0 }, B: { x: 80, y: 0 }, C: { x: 80, y: 700 }, D: { x: 0, y: 700 } };
      const outline = ["B", "C", "D", "A"].map((to) => ({ kind: "line" as const, to }));
      d.pieces = [
        { id: "cos", name: "Cós", points: rect, start: "A", outline, seamAllowance: 10 },
        { id: "vista", name: "Vista", points: { ...rect, C: { x: 40, y: 700 } }, start: "A", outline, seamAllowance: 10 },
      ];
      expect(patternNestPieces(d, { M: 3 }, { lay: "tube" }).map((p) => [p.id, p.quantity, p.layers])).toEqual([
        ["cos@M", 2, "dupla"],
        ["vista@M", 3, "sobra"],
      ]);
    });
  });

  it("a ourela fica fora da largura útil e conta no tecido consumido", () => {
    const { layout } = run({ selvageMm: 15 });
    expect(layout.widthMm).toBe(1500);
    expect(clothWidthMm(layout)).toBe(1530);
    // A largura ocupada também é a útil: um rolo com ela serve, sem somar a ourela.
    expect(layout.usedWidthMm).toBe(run({}).layout.usedWidthMm);
  });
});
