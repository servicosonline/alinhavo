import { applyShrinkage, splitSegment, validatePattern, type PatternDocument, type SeamEdge } from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { examplePants } from "../examples";
import { adjustmentAction, applyProvaAdjustment, edgeTitle, type ProvaAdjustment } from "./adjustment";
import { canApplyRequest, readAdjustments, recordAdjustment, replayAdjustments, requestBlocked } from "./adjustment-request";
import { sameDocument } from "./handoff";
import { addPreview, type PendingAdjustment } from "./pending";

const edgesNamed = (doc: PatternDocument, name: string): SeamEdge[] =>
  doc.pieces.flatMap((p) => p.outline.map((_, segment) => ({ piece: p.id, segment })).filter((e) => edgeTitle(doc, e).includes(name)));

/** O que a estilista vê: cada ajuste entra sobre o anterior, como na tela. */
function preview(doc: PatternDocument, steps: ((now: PatternDocument) => ProvaAdjustment)[]) {
  let now = doc;
  let pending: PendingAdjustment | null = null;
  for (const step of steps) {
    const adj = step(now);
    const r = applyProvaAdjustment(now, adj);
    expect(r.applied.length).toBeGreaterThan(0);
    pending = addPreview(pending, now, r.message, recordAdjustment(adj, r));
    now = r.doc;
  }
  return { seen: now, pending: pending! };
}
/** Ida e volta pelo banco (jsonb). */
const sent = (p: PendingAdjustment) => readAdjustments(JSON.parse(JSON.stringify(p.adjustments)))!;
const all = (edges: SeamEdge[], at: number) => new Map(edges.map((e) => [`${e.piece}#${e.segment}`, at]));

/** Refeito a partir da mesma versão, o molde é igual ao que a estilista viu. */
function expectSame(doc: PatternDocument, steps: Parameters<typeof preview>[1]) {
  const { seen, pending } = preview(doc, steps);
  expect(sameDocument(seen, doc)).toBe(false);
  const base = JSON.parse(JSON.stringify(doc)) as PatternDocument;
  const again = replayAdjustments(base, sent(pending));
  expect(again).not.toBeNull();
  expect(sameDocument(again!.doc, seen)).toBe(true);
  expect(validatePattern(again!.doc)).toEqual([]);
  return again!.adjustments;
}

describe("o molde aplicado é o que a estilista viu", () => {
  const pants = examplePants();
  const sides = edgesNamed(pants, "· lateral");
  // Da coxa à barra, a parte da lateral que passa pelo joelho.
  const legs = edgesNamed(pants, "· lateral, trecho 2");

  it("borda inteira: soltar 2 cm nas laterais", () => {
    const [a] = expectSame(pants, [() => ({ edges: sides, mm: 20 })]);
    expect(a!.label).toBe("Calça frente · lateral, trecho 1 de 2, Calça frente · lateral, trecho 2 de 2, Calça costas · lateral, trecho 2 de 2 e Calça costas · lateral, trecho 1 de 2");
  });

  it("só um trecho", () => {
    const [a] = expectSame(pants, [() => ({ edges: legs, mm: -10, at: all(legs, 0.5), place: "do joelho" })]);
    expect(a!.label).toBe("Calça frente · lateral, trecho 2 de 2 e Calça costas · lateral, trecho 2 de 2, só na altura do joelho");
    expect(a!.at).toHaveLength(2);
  });

  it("trecho e, depois, outros ajustes na mesma parte: os segmentos já têm outro número", () => {
    const list = expectSame(pants, [
      () => ({ edges: legs, mm: -10, at: all(legs, 0.5), place: "do joelho" }),
      (now) => ({ edges: edgesNamed(now, "· barra"), mm: 30 }),
      (now) => ({ edges: edgesNamed(now, "· lateral"), mm: 5 }),
    ]);
    expect(list).toHaveLength(3);
    // Dividida, a lateral tem mais segmentos que no molde salvo.
    expect(list[2]!.edges.length).toBeGreaterThan(sides.length);
    expect(list[2]!.edges).not.toEqual(sides);
    // Na outra ordem, o molde seria outro (ou nem se aplicaria).
    const swapped = replayAdjustments(pants, [list[2]!, list[0]!, list[1]!]);
    expect(swapped && sameDocument(swapped.doc, replayAdjustments(pants, list)!.doc)).not.toBe(true);
  });

  it("peça lavada: a conta usa o encolhimento do próprio molde", () => {
    const applied = applyShrinkage(pants, { warpPct: 5, weftPct: 3 }, "2026-12-01T10:00:00.000Z") as { doc: PatternDocument };
    const doc = applied.doc;
    expect(doc.shrinkage).toBeDefined();
    const steps = [
      () => ({ edges: sides, mm: 20, washed: doc.shrinkage }),
      () => ({ edges: legs, mm: -10, at: all(legs, 0.5), place: "do joelho", washed: doc.shrinkage }),
      // Com a chave em "Antes de lavar", o valor é do próprio molde.
      (now: PatternDocument) => ({ edges: edgesNamed(now, "· barra"), mm: 30 }),
    ];
    const list = expectSame(doc, steps);
    expect(list.map((a) => !!a.washed)).toEqual([true, true, false]);
    expect(list[0]!.label).toMatch(/, medida da peça lavada$/);
    // O % que veio no pedido não manda.
    const { seen, pending } = preview(doc, steps);
    const forged = pending.adjustments.map((a) => (a.washed ? { ...a, washed: { ...a.washed, warpPct: 40 } } : a));
    expect(sameDocument(replayAdjustments(doc, forged)!.doc, seen)).toBe(true);
    // Sem encolhimento no molde, o pedido não se aplica.
    expect(replayAdjustments(pants, pending.adjustments)).toBeNull();
  });

  it("borda recusada na tela não vai no pedido, e o resto continua igual", () => {
    const crotch = edgesNamed(pants, "· gancho")[0]!;
    const edges = [crotch, ...legs];
    const { seen, pending } = preview(pants, [() => ({ edges, mm: -10, at: all(edges, 0.5), place: "do joelho" })]);
    expect(pending.adjustments[0]!.edges).toEqual(legs);
    expect(pending.adjustments[0]!.at!.map(({ piece, segment }) => ({ piece, segment }))).toEqual(legs);
    expect(sameDocument(replayAdjustments(pants, sent(pending))!.doc, seen)).toBe(true);
  });
});

describe("o que o ajuste é, no pedido", () => {
  const pants = examplePants();
  const action = (name: string, mm: number, doc = pants) => adjustmentAction(doc, { edges: edgesNamed(doc, name), mm });
  const waist = edgesNamed(pants, "· cintura");
  const hem = edgesNamed(pants, "· barra");

  it("barra e cintura alongam para fora e encurtam para dentro; a lateral solta e aperta", () => {
    expect([hem.length, waist.length]).toEqual([2, 2]);
    expect([action("· barra", -20), action("· barra", 20)]).toEqual(["encurtar", "alongar"]);
    expect([action("· cintura", -10), action("· cintura", 10)]).toEqual(["encurtar", "alongar"]);
    expect([action("· lateral", -20), action("· lateral", 20)]).toEqual(["apertar", "soltar"]);
  });

  it("sem regra segura, continua soltar ou apertar: mistura, trecho e borda sem nome", () => {
    expect(adjustmentAction(pants, { edges: [...hem, ...edgesNamed(pants, "· lateral")], mm: -20 })).toBe("apertar");
    expect(adjustmentAction(pants, { edges: hem, mm: -20, at: [{ ...hem[0]!, at: 0.5 }] })).toBe("apertar");
    expect(adjustmentAction(pants, { edges: [{ piece: hem[0]!.piece, segment: 99 }], mm: -20 })).toBe("apertar");
    expect(adjustmentAction(pants, { edges: [], mm: 20 })).toBe("soltar");
  });

  it("vale o nome da borda, não o da parte", () => {
    const doc = { ...pants, pieces: pants.pieces.map((p) => ({ ...p, name: `${p.name} · barra` })) };
    expect(adjustmentAction(doc, { edges: edgesNamed(pants, "· lateral"), mm: -20 })).toBe("apertar");
  });

  it("a barra dividida em trechos continua barra", () => {
    const { piece, segment } = hem[0]!;
    const { doc } = splitSegment(pants, piece, segment, 0.5);
    const parts = edgesNamed(doc, "· barra, trecho").filter((e) => e.piece === piece);
    expect(parts).toHaveLength(2);
    expect(adjustmentAction(doc, { edges: parts, mm: -20 })).toBe("encurtar");
  });
});

describe("sequência que não se aplica", () => {
  const pants = examplePants();
  const [side] = edgesNamed(pants, "· lateral");
  it("recusa inteiro quando uma borda não existe, não se move ou o segundo ajuste depende de um que faltou", () => {
    expect(replayAdjustments(pants, [{ edges: [{ piece: "nada", segment: 0 }], mm: 10 }])).toBeNull();
    expect(replayAdjustments(pants, [{ edges: [{ piece: side!.piece, segment: 99 }], mm: 10 }])).toBeNull();
    const crotch = edgesNamed(pants, "· gancho")[0]!;
    expect(replayAdjustments(pants, [{ edges: [side!], mm: 10 }, { edges: [crotch], mm: 10, at: [{ ...crotch, at: 0.5 }] }])).toBeNull();
    const last = pants.pieces.find((p) => p.id === side!.piece)!.outline.length;
    expect(replayAdjustments(pants, [{ edges: [{ piece: side!.piece, segment: last }], mm: 10 }])).toBeNull();
    expect(replayAdjustments(pants, [])).toBeNull();
  });

  it("lê só o formato combinado", () => {
    const ok = { edges: [side!], mm: 10 };
    expect(readAdjustments([ok])).toEqual([ok]);
    for (const bad of [
      null,
      [],
      Array(31).fill(ok),
      [{ ...ok, mm: 0 }],
      [{ ...ok, mm: 501 }],
      [{ ...ok, mm: Number.NaN }],
      [{ ...ok, edges: [] }],
      [{ ...ok, edges: [side!, side!] }],
      [{ ...ok, edges: [{ piece: "a", segment: 1.5 }] }],
      [{ ...ok, at: [{ piece: "outra", segment: 0, at: 0.5 }] }],
      [{ ...ok, at: [{ ...side!, at: 2 }] }],
      [{ ...ok, place: "x".repeat(41) }],
    ]) {
      expect(readAdjustments(bad)).toBeNull();
    }
  });

  it("o texto cabe no limite do banco sem cortar uma borda no meio", () => {
    const long = { ...pants, pieces: pants.pieces.map((p) => ({ ...p, name: `${p.name} ${"x".repeat(70)}` })) };
    const edges = [...edgesNamed(long, "· lateral"), ...edgesNamed(long, "· barra")];
    const label = replayAdjustments(long, [{ edges, mm: 5 }])!.adjustments[0]!.label;
    expect(label.length).toBeLessThanOrEqual(300);
    expect(label).toMatch(/ e mais \d$/);
  });
});

describe("quando o botão aparece e quando o pedido é bloqueado", () => {
  const request = { id: "r", patternId: "m", patternVersion: 4, adjustments: [{ edges: [{ piece: "a", segment: 0 }], mm: 1 }] };
  const now = { patternId: "m", version: 4, dirty: false };
  it("só na mesma versão do mesmo molde, sem alteração por salvar e com todos os itens em aberto", () => {
    expect(canApplyRequest(request, 1, now)).toBe(true);
    expect(canApplyRequest(request, 1, { ...now, version: 5 })).toBe(false);
    expect(canApplyRequest(request, 1, { ...now, patternId: "plus" })).toBe(false);
    expect(canApplyRequest(request, 1, { ...now, dirty: true })).toBe(false);
    expect(canApplyRequest({ ...request, adjustments: [...request.adjustments, ...request.adjustments] }, 1, now)).toBe(false);
    expect(canApplyRequest(null, 1, now)).toBe(false);
  });
  it("diz o motivo do bloqueio", () => {
    expect(requestBlocked({ product: null, unsaved: false })).toMatch(/não está ligado a um produto/);
    expect(requestBlocked({ product: { sealed: true }, unsaved: false })).toMatch(/Piloto lacrada/);
    expect(requestBlocked({ product: { sealed: false }, unsaved: true })).toMatch(/alterações do editor por salvar/);
    expect(requestBlocked({ product: { sealed: false }, unsaved: false })).toBeNull();
  });
});
