import { describe, expect, it } from "vitest";
import type { ShrinkageRecord } from "@alinhavo/geometry";
import {
  fieldsMatchFabric,
  parseShrinkageFields,
  shrinkageAppliedText,
  shrinkageDefaults,
  shrinkageWarnings,
  type EditorFabric,
} from "./shrinkage";

const denim: EditorFabric = { id: "t1", name: "Denim 12 oz", warpPct: 3, weftPct: 5 };
const aplicado: ShrinkageRecord = { warpPct: 3, weftPct: 5, fabricId: "t1", appliedAt: "2026-12-17T12:00:00.000Z" };

describe("encolhimento no editor", () => {
  it("mostra o que foi aplicado, com o nome do tecido só quando ainda é o do produto", () => {
    expect(shrinkageAppliedText(aplicado, denim)).toBe("Encolhimento aplicado: urdume 3%, trama 5% (Denim 12 oz)");
    expect(shrinkageAppliedText(aplicado, { ...denim, id: "t2", name: "Sarja" })).toContain("não está mais ligado");
    expect(shrinkageAppliedText({ ...aplicado, fabricId: undefined, warpPct: 2.5 }, denim)).toBe(
      "Encolhimento aplicado: urdume 2,5%, trama 5% (digitado à mão)",
    );
  });

  it("não avisa quando tecido e % batem", () => {
    expect(shrinkageWarnings(aplicado, denim)).toEqual([]);
  });

  it("avisa quando o tecido do produto mudou", () => {
    const w = shrinkageWarnings(aplicado, { id: "t2", name: "Sarja", warpPct: 3, weftPct: 5 });
    expect(w).toHaveLength(1);
    expect(w[0]).toMatch(/tecido do produto mudou.*Sarja/);
  });

  it("avisa quando o % do mesmo tecido mudou", () => {
    const w = shrinkageWarnings(aplicado, { ...denim, weftPct: 6 });
    expect(w).toEqual(["O encolhimento do tecido mudou depois de aplicar (agora: urdume 3%, trama 6%). Desfaça e aplique de novo."]);
  });

  it("avisa quando o produto ficou sem o tecido", () => {
    expect(shrinkageWarnings(aplicado, null)[0]).toMatch(/não tem mais o tecido/);
  });

  it("aplicado à mão: avisa só se o tecido do produto tem outro %", () => {
    const mao = { ...aplicado, fabricId: undefined };
    expect(shrinkageWarnings(mao, denim)).toEqual([]);
    expect(shrinkageWarnings(mao, { ...denim, warpPct: 4 })[0]).toMatch(/diferente do aplicado/);
    expect(shrinkageWarnings(mao, null)).toEqual([]);
  });

  it("sem encolhimento: tecido sem % fica a confirmar", () => {
    expect(shrinkageWarnings(undefined, { ...denim, weftPct: null })[0]).toMatch(/a confirmar/);
    expect(shrinkageWarnings(undefined, denim)).toEqual([]);
    expect(shrinkageWarnings(undefined, null)).toEqual([]);
  });

  it("campos começam no % do tecido", () => {
    expect(shrinkageDefaults(denim)).toEqual({ warp: "3", weft: "5" });
    expect(shrinkageDefaults({ ...denim, warpPct: 2.5, weftPct: null })).toEqual({ warp: "2,5", weft: "" });
    expect(shrinkageDefaults(null)).toEqual({ warp: "", weft: "" });
  });

  it("lê os campos com vírgula e recusa fora da faixa", () => {
    expect(parseShrinkageFields("2,5", "")).toEqual({ warpPct: 2.5, weftPct: 0 });
    expect(parseShrinkageFields("", "")).toHaveProperty("error");
    expect(parseShrinkageFields("60", "1")).toHaveProperty("error");
    expect(parseShrinkageFields("abc", "1")).toHaveProperty("error");
  });

  it("o registro só guarda o tecido quando os campos são o % dele", () => {
    expect(fieldsMatchFabric(denim, 3, 5)).toBe(true);
    expect(fieldsMatchFabric(denim, 3, 4)).toBe(false);
    expect(fieldsMatchFabric({ ...denim, warpPct: null }, 3, 5)).toBe(false);
    expect(fieldsMatchFabric(null, 3, 5)).toBe(false);
  });
});
