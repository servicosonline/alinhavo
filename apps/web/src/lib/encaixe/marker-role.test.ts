import { buildTechPack } from "@alinhavo/export/tech-pack";
import { buildMarkerLayout, nest } from "@alinhavo/nesting";
import { describe, expect, it } from "vitest";
import { exampleDocument } from "../examples";
import { orderProductOptions } from "../production";
import { checkMarkerInput } from "./marker";
import { isMainFabricMarker, lastMainFabricMarker, markerRoleLabel } from "./marker-role";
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
    const [o] = orderProductOptions([{ id: "p", name: "Saia", reference: null, sealed_at: null, sourcing_mode: "propria" }], [], [...others, principal]);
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
