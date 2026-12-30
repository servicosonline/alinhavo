import { describe, expect, it } from "vitest";
import { adjustmentNote, adjustmentVersionText, itemsChangedError, noteWithAdjustments, openCountByPattern, readResolvedIds, resolvedArgs } from "./fitting-adjustments";

const item = { region: "quadril", side: "ambos", label: null, action: "soltar", mm: 20, measure: "volta" } as const;

describe("adjustmentNote", () => {
  it("escreve os ajustes por extenso", () => {
    expect(adjustmentNote([item])).toBe("Ajustes da prova: Quadril, frente e costas: soltar 2 cm na volta");
    expect(adjustmentNote([])).toBe("");
  });

  it("corta por ajuste inteiro e diz quantos ficaram de fora", () => {
    const note = adjustmentNote(Array(30).fill(item));
    expect(note.length).toBeLessThanOrEqual(500);
    expect(note).toMatch(/na volta; e mais \d+$/);
  });

  it("soma à nota da Prova 3D sem passar do limite", () => {
    expect(noteWithAdjustments("Prova: barra +2 cm", [item])).toBe(
      "Prova: barra +2 cm · Ajustes da prova: Quadril, frente e costas: soltar 2 cm na volta",
    );
    expect(noteWithAdjustments("Prova: barra +2 cm", [])).toBe("Prova: barra +2 cm");
    expect(noteWithAdjustments("x".repeat(500), [item])).toBe("x".repeat(500));
  });
});

describe("adjustmentVersionText", () => {
  it("avisa só quando o pedido é de uma versão anterior deste molde", () => {
    expect(adjustmentVersionText({ patternId: "a", patternVersion: 4 }, "a", 6)).toEqual({
      text: "Pedido na versão 4; o molde está na 6. Confira se ainda vale.",
      stale: true,
    });
    expect(adjustmentVersionText({ patternId: "a", patternVersion: 6 }, "a", 6)).toBeNull();
    expect(adjustmentVersionText({ patternId: "b", patternVersion: 4 }, "a", 6)).toEqual({
      text: "Pedido no outro bloco do molde, na versão 4.",
      stale: false,
    });
    expect(adjustmentVersionText({ patternId: null, patternVersion: null }, "a", 6)).toBeNull();
  });
});

describe("readResolvedIds", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  it("aceita uuids, sem repetir", () => {
    expect(readResolvedIds([id, id.toUpperCase()])).toEqual([id]);
    expect(readResolvedIds([])).toEqual([]);
  });
  it("recusa o resto", () => {
    expect(readResolvedIds(["x"])).toBeNull();
    expect(readResolvedIds(id)).toBeNull();
    expect(readResolvedIds(Array(201).fill(id))).toBeNull();
  });
});

describe("openCountByPattern", () => {
  const items = [{ product_id: "p1" }, { product_id: "p1" }, { product_id: "p2" }, { product_id: "semMolde" }];

  it("conta pelo produto ligado, e os dois blocos mostram o mesmo número", () => {
    const counts = openCountByPattern(
      items,
      [
        { id: "p1", pattern_id: "regular" },
        { id: "p2", pattern_id: "outro" },
        { id: "semMolde", pattern_id: null },
      ],
      [
        { id: "regular", block_of: null },
        { id: "plus", block_of: "regular" },
        { id: "outro", block_of: null },
      ],
    );
    expect([counts.get("regular"), counts.get("plus"), counts.get("outro")]).toEqual([2, 2, 1]);
  });
});

describe("salvar marcando ajustes", () => {
  it("manda só os marcados e, sem nenhum, nada a mais", () => {
    expect(resolvedArgs(["a", "b"])).toEqual({ p_resolved_items: ["a", "b"] });
    expect(resolvedArgs([])).toEqual({});
  });

  it("reconhece a recusa por ajuste já respondido", () => {
    const error = { code: "22023", message: "Algum ajuste marcado já foi respondido ou não é deste molde. Recarregue a lista e salve de novo." };
    expect(itemsChangedError(["a"], error)).toBe(error.message);
    expect(itemsChangedError([], error)).toBeNull();
    expect(itemsChangedError(["a"], { code: "40001", message: "conflito" })).toBeNull();
  });
});
