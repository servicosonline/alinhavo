import {
  finishShapes,
  flattenOutline,
  internalLineShapes,
  LABEL_CHAR_WIDTH,
  labelLineCenter,
  labelObstacles,
  notchMarks,
  pieceLabel,
  type LabelInfo,
  type PatternDocument,
  type Point,
} from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { exampleDocument, exampleFullPants, EXAMPLES, exampleWideSkirt } from "../examples";
import { canvasTextObstacles, finishText, foldText, internalLineText, labelStep, notchKey, notchSpots, notchText, screenLabel, seamRadius, segmentMid, type CanvasText } from "./canvas-labels";

type Rect = { what: string; x0: number; x1: number; y0: number; y1: number };

/** O espaço da letra de um texto do canvas, refeito aqui de propósito, sem a conta da tela. */
function rect(t: CanvasText, at: Point = { x: 0, y: 0 }): Rect {
  const w = t.text.length * LABEL_CHAR_WIDTH * t.size;
  const x0 = at.x + t.x - (t.anchor === "middle" ? w / 2 : t.anchor === "end" ? w : 0);
  return { what: t.text, x0, x1: x0 + w, y0: at.y + t.y - 0.75 * t.size, y1: at.y + t.y + 0.2 * t.size };
}
const meet = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const onLine = (r: Rect, a: Point, b: Point) =>
  Array.from({ length: 501 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / 500, y: a.y + ((b.y - a.y) * i) / 500 })).some(
    (p) => p.x > r.x0 && p.x < r.x1 && p.y > r.y0 && p.y < r.y1,
  );

/** Escreve o molde num zoom, como o canvas, e devolve o que cada parte mostra e o que se cruza. */
function draw(doc: PatternDocument, scale: number, info?: LabelInfo) {
  const px = (n: number) => n / scale;
  const step = labelStep(scale);
  const texts = canvasTextObstacles(doc, step);
  const spots = notchSpots(doc, step);
  const others: Rect[] = [];
  const add = (t: CanvasText | null, at?: Point) => t && others.push(rect(t, at));
  for (const p of doc.pieces) {
    if (p.fold !== undefined) add(foldText(p, p.fold, px));
    for (const l of internalLineShapes(p)) add(internalLineText(l, px));
    for (const m of notchMarks(p)) add(notchText(m, px, spots.get(notchKey(p.id, m.id))));
    for (const s of finishShapes(p)) if (s.kind === "etiqueta") add(finishText("100% algodão", s.height, px), s.center);
    for (const s of doc.seams)
      for (const e of [s.a, s.b]) {
        if (e.piece !== p.id) continue;
        const { x, y } = segmentMid(p, e.segment);
        const r = seamRadius(px);
        others.push({ what: "número da costura", x0: x - r, x1: x + r, y0: y - r, y1: y + r });
      }
  }
  const kinds: Record<string, string> = {};
  const crossed: string[] = [];
  const labels: (Rect & { piece: string })[] = [];
  for (const p of doc.pieces) {
    const lines = pieceLabel(p, [doc.baseSize], info);
    const label = screenLabel(flattenOutline(p, 1).polygon, lines, p.name, [...labelObstacles(p), ...texts.get(p.id)!], step);
    kinds[p.name] = label?.kind ?? "nenhuma";
    label?.lines.forEach((what, i) => {
      const { spot } = label;
      const c = labelLineCenter(spot, i, label.lines.length);
      const w = (what.length * LABEL_CHAR_WIDTH * spot.height) / 2;
      const [hw, hh] = spot.angle ? [spot.height / 2, w] : [w, spot.height / 2];
      const r = { what, piece: p.id, x0: c.x - hw, x1: c.x + hw, y0: c.y - hh, y1: c.y + hh };
      for (const q of doc.pieces) for (const [a, b] of labelObstacles(q)) if (onLine(r, a, b)) crossed.push(`${p.name}: "${what}" sobre uma linha`);
      for (const o of others) if (meet(r, o)) crossed.push(`${p.name}: "${what}" sobre "${o.what}"`);
      for (const o of labels) if (o.piece !== p.id && meet(r, o)) crossed.push(`${p.name}: "${what}" sobre "${o.what}"`);
      labels.push(r);
    });
  }
  return { kinds, crossed };
}

const PRODUCT: LabelInfo = { reference: "CJ-2027-01", fabricName: "Sarja com elastano 280 g" };
// O zoom do enquadramento e as duas pontas do degrau dele (0,5 ÷ e × 2^⅛), mais perto e mais longe.
const SCALES = [0.25, 0.4586, 0.46, 0.47, 0.545, 0.8, 1.4];

describe("etiqueta do molde no canvas", () => {
  for (const [name, info] of [["sem produto", undefined], ["com produto", PRODUCT]] as const) {
    it.each(SCALES)(`calça completa ${name}, zoom %s: nada se cruza`, (scale) => {
      expect(draw(exampleFullPants(), scale, info).crossed).toEqual([]);
    });
  }

  it.each(EXAMPLES.map((e) => e.id))("exemplo %s: o nome do pique não encosta nos números das costuras nem em outro nome", (id) => {
    const doc = exampleDocument(id);
    for (const scale of SCALES.filter((s) => s >= 0.45)) {
      const px = (n: number) => n / scale;
      const spots = notchSpots(doc, labelStep(scale));
      const names = doc.pieces.flatMap((p) => notchMarks(p).flatMap((m) => {
        const t = notchText(m, px, spots.get(notchKey(p.id, m.id)));
        return t ? [rect(t)] : [];
      }));
      const numbers = doc.seams.flatMap((s) => [s.a, s.b]).map((e) => {
        const { x, y } = segmentMid(doc.pieces.find((p) => p.id === e.piece)!, e.segment);
        const r = seamRadius(px);
        return { what: "número", x0: x - r, x1: x + r, y0: y - r, y1: y + r };
      });
      const crossed = names.flatMap((n, i) => [...numbers, ...names.slice(i + 1)].filter((o) => meet(n, o)).map((o) => `${scale}: ${n.what} × ${o.what}`));
      expect(crossed).toEqual([]);
    }
  });

  it("a frente e as costas: etiqueta inteira a 46%; com as cinco linhas do produto, só o nome até aproximar", () => {
    const legs = (scale: number, info?: LabelInfo) => {
      const { kinds } = draw(exampleFullPants(), scale, info);
      return [kinds["Calça frente"], kinds["Calça costas"]];
    };
    expect(legs(0.46)).toEqual(["completa", "completa"]);
    // Cinco linhas não cabem ao lado do fio nesse zoom, sem encostar nos piques e nos números das costuras.
    expect(legs(0.46, PRODUCT)).toEqual(["nome", "nome"]);
    expect(legs(0.8, PRODUCT)).toEqual(["completa", "completa"]);
  });

  it.each(EXAMPLES.map((e) => e.id))("exemplo %s, com e sem produto: nada se cruza", (id) => {
    for (const info of [undefined, PRODUCT]) for (const scale of [0.46, 0.9, 1.4]) expect(draw(exampleDocument(id), scale, info).crossed).toEqual([]);
  });

  it("de perto, toda parte volta a ter texto", () => {
    expect(Object.values(draw(exampleFullPants(), 3).kinds)).not.toContain("nenhuma");
  });

  it("desvia da etiqueta de acabamento, girada também", () => {
    const base = exampleWideSkirt();
    const [piece] = base.pieces;
    const anchor = Object.keys(piece!.points)[0]!;
    const p = piece!.points[anchor]!;
    const xs = Object.values(piece!.points).map((q) => q.x);
    const ys = Object.values(piece!.points).map((q) => q.y);
    const offset = { x: (Math.min(...xs) + Math.max(...xs)) / 2 - p.x, y: (Math.min(...ys) + Math.max(...ys)) / 2 - p.y };
    const finish = { id: "e1", kind: "etiqueta" as const, anchor, offset, width: 50, height: 30, rotation: 0, text: "100% algodão" };
    const doc = (rotation: number): PatternDocument => ({ ...base, pieces: [{ ...piece!, finishes: [{ ...finish, rotation }] }], seams: [] });
    for (const scale of [0.46, 1, 3]) expect(draw(doc(0), scale).crossed).toEqual([]);
    // De pé: a caixa troca largura por altura.
    const box = canvasTextObstacles(doc(90), 3).get(piece!.id)!.flat();
    expect(Math.max(...box.map((q) => q.x)) - Math.min(...box.map((q) => q.x))).toBeCloseTo(30, 0);
  });

  it("sem lugar livre, não escreve por cima", () => {
    const square = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
    const wall = Array.from({ length: 21 }, (_, i) => [{ x: 0, y: i * 5 }, { x: 100, y: i * 5 }] as const);
    expect(screenLabel(square, ["Bolso"], "Bolso", [], 1)?.kind).toBe("completa");
    expect(screenLabel(square, ["Bolso"], "Bolso", wall, 1)).toBeNull();
  });
});
