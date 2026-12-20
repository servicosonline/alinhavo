import { describe, expect, it } from "vitest";
import { setGrainlineAngle, movePoint } from "./edit";
import { calcaDoc, documento, saiaCurva, SIZES } from "./fixtures";
import { holeShapes, internalLineShapes } from "./internal";
import { migratePattern, pieceAtSize, segmentLengths, validatePattern, type PatternDocument, type Piece } from "./pattern";
import { applyShrinkage, patternOffset, undoShrinkage } from "./shrinkage";
import { duplicatePiece, mirrorPiece } from "./construct";
import { cutPiece } from "./cut-join";
import { setBaseSize, setSizes } from "./grading";
import { seamLengths } from "./seams";

const AT = "2026-12-17T12:00:00.000Z";

/** Saia de lateral curva, com fio a 30°, linha interna curva, furo e etiqueta presa a um ponto. */
function saiaCompleta(angle = 30): PatternDocument {
  const p: Piece = {
    ...saiaCurva(),
    lines: [
      {
        id: "l1",
        from: { anchor: "B", offset: { x: -40, y: 80 } },
        to: { anchor: "A", offset: { x: 60, y: 120 } },
        c1: { x: -10, y: 30 },
        c2: { x: 20, y: -10 },
      },
    ],
    holes: [{ id: "h1", anchor: "C", offset: { x: -50, y: -400 }, diameter: 3 }],
    finishes: [{ id: "f1", kind: "etiqueta", anchor: "A", offset: { x: 50, y: 40 }, width: 40, height: 20, rotation: 0, text: "Marca" }],
  };
  return setGrainlineAngle(documento([p]), "frente", angle);
}

/** Todas as coordenadas que a escala mexe, numa lista só (para comparar ida e volta). */
function coords(doc: PatternDocument): number[] {
  const out: number[] = [];
  for (const p of doc.pieces) {
    for (const k of Object.keys(p.points).sort()) out.push(p.points[k]!.x, p.points[k]!.y);
    for (const s of p.outline) if (s.kind === "cubic") out.push(s.c1.x, s.c1.y, s.c2.x, s.c2.y);
    if (p.grainline) out.push(p.grainline.from.x, p.grainline.from.y, p.grainline.to.x, p.grainline.to.y);
    for (const [pt, bySize] of Object.entries(p.grading ?? {}).sort()) {
      for (const sz of SIZES) if (bySize[sz]) out.push(bySize[sz]!.x, bySize[sz]!.y, pt.length);
    }
    for (const l of p.lines ?? []) out.push(l.from.offset.x, l.from.offset.y, l.to.offset.x, l.to.offset.y, l.c1?.x ?? 0, l.c1?.y ?? 0);
    for (const h of p.holes ?? []) out.push(h.offset.x, h.offset.y);
    for (const f of p.finishes ?? []) if ("anchor" in f) out.push(f.offset.x, f.offset.y);
  }
  return out;
}

describe("encolhimento com memória (12.9)", () => {
  it("aplica no molde inteiro, grava o registro e o documento continua válido", () => {
    const doc = calcaDoc();
    const r = applyShrinkage(doc, { warpPct: 3, weftPct: 5, fabricId: "tecido-1" }, AT);
    expect(r.error).toBeUndefined();
    expect(r.doc.shrinkage).toEqual({ warpPct: 3, weftPct: 5, fabricId: "tecido-1", appliedAt: AT });
    expect(r.doc.pieces.every((p, i) => p !== doc.pieces[i])).toBe(true);
    expect(validatePattern(r.doc)).toEqual([]);
    // O original não muda.
    expect(doc.shrinkage).toBeUndefined();
  });

  it("amplia pelo fio: 10% no urdume e 5% na trama num retângulo com fio em Y", () => {
    const doc = setGrainlineAngle(documento(), "frente", 0);
    const r = applyShrinkage(doc, { warpPct: 10, weftPct: 5 }, AT);
    const lens = segmentLengths(r.doc.pieces[0]!);
    expect(lens[0]).toBeCloseTo(200 / 0.95, 0); // cintura, na trama
    expect(lens[1]).toBeCloseTo(600 / 0.9, 0); // lateral, no fio
    expect(r.doc.shrinkage?.fabricId).toBeUndefined();
  });

  it("recusa aplicar duas vezes (decisão 4) e valores fora da faixa", () => {
    const doc = documento();
    const once = applyShrinkage(doc, { warpPct: 3, weftPct: 3 }, AT).doc;
    const twice = applyShrinkage(once, { warpPct: 2, weftPct: 2 }, AT);
    expect(twice.error).toMatch(/já foi aplicado/);
    expect(twice.doc).toBe(once);
    expect(applyShrinkage(doc, { warpPct: 0, weftPct: 0 }, AT).error).toBeDefined();
    expect(applyShrinkage(doc, { warpPct: 60, weftPct: 0 }, AT).error).toBeDefined();
    expect(applyShrinkage(doc, { warpPct: -1, weftPct: 2 }, AT).error).toBeDefined();
    expect(applyShrinkage(doc, { warpPct: Number.NaN, weftPct: 2 }, AT).error).toBeDefined();
    expect(applyShrinkage(doc, { warpPct: 2, weftPct: 2 }, "ontem").error).toBeDefined();
  });

  it("desfazer recusa molde sem encolhimento", () => {
    const doc = documento();
    const r = undoShrinkage(doc);
    expect(r.error).toBeDefined();
    expect(r.doc).toBe(doc);
  });

  for (const angle of [0, 30, 45, 90]) {
    it(`aplicar e desfazer volta ao molde (fio a ${angle}°, curva, gradação, linha, furo e etiqueta)`, () => {
      const doc = saiaCompleta(angle);
      const applied = applyShrinkage(doc, { warpPct: 4, weftPct: 7 }, AT).doc;
      // Mudou de verdade.
      expect(Math.max(...coords(applied).map((v, i) => Math.abs(v - coords(doc)[i]!)))).toBeGreaterThan(5);
      const back = undoShrinkage(applied);
      expect(back.error).toBeUndefined();
      expect(back.doc.shrinkage).toBeUndefined();
      const a = coords(doc);
      const b = coords(back.doc);
      expect(b.length).toBe(a.length);
      // Ida e volta arredondam ao décimo de mm: no máximo ~0,1 mm.
      for (let i = 0; i < a.length; i++) expect(Math.abs(b[i]! - a[i]!)).toBeLessThanOrEqual(0.11);
      expect(validatePattern(back.doc)).toEqual([]);
    });
  }

  it("a média dos pontos de cada parte não sai do lugar", () => {
    const doc = saiaCompleta(30);
    const mean = (p: Piece) => {
      const v = Object.values(p.points);
      return { x: v.reduce((s, q) => s + q.x, 0) / v.length, y: v.reduce((s, q) => s + q.y, 0) / v.length };
    };
    const before = mean(doc.pieces[0]!);
    const after = mean(applyShrinkage(doc, { warpPct: 5, weftPct: 8 }, AT).doc.pieces[0]!);
    expect(after.x).toBeCloseTo(before.x, 0);
    expect(after.y).toBeCloseTo(before.y, 0);
  });

  it("linhas, furos e etiqueta vão para onde o tecido os leva, em todos os tamanhos", () => {
    const doc = saiaCompleta(0);
    const applied = applyShrinkage(doc, { warpPct: 10, weftPct: 0 }, AT).doc;
    for (const size of SIZES) {
      const p0 = pieceAtSize(doc.pieces[0]!, size);
      const p1 = pieceAtSize(applied.pieces[0]!, size);
      const h0 = holeShapes(p0)[0]!.center;
      const h1 = holeShapes(p1)[0]!.center;
      const l0 = internalLineShapes(p0)[0]!;
      const l1 = internalLineShapes(p1)[0]!;
      // Na trama (X) nada muda; no fio (Y) a distância entre dois pontos cresce 1/0,9.
      expect(h1.x).toBeCloseTo(h0.x, 0);
      expect(Math.abs(l1.to.y - h1.y)).toBeCloseTo(Math.abs(l0.to.y - h0.y) / 0.9, 0);
    }
  });

  it("no mesmo fio, as costuras continuam fechando depois de aplicar", () => {
    const doc = calcaDoc();
    const applied = applyShrinkage(doc, { warpPct: 3, weftPct: 3 }, AT).doc;
    for (const size of SIZES) {
      const after = seamLengths(applied, size);
      const before = seamLengths(doc, size);
      for (const [id, l0] of before) {
        const l = after.get(id)!;
        // Mesmo % nos dois sentidos = ampliação uniforme: a diferença cresce na mesma proporção.
        expect(Math.abs(l.diff)).toBeLessThanOrEqual(Math.abs(l0.diff) / 0.97 + 0.3);
      }
    }
  });

  it("edição depois de aplicar continua no molde ao desfazer", () => {
    const doc = documento();
    const applied = applyShrinkage(doc, { warpPct: 10, weftPct: 0 }, AT).doc;
    const moved = movePoint(applied, "frente", "A", { x: applied.pieces[0]!.points.A!.x - 20, y: applied.pieces[0]!.points.A!.y });
    const back = undoShrinkage(moved).doc;
    // 20 mm na trama (sem encolhimento) continuam 20 mm.
    expect(back.pieces[0]!.points.B!.x - back.pieces[0]!.points.A!.x).toBeCloseTo(220, 0);
  });

  it("o registro passa por salvar, ler e pelas outras operações do molde", () => {
    const applied = applyShrinkage(documento(), { warpPct: 3, weftPct: 5, fabricId: "t1" }, AT).doc;
    const rec = applied.shrinkage;
    const after: PatternDocument[] = [
      migratePattern(JSON.parse(JSON.stringify(applied)))!,
      setSizes(applied, ["PP", "P", "M", "G"]),
      setBaseSize(applied, "G"),
      duplicatePiece(applied, "frente").doc,
      mirrorPiece(applied, "frente", "vertical"),
      cutPiece(applied, "frente", { segment: 1, t: 0.5 }, { segment: 3, t: 0.5 }).doc,
      movePoint(applied, "frente", "B", { x: 230, y: 0 }),
    ];
    for (const d of after) {
      expect(d).not.toBe(applied);
      expect(d.shrinkage).toEqual(rec);
    }
  });
});

describe("valor da peça lavada no molde ampliado (13.7)", () => {
  const shrink = { warpPct: 4, weftPct: 10 };
  const quadrado = (): Piece => ({
    ...saiaCurva(),
    points: { A: { x: 0, y: 0 }, B: { x: 400, y: 0 }, C: { x: 400, y: 400 }, D: { x: 0, y: 400 } },
    start: "A",
    outline: [
      { kind: "line", to: "B" },
      { kind: "line", to: "C" },
      { kind: "line", to: "D" },
      { kind: "line", to: "A" },
    ],
    grainline: { from: { x: 200, y: 50 }, to: { x: 200, y: 350 } },
  });

  it("a borda atravessada ao fio usa o urdume, a do fio usa a trama, com o sinal mantido", () => {
    expect(patternOffset(quadrado(), 0, 10, shrink)).toBeCloseTo(10 / 0.96, 9);
    expect(patternOffset(quadrado(), 1, 10, shrink)).toBeCloseTo(10 / 0.9, 9);
    expect(patternOffset(quadrado(), 1, -10, shrink, 0.3)).toBeCloseTo(-10 / 0.9, 9);
  });

  it("segue o fio da parte: deitado, troca; a 45°, fica entre os dois; sem fio, é o eixo Y", () => {
    const deitado = { ...quadrado(), grainline: { from: { x: 50, y: 200 }, to: { x: 350, y: 200 } } };
    expect(patternOffset(deitado, 0, 10, shrink)).toBeCloseTo(10 / 0.9, 9);
    const enviesado = { ...quadrado(), grainline: { from: { x: 0, y: 0 }, to: { x: 300, y: 300 } } };
    expect(patternOffset(enviesado, 0, 10, shrink)).toBeCloseTo(10 * Math.sqrt((1 / 0.96 ** 2 + 1 / 0.9 ** 2) / 2), 9);
    const semFio = quadrado();
    delete semFio.grainline;
    expect(patternOffset(semFio, 0, 10, shrink)).toBeCloseTo(10 / 0.96, 9);
  });

  it("sem encolhimento, ou em segmento que não existe, o valor não muda", () => {
    expect(patternOffset(quadrado(), 0, 10, { warpPct: 0, weftPct: 0 })).toBeCloseTo(10, 9);
    expect(patternOffset(quadrado(), 9, 10, shrink)).toBe(10);
  });
});
