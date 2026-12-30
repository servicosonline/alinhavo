import { describe, expect, it, vi } from "vitest";
import { joinPatternSizes, loadPatternSizes } from "./pattern-sizes";

const a = { id: "a", current_version: 3, block_of: null };
const plus = { id: "b", current_version: 1, block_of: "a" };

describe("tamanhos do molde", () => {
  it("junta os dois blocos, o regular antes, por qualquer um dos dois", () => {
    const versions = [
      { pattern_id: "b", sizes: ["46", "48"] },
      { pattern_id: "a", sizes: ["42", "44"] },
    ];
    const r = joinPatternSizes(["a", "b"], [plus, a], versions);
    expect(r.sizes.get("a")).toEqual(["42", "44", "46", "48"]);
    expect(r.sizes.get("b")).toEqual(["42", "44", "46", "48"]);
  });

  it("versão que não veio, ou com lista estranha, fica marcada em vez de sumir", () => {
    expect([...joinPatternSizes(["a"], [a], []).unread]).toEqual(["a"]);
    expect([...joinPatternSizes(["a"], [a], [{ pattern_id: "a", sizes: ["P", 3] }]).unread]).toEqual(["a"]);
    // Só metade da grade também não serve.
    expect([...joinPatternSizes(["a"], [a, plus], [{ pattern_id: "a", sizes: ["P"] }]).unread]).toEqual(["a"]);
  });

  it("molde ainda sem versão não tem grade, e isso não é falha", () => {
    const r = joinPatternSizes(["a"], [{ ...a, current_version: 0 }], []);
    expect(r.sizes.size + r.unread.size).toBe(0);
  });

  it("não consulta sem molde e divide a consulta grande", async () => {
    const or = vi.fn(async () => ({ data: [], error: null }));
    const supabase = { from: () => ({ select: () => ({ eq: () => ({ or }) }) }) } as unknown as Parameters<typeof loadPatternSizes>[0];
    await loadPatternSizes(supabase, "org", [], []);
    expect(or).not.toHaveBeenCalled();
    const many = Array.from({ length: 120 }, (_, i) => ({ id: `m${i}`, current_version: 1, block_of: null }));
    const r = await loadPatternSizes(supabase, "org", many.map((m) => m.id), many);
    expect(or).toHaveBeenCalledTimes(3);
    expect(r.unread.size).toBe(120);
  });
});
