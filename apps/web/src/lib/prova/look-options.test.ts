import { describe, expect, it } from "vitest";
import { examplePants, exampleTop } from "../examples";
import { currentVersionsFilter, LOOK_OPTIONS_MAX, lookFabrics, lookOptionsFrom, lookPatterns } from "./look-options";
import { lookGroups } from "./look";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";

describe("lookOptionsFrom", () => {
  it("cada molde na versão atual, na ordem dos moldes", () => {
    const options = lookOptionsFrom(
      [
        { id: B, name: "Top", current_version: 2 },
        { id: A, name: "Calça", current_version: 1 },
      ],
      [
        { pattern_id: A, number: 1, document: examplePants() },
        { pattern_id: B, number: 1, document: examplePants() }, // versão antiga: não conta
        { pattern_id: B, number: 2, document: exampleTop() },
      ],
    );
    expect(options.map((o) => o.name)).toEqual(["Top", "Calça"]);
    expect(options[0]!.doc.pieces.map((p) => p.id)).toEqual(exampleTop().pieces.map((p) => p.id));
  });

  it("deixa de fora molde sem a versão atual ou com documento que não lê", () => {
    const options = lookOptionsFrom(
      [
        { id: A, name: "Sem versão", current_version: 3 },
        { id: B, name: "Quebrado", current_version: 1 },
        { id: C, name: "Bom", current_version: 1 },
      ],
      [
        { pattern_id: A, number: 1, document: examplePants() },
        { pattern_id: B, number: 1, document: { schema: 99, lixo: true } },
        { pattern_id: C, number: 1, document: examplePants() },
      ],
    );
    expect(options.map((o) => o.name)).toEqual(["Bom"]);
  });
});

describe("currentVersionsFilter", () => {
  it("uma condição por molde, com a versão atual", () => {
    expect(
      currentVersionsFilter([
        { id: A, current_version: 2 },
        { id: B, current_version: 1 },
      ]),
    ).toBe(`and(pattern_id.eq.${A},number.eq.2),and(pattern_id.eq.${B},number.eq.1)`);
  });
});

describe("lookPatterns (o look da coleção primeiro)", () => {
  const p = (id: string) => ({ id, name: id, current_version: 1 });
  const recent = Array.from({ length: LOOK_OPTIONS_MAX }, (_, i) => p(`r${i}`));

  it("os da coleção vêm antes, marcados com o nome dela, e não se repetem", () => {
    const out = lookPatterns({ name: "Verão 2027", patterns: [p("saia"), p("r3")] }, recent);
    expect(out.slice(0, 2).map((x) => [x.id, x.group])).toEqual([
      ["saia", "Verão 2027"],
      ["r3", "Verão 2027"],
    ]);
    expect(out.filter((x) => x.id === "r3")).toHaveLength(1);
    expect(out).toHaveLength(LOOK_OPTIONS_MAX);
  });

  it("o limite nunca tira um molde da coleção, e sem coleção fica como era", () => {
    const many = Array.from({ length: LOOK_OPTIONS_MAX + 3 }, (_, i) => p(`c${i}`));
    const out = lookPatterns({ name: "Verão 2027", patterns: many }, recent);
    expect(out).toHaveLength(LOOK_OPTIONS_MAX + 3);
    expect(out.every((x) => x.group === "Verão 2027")).toBe(true);
    expect(lookPatterns(null, recent)).toEqual(recent);
  });

  it("no seletor: a coleção num grupo e os outros moldes noutro", () => {
    const doc = examplePants();
    const groups = lookGroups([
      { id: "a", name: "Saia midi", doc, group: "Verão 2027" },
      { id: "b", name: "Top", doc },
    ]);
    expect(groups.map((g) => [g.label, g.options.map((o) => o.id)])).toEqual([
      ["Coleção Verão 2027", ["a"]],
      ["Outros moldes", ["b"]],
    ]);
    expect(lookGroups([{ id: "b", name: "Top", doc }])).toEqual([{ label: null, options: [{ id: "b", name: "Top", doc }] }]);
  });
});

describe("lookFabrics", () => {
  it("o tecido do produto de cada molde, pelo preset do cadastro; sem produto ou sem tecido, nada", () => {
    const fabrics = [
      { id: "f-jeans", preset: "jeans" as const },
      { id: "f-linho", preset: "linho" as const },
    ];
    const got = lookFabrics(
      [
        { pattern_id: A, fabric_id: "f-jeans" },
        { pattern_id: B, fabric_id: null },
        { pattern_id: null, fabric_id: "f-linho" },
        { pattern_id: C, fabric_id: "sumiu" },
      ],
      fabrics,
    );
    expect([...got]).toEqual([[A, "jeans"]]);
    const options = lookOptionsFrom([{ id: A, name: "Calça", current_version: 1, fabric: got.get(A) }], [{ pattern_id: A, number: 1, document: examplePants() }]);
    expect(options[0]!.fabric).toBe("jeans");
  });
});
