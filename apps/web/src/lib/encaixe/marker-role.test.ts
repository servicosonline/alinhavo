import { buildTechPack } from "@alinhavo/export/tech-pack";
import { buildMarkerLayout, nest } from "@alinhavo/nesting";
import { describe, expect, it } from "vitest";
import { exampleDocument } from "../examples";
import { orderProductOptions } from "../production";
import { checkMarkerInput } from "./marker";
import { isMainFabricMarker, lastMainFabricMarker, markerRoleLabel, techPackMarker } from "./marker-role";
import { nestSetup } from "./setup";

const row = (number: number, fabric_role: string | null, efficiency: number, extra = {}) => ({
  id: `m${number}`,
  product_id: "p",
  number,
  fabric_role,
  efficiency,
  pattern_version: 2,
  width_mm: 1500,
  length_mm: 2400,
  demand: { [fabric_role ? "X" : "P"]: 1 },
  ...extra,
});
const at = { version: 2, widthMm: 1500 };
const principal = row(1, null, 0.86);
const others = [row(2, "forro", 0.6), row(3, "contraste", 0.5), row(4, "entretela", 0.4), row(5, "all", 0.7)];

describe("risco do tecido principal", () => {
  it("o risco mais novo de forro, contraste, entretela ou de tudo junto não é escolhido", () => {
    expect(lastMainFabricMarker([...others, principal], at)).toBe(principal);
    expect(lastMainFabricMarker(others, at)).toBeNull();
    expect(lastMainFabricMarker([principal, row(6, null, 0.9), ...others], at)?.number).toBe(6);
    expect(isMainFabricMarker({ fabric_role: "principal" })).toBe(true);
  });

  it("com versão e largura, só serve o risco delas", () => {
    const list = [principal, row(7, null, 0.9, { pattern_version: 1 }), row(8, null, 0.9, { width_mm: 1400 })];
    expect(lastMainFabricMarker(list, at)).toBe(principal);
    expect(lastMainFabricMarker(list)?.number).toBe(8);
  });

  it("na ficha, o risco de outra largura só serve ligado a uma OP que não foi cancelada (Fase 13.5)", () => {
    const de147 = row(2, null, 0.9, { width_mm: 1470 });
    const op = (marker_id: string | null, stage = "corte", number = 4) => ({ marker_id, stage, number });
    expect(techPackMarker([de147, principal], [], at)).toEqual({ marker: principal });
    expect(techPackMarker([de147, principal], [op("m2")], at)).toEqual({ marker: de147, orderNumber: 4 });
    expect(techPackMarker([de147, principal], [op("m2", "cancelada"), op(null)], at)).toEqual({ marker: principal });
    expect(techPackMarker([de147], [op("m2", "pronto", 9), op("m2", "corte", 3)], at)).toEqual({ marker: de147, orderNumber: 9 });
    // Nem pela OP entra o risco de versão antiga do molde ou de forro.
    expect(techPackMarker([row(2, null, 0.9, { width_mm: 1470, pattern_version: 1 }), row(3, "forro", 0.9, { width_mm: 1470 })], [op("m2"), op("m3")], at)).toBeNull();
    // Um risco mais novo na largura do cadastro vale, e não é por causa da OP.
    const novo = row(6, null, 0.9);
    expect(techPackMarker([de147, novo], [op("m2"), op("m6")], at)).toEqual({ marker: novo });
  });

  it("um risco de forro mais novo não muda o consumo da ficha", () => {
    const pack = (list: ReturnType<typeof row>[]) => {
      const m = lastMainFabricMarker(list, at);
      return buildTechPack({
        generatedAt: "2026-12-18T12:00:00.000Z",
        product: { reference: null, name: "Saia", status: "aprovado", collection: null },
        pattern: { name: "Saia", version: 2, document: exampleDocument("saia") },
        fabric: { name: "Linho", composition: null, widthMm: 1500, weightGsm: 200, priceCents: 3000 },
        trims: [],
        marker: m && { number: m.number, widthMm: m.width_mm, lengthMm: m.length_mm, efficiency: m.efficiency },
      });
    };
    const before = pack([principal]);
    expect(before.consumption).toMatchObject({ method: "nesting", efficiency: 0.86 });
    expect(pack([principal, ...others])).toEqual(before);
    expect(pack(others).consumption.method).toBe("area");
  });

  it("o risco salvo leva a matéria-prima no campo que a consulta lê, e o principal não leva", () => {
    const doc = exampleDocument("saia");
    doc.pieces[1] = { ...doc.pieces[1]!, fabricRole: "forro" };
    const roleOf = (fabricRole: string) => {
      const input = checkMarkerInput(doc.sizes, { demand: { [doc.baseSize]: 1 }, widthMm: 1500, gapMm: 0, oneWay: false, fabricRole })!;
      const { pieces, links, options } = nestSetup(doc, null, input);
      return buildMarkerLayout(pieces, nest(pieces, options).placements, input, { links }).fabricRole ?? null;
    };
    expect(["principal", "forro", "all"].map(roleOf)).toEqual([null, "forro", "all"]);
  });

  it("a OP sugere o risco do tecido principal e diz de que é cada um dos outros", () => {
    const [o] = orderProductOptions([{ id: "p", name: "Saia", reference: null, status: "aprovado", sealed_at: null, sourcing_mode: "propria" }], [], [...others, principal]);
    expect(o!.markers.map((m) => [m.number, m.role])).toEqual([
      [1, null],
      [5, "todas as matérias-primas"],
      [4, "entretela"],
      [3, "contraste"],
      [2, "forro"],
    ]);
    expect(o!.sizes).toEqual(["P"]);
    expect(markerRoleLabel(principal)).toBeNull();
  });
});
