import { describe, expect, it } from "vitest";
import type { PatternDocument } from "@alinhavo/geometry";
import { buildMarkerLayout, nest } from "@alinhavo/nesting";
import { exampleDocument } from "../examples";
import { layoutFromRun, piecesPerGarment, readMarkerInput, type MarkerInput } from "./marker";
import { jobArgs, jobInput, jobNotes, jobStatusText, PROGRESS_EVERY_MS } from "./queue";
import { nestSetup } from "./setup";

describe("fila de encaixes", () => {
  it("descreve o pedido em português", () => {
    expect(jobStatusText({ status: "fila", progress: 0 })).toBe("Na fila");
    expect(jobStatusText({ status: "rodando", progress: 0.404 })).toBe("Encaixando · 40%");
    expect(jobStatusText({ status: "pronto", progress: 1, markerNumber: 3 })).toBe("Pronto · risco nº 3");
    expect(jobStatusText({ status: "erro", progress: 0.2 })).toBe("Erro");
  });

  it("avisa progresso bem antes do prazo de 2 minutos do banco vencer", () => {
    expect(PROGRESS_EVERY_MS * 6).toBeLessThan(120_000);
  });
});

describe("o pedido volta da fila igual ao da tela", () => {
  // A saia com as costas marcadas como forro.
  const saia = exampleDocument("saia");
  const doc: PatternDocument = { ...saia, pieces: saia.pieces.map((p, i) => (i === 1 ? { ...p, fabricRole: "forro" } : p)) };
  const forro = doc.pieces[1]!.id;

  const read = (extra: object) => {
    const r = readMarkerInput(doc.sizes, { demand: { P: "1", M: "2" }, width: "150", gap: "0,2", rotationMode: "two_way", ...extra }, 2);
    if ("error" in r) throw new Error(r.error);
    return r.input;
  };
  /** Ida e volta pela linha de `nest_jobs` (o numeric chega como texto em alguns clientes). */
  const viaQueue = (input: MarkerInput) => {
    const a = jobArgs(input);
    const row = { width_mm: a.p_width_mm, gap_mm: String(a.p_gap_mm) as unknown as number, one_way: a.p_one_way, rotation_mode: a.p_rotation_mode, fabric_role: a.p_fabric_role, demand: a.p_demand };
    return jobInput(doc.sizes, JSON.parse(JSON.stringify(row)));
  };
  const marker = (input: MarkerInput) => {
    const { pieces, links, options } = nestSetup(doc, null, input);
    const result = nest(pieces, options);
    const out = layoutFromRun(pieces, result, input, links);
    if ("error" in out) throw new Error(out.error);
    // A conferência do servidor, com as peças remontadas do pedido.
    expect(buildMarkerLayout(pieces, result.placements, input, { links })).toEqual(out.layout);
    return out.layout;
  };

  it.each([
    ["comum", {}],
    ["forro", { fabricRole: "forro" }],
    ["todas as matérias-primas", { fabricRole: "all" }],
    ["com 90°", { rotationMode: "cross_grain" }],
    ["forro com 90°", { fabricRole: "forro", rotationMode: "cross_grain" }],
    ["tecido com sentido", { rotationMode: "one_way" }],
  ])("%s", (_name, extra) => {
    const input = read(extra);
    const back = viaQueue(input)!;
    expect(back).toEqual(input);
    expect(marker(back)).toEqual(marker(input));
  });

  it("o risco de forro só tem o forro, e o de 90° aceita peça girada", () => {
    const lining = marker(viaQueue(read({ fabricRole: "forro" }))!);
    expect(lining.fabricRole).toBe("forro");
    expect(new Set(lining.pieces.map((p) => p.patternPieceId))).toEqual(new Set([forro]));
    const cross = viaQueue(read({ rotationMode: "cross_grain" }))!;
    expect(marker(cross).rotationMode).toBe("cross_grain");
    expect(nestSetup(doc, null, cross).options.rotationMode).toBe("cross_grain");
  });

  it("recusa pedido com tamanho que o molde não tem", () => {
    expect(viaQueue({ ...read({}), demand: { XXG: 1 } })).toBeNull();
  });

  it("conta só as peças da matéria-prima e diz na lista o que foge do comum", () => {
    const par = [{ cutPair: true as const }, { fabricRole: "forro" as const }];
    expect([piecesPerGarment(par), piecesPerGarment(par, "forro"), piecesPerGarment(par, "all"), piecesPerGarment(par, "entretela")]).toEqual([2, 1, 3, 0]);
    expect(jobNotes({ rotation_mode: "two_way", fabric_role: "principal" })).toEqual([]);
    expect(jobNotes({ rotation_mode: "cross_grain", fabric_role: "forro" })).toEqual(["forro", "com 90°"]);
  });
});
