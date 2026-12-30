import { describe, expect, it } from "vitest";
import { addImageFinish, emptyDocument, garmentAtSize, type FinishShape, type PairMode, type PatternDocument, type Piece, type Point } from "@alinhavo/geometry";
import { garmentArt, garmentDecals, garmentUv, meshPiece, type GarmentArt } from "@alinhavo/cloth";
import { ART_BLEED_MM, ART_GAP_MM, ART_NONE, artLayout, artScale, artSheetSide, artUv, printTransform } from "./art-sheet";

const PNG = "data:image/png;base64,iVBORw0KGgo=";

/** Peça de 200 × 400 mm, torta de propósito (um canto a mais) para os lados não se confundirem. */
function piece(id: string, extra: Partial<Piece> = {}): Piece {
  return {
    id,
    name: id,
    points: { A: { x: 0, y: 0 }, B: { x: 200, y: 0 }, C: { x: 240, y: 400 }, D: { x: 0, y: 400 } },
    start: "A",
    outline: ["B", "C", "D", "A"].map((to) => ({ kind: "line" as const, to })),
    seamAllowance: 10,
    ...extra,
  };
}

type Print = { piece: string; x: number; y: number; width: number; height: number; rotation?: number; pairMode?: PairMode };

function build(pieces: Piece[], prints: Print[]) {
  let doc: PatternDocument = { ...emptyDocument(["M"], "M"), pieces };
  for (const p of prints) {
    doc = addImageFinish(doc, p.piece, { kind: "estampa", anchor: "A", offset: { x: p.x, y: p.y }, width: p.width, height: p.height, rotation: p.rotation ?? 0, pairMode: p.pairMode }, { data: PNG }).doc;
  }
  const garment = garmentAtSize(doc, "M");
  const meshes = garment.pieces.map((p) => meshPiece(p, { spacing: 30, mirror: garment.foldLine[p.id] }));
  const offsets = new Map<string, number>();
  let count = 0;
  for (const m of meshes) {
    offsets.set(m.pieceId, count);
    count += m.positions.length / 2;
  }
  const art = garmentArt(garment.finishes, meshes, offsets);
  const uv = garmentUv(meshes, offsets, count);
  const layout = artLayout(art, uv);
  return { garment, meshes, offsets, art, uv, layout, at: artUv(uv, art, layout) };
}
type Built = ReturnType<typeof build>;

/** O ponto da imagem (0 a 1, alto à esquerda = 0, 0) que cai num ponto: pelos cantos do acabamento, nas coordenadas da peça. */
function byCorners([c0, c1, , c3]: readonly Point[], p: Point): Point {
  const [wx, wy, hx, hy] = [c1!.x - c0!.x, c1!.y - c0!.y, c3!.x - c0!.x, c3!.y - c0!.y];
  const det = wx * hy - hx * wy;
  const [dx, dy] = [p.x - c0!.x, p.y - c0!.y];
  return { x: (dx * hy - hx * dy) / det, y: (wx * dy - dx * wy) / det };
}

/** O mesmo, por onde o desenho passa: o lugar do vértice na folha, levado de volta pela matriz da pintura. */
function bySheet(b: Built, print: GarmentArt["prints"][number], vertex: number): Point {
  const scale = 2.5;
  const cell = b.layout!.cells.find((c) => c.pieceId === print.pieceId)!;
  const [a, bb, c, d, e, f] = printTransform(print, cell, scale);
  const [px, py] = [b.at[vertex * 2]! * scale - e, b.at[vertex * 2 + 1]! * scale - f];
  const det = a * d - c * bb;
  return { x: (px * d - c * py) / det, y: (a * py - px * bb) / det };
}

/** Todo vértice das peças com estampa lê o mesmo ponto da imagem que leria na peça plana. */
function expectInPlace(b: Built) {
  let checked = 0;
  for (const f of b.garment.finishes) {
    const print = b.art.prints.find((p) => p.pieceId === f.piece && p.finishId === f.finishId)!;
    const mesh = b.meshes.find((m) => m.pieceId === f.piece)!;
    const { corners } = f.shape as Extract<FinishShape, { kind: "estampa" }>;
    for (let i = 0; i < mesh.positions.length / 2; i++) {
      const want = byCorners(corners, { x: mesh.positions[i * 2]!, y: mesh.positions[i * 2 + 1]! });
      const got = bySheet(b, print, b.offsets.get(f.piece)! + i);
      expect(got.x).toBeCloseTo(want.x, 3);
      expect(got.y).toBeCloseTo(want.y, 3);
      checked++;
    }
  }
  expect(checked).toBeGreaterThan(20);
}

describe("lugar da arte na roupa", () => {
  it("peça simples, com a arte girada e passando da borda", () => {
    expectInPlace(build([piece("a")], [{ piece: "a", x: 100, y: 150, width: 120, height: 60, rotation: 25 }, { piece: "a", x: 100, y: 380, width: 500, height: 70 }]));
  });

  it("peça na dobra: uma arte só, atravessando as duas metades", () => {
    const b = build([piece("a", { fold: 3 })], [{ piece: "a", x: 0, y: 150, width: 300, height: 100 }]);
    expect(b.art.prints).toHaveLength(1);
    expectInPlace(b);
  });

  it.each([
    [undefined, "legível nas duas", 1],
    ["espelhar", "espelhada na segunda", -1],
  ] as const)("cortar par (%s): a arte sai %s", (pairMode, _como, segunda) => {
    const b = build([piece("a", { cutPair: true })], [{ piece: "a", x: 60, y: 100, width: 80, height: 40, rotation: 10, pairMode }]);
    expect(b.art.prints).toHaveLength(2);
    expect(b.layout!.cells).toHaveLength(2);
    expectInPlace(b);
    const turn = b.art.prints.map((p) => {
      const [a, bb, c, d] = printTransform(p, { dx: 0, dy: 0 }, 1);
      return Math.sign(a * d - bb * c);
    });
    expect(turn[1]! * turn[0]!).toBe(segunda);
  });

  it("peça com o fio girado", () => {
    expectInPlace(build([piece("a", { grainline: { from: { x: 20, y: 20 }, to: { x: 120, y: 90 } } })], [{ piece: "a", x: 100, y: 200, width: 150, height: 80, rotation: -40 }]));
  });
});

describe("folha de arte", () => {
  const pieces = () => ["a", "b", "c", "d"].map((id) => piece(id));
  const on = (id: string): Print => ({ piece: id, x: 100, y: 200, width: 900, height: 900 });

  it("a arte de uma parte não alcança a vizinha: sobra em volta de cada uma e espaço entre as sobras", () => {
    const { layout, at, art } = build(pieces(), ["a", "b", "c"].map(on));
    const cells = layout!.cells;
    expect(cells).toHaveLength(3);
    for (const c of cells) {
      expect(c.x).toBeGreaterThanOrEqual(ART_GAP_MM);
      expect(c.y).toBeGreaterThanOrEqual(ART_GAP_MM);
      expect(c.x + c.width + ART_GAP_MM).toBeLessThanOrEqual(layout!.width + 1e-6);
      expect(c.y + c.height + ART_GAP_MM).toBeLessThanOrEqual(layout!.height + 1e-6);
      for (const o of cells) {
        if (o === c) continue;
        const apart = Math.max(o.x - c.x - c.width, c.x - o.x - o.width, o.y - c.y - c.height, c.y - o.y - o.height);
        expect(apart).toBeGreaterThanOrEqual(ART_GAP_MM - 1e-6);
      }
      // Todo vértice da parte fica dentro da célula dela, a uma sobra da beira.
      const part = art.parts.find((p) => p.pieceId === c.pieceId)!;
      for (let i = part.start; i < part.start + part.count; i++) {
        expect(at[i * 2]! - c.x).toBeGreaterThanOrEqual(ART_BLEED_MM - 1e-3);
        expect(c.x + c.width - at[i * 2]!).toBeGreaterThanOrEqual(ART_BLEED_MM - 1e-3);
        expect(at[i * 2 + 1]! - c.y).toBeGreaterThanOrEqual(ART_BLEED_MM - 1e-3);
        expect(c.y + c.height - at[i * 2 + 1]!).toBeGreaterThanOrEqual(ART_BLEED_MM - 1e-3);
      }
    }
  });

  it("parte sem estampa não lê a folha, e sem estampa à vista não há folha", () => {
    const some = build(pieces(), [on("b")]);
    const d = some.art.parts.find((p) => p.pieceId === "d")!;
    for (let i = d.start; i < d.start + d.count; i++) expect(some.at[i * 2]).toBe(ART_NONE);
    expect(build(pieces(), []).layout).toBeNull();
    const outside = build(pieces(), [{ piece: "a", x: 1000, y: 0, width: 50, height: 50 }]);
    expect(outside.art.prints).toHaveLength(1);
    expect(outside.layout).toBeNull();
  });

  it("a folha sai perto do quadrado, não uma fileira", () => {
    const { layout } = build(pieces(), ["a", "b", "c", "d"].map(on));
    expect(layout!.width / layout!.height).toBeGreaterThan(0.6);
    expect(layout!.width / layout!.height).toBeLessThan(1.7);
  });

  it("a nitidez segue a imagem e respeita o lado máximo", () => {
    const { layout, art } = build(pieces(), [{ piece: "a", x: 100, y: 100, width: 100, height: 50 }]);
    // 100 pontos em 100 mm: o dobro basta.
    expect(artScale(layout!, art.prints, [{ width: 100, height: 50 }], 4096)).toBeCloseTo(2, 6);
    const small = artScale(layout!, art.prints, [{ width: 4000, height: 2000 }], 1024);
    expect(Math.max(layout!.width, layout!.height) * small).toBeCloseTo(1024, 6);
    expect(artSheetSide("leve", false)).toBeLessThan(artSheetSide("alta", false));
    expect(artSheetSide("alta", true)).toBeLessThan(artSheetSide("alta", false));
  });
});

describe("a estampa deixa de ser decalque", () => {
  it("só o bordado continua como malha solta", () => {
    let doc: PatternDocument = { ...emptyDocument(["M"], "M"), pieces: [piece("a")] };
    const area = { anchor: "A", offset: { x: 100, y: 100 }, width: 60, height: 40, rotation: 0 };
    doc = addImageFinish(doc, "a", { kind: "estampa", ...area }, { data: PNG }).doc;
    doc = addImageFinish(doc, "a", { kind: "bordado", ...area }, { data: PNG }).doc;
    const g = garmentAtSize(doc, "M");
    const mesh = meshPiece(g.pieces[0]!, { spacing: 30 });
    const offsets = new Map([["a", 0]]);
    expect(garmentDecals(g.finishes, [mesh], offsets).map((d) => d.kind)).toEqual(["bordado"]);
    expect(garmentArt(g.finishes, [mesh], offsets).prints).toHaveLength(1);
    expect(garmentArt(g.finishes, [], new Map()).prints).toEqual([]);
  });
});
