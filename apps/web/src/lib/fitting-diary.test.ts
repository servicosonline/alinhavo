import { describe, expect, it } from "vitest";
import { diaryAdjustments, fittingStatusText, provenText } from "./fitting-diary";

const base = { status: "aberto", resolved_version: null, check_result: null, decline_reason: null } as const;

describe("ajustes no diário", () => {
  it("diz a situação por extenso", () => {
    expect(fittingStatusText(base)).toBe("Em aberto");
    expect(fittingStatusText({ ...base, status: "feito", resolved_version: 7 })).toBe("Feito na versão 7, falta conferir");
    expect(fittingStatusText({ ...base, status: "feito", resolved_version: 7, check_result: "ainda_nao" })).toBe("Feito na versão 7, ainda não resolveu");
    expect(fittingStatusText({ ...base, status: "nao_feito", decline_reason: "sem margem" })).toBe("Não vai ser feito: sem margem");
  });

  it("junta por prova, na ordem anotada; prova sem envio não aparece", () => {
    const request = { id: "f1", fitting_id: "f1", created_at: "2026-12-30T10:00:00Z", pattern_version: 6, pilot_washed: null };
    const item = (position: number, status: string) => ({
      ...base,
      status,
      id: `i${position}`,
      request_id: "f1",
      position,
      region: "quadril",
      side: "ambos",
      label: null,
      action: "soltar",
      mm: 20,
      measure: "volta",
      note: null,
      photo: null,
      photo_x: null,
      photo_y: null,
    });
    const { byFitting: out, loose } = diaryAdjustments([request] as never, [item(2, "aberto"), item(1, "cancelado")] as never);
    expect(Object.keys(out)).toEqual(["f1"]);
    expect(loose).toEqual([]);
    expect(out.f1!.version).toBe(6);
    expect(out.f1!.items.map((i) => [i.id, i.status])).toEqual([
      ["i1", "Cancelado"],
      ["i2", "Em aberto"],
    ]);
  });

  it("a versão provada: a da prova, senão a do envio dela; prova antiga sem nenhuma das duas não diz nada", () => {
    expect(provenText({ version: 3, washed: false }, undefined)).toBe("Molde na versão 3 · piloto sem lavar");
    expect(provenText({ version: null, washed: null }, { version: 2, washed: true })).toBe("Molde na versão 2 · piloto lavada");
    expect(provenText({ version: null, washed: null }, undefined)).toBe("");
    expect(provenText(undefined, undefined)).toBe("");
  });
});
