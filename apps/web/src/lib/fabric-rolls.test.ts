import { describe, expect, it } from "vitest";
import {
  freeRolls,
  lotSummaries,
  parseRollMeters,
  readNarrowRollOverride,
  readRollForm,
  renestWidths,
  requiredWidthMm,
  rollFits,
  rollLabel,
  rollStatus,
  rollWidthWarning,
  widthParam,
} from "./fabric-rolls";

const rolls = [
  { id: "a", lot_code: "P-0425", width_mm: 1480, meters: 50 },
  { id: "b", lot_code: "P-0425", width_mm: 1450, meters: "48.5" },
  { id: "c", lot_code: "P-0425", width_mm: 1500, meters: 52 },
  { id: "d", lot_code: "P-0510", width_mm: 1500, meters: 0 },
];

describe("estoque de rolos", () => {
  it("situação pelos fatos", () => {
    expect(rollStatus(10, true)).toBe("reservado");
    expect(rollStatus("0.00", false)).toBe("usado");
    expect(rollStatus(3, false)).toBe("disponivel");
  });

  it("total por partida, sem contar o reservado como livre", () => {
    expect(lotSummaries(rolls, new Set(["a"]))).toEqual([
      { lot: "P-0425", rolls: 3, meters: 150.5, available: 100.5, minWidthMm: 1450, maxWidthMm: 1500 },
      { lot: "P-0510", rolls: 1, meters: 0, available: 0, minWidthMm: 1500, maxWidthMm: 1500 },
    ]);
  });

  it("rolos livres do mais estreito ao mais largo", () => {
    expect(freeRolls(rolls, new Set(["c"])).map((r) => r.id)).toEqual(["b", "a"]);
  });

  it("metros e formulário", () => {
    expect(parseRollMeters("31,4")).toBe(31.4);
    expect(parseRollMeters("0")).toBeNull();
    expect(parseRollMeters("1,234")).toBeNull();
    const fd = new FormData();
    fd.set("lot", " P-0425 ");
    fd.set("width", "147,5");
    fd.set("meters", "50");
    expect(readRollForm(fd)).toEqual({ lot_code: "P-0425", width_mm: 1475, initial_meters: 50, color: null, notes: null });
    fd.set("width", "");
    expect(readRollForm(fd)).toHaveProperty("error");
    expect(rollLabel(rolls[1]!)).toBe("P-0425 · 145 cm · 48,5 m");
  });

  it("alerta de largura: pelo rolo escolhido, pelo mais estreito do estoque ou pelo tecido", () => {
    const base = { widthText: "150", availableRolls: freeRolls(rolls, new Set()), fabricWidthMm: 1500 };
    expect(rollWidthWarning({ ...base, widthMm: 1500, chosenRoll: rolls[1]! })).toContain("O rolo P-0425 tem 145 cm");
    // Mais largo, até 5 mm é o mesmo rolo medido de novo; mais estreito não tem tolerância (a reserva na OP também não).
    expect(rollWidthWarning({ ...base, widthMm: 1446, chosenRoll: rolls[1]! })).toBeNull();
    expect(rollWidthWarning({ ...base, widthMm: 1451, chosenRoll: rolls[1]! })).not.toBeNull();
    expect(rollWidthWarning({ ...base, widthMm: 1451, chosenRoll: null })).not.toBeNull();
    expect(rollWidthWarning({ ...base, widthMm: 1500, chosenRoll: null })).toContain("não cabe no rolo mais estreito");
    expect(rollWidthWarning({ ...base, widthText: "145", widthMm: 1450, chosenRoll: null })).toBeNull();
    expect(rollWidthWarning({ ...base, availableRolls: [], widthMm: 1400, chosenRoll: null })).toContain("Confira a largura ourela a ourela");
    expect(rollWidthWarning({ ...base, widthMm: null, chosenRoll: null })).toBeNull();
  });
});

describe("rolo estreito (Fase 13.5)", () => {
  const marker = { width_mm: 1500, used_width_mm: 1468, fabric_role: null };
  it("vale a largura ocupada; no risco antigo, a nominal; o de forro não diz nada do rolo", () => {
    expect(requiredWidthMm(marker)).toBe(1468);
    expect(requiredWidthMm({ ...marker, used_width_mm: null })).toBe(1500);
    expect(requiredWidthMm({ ...marker, fabric_role: "all" })).toBe(1468);
    expect(requiredWidthMm({ ...marker, fabric_role: "forro" })).toBeNull();
    expect(requiredWidthMm(null)).toBeNull();
  });
  it("sem tolerância, e as larguras para refazer o encaixe sem repetir", () => {
    expect(rollFits({ width_mm: 1468 }, 1468)).toBe(true);
    expect(rollFits({ width_mm: 1467 }, 1468)).toBe(false);
    expect(rollFits({ width_mm: 900 }, null)).toBe(true);
    expect(renestWidths(rolls, 1490)).toEqual([1480, 1450]);
    expect(renestWidths([{ width_mm: 1470 }, { width_mm: 1470 }], 1500)).toEqual([1470]);
    expect(renestWidths(rolls, null)).toEqual([]);
  });
  it("a largura do endereço só entra na faixa do encaixe", () => {
    expect(widthParam("1470")).toBe(1470);
    for (const bad of ["147,5", "99", "5001", "abc", undefined, ["1470"]]) expect(widthParam(bad)).toBeNull();
  });
  it("lê a exceção gravada pelo banco e aguenta detalhe faltando", () => {
    expect(readNarrowRollOverride({ numero: 3, partida: "P-7", rolo_mm: 1470, risco: 2, risco_mm: 1500, metros: 12.5 })).toEqual({
      orderNumber: 3,
      lot: "P-7",
      rollMm: 1470,
      markerNumber: 2,
      requiredMm: 1500,
      meters: 12.5,
    });
    expect(readNarrowRollOverride(null).lot).toBeNull();
  });
});
