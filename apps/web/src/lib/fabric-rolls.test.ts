import { describe, expect, it } from "vitest";
import { freeRolls, lotSummaries, parseRollMeters, readRollForm, rollLabel, rollStatus, rollWidthWarning } from "./fabric-rolls";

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
    expect(rollWidthWarning({ ...base, widthMm: 1452, chosenRoll: rolls[1]! })).toBeNull();
    expect(rollWidthWarning({ ...base, widthMm: 1500, chosenRoll: null })).toContain("não cabe no rolo mais estreito");
    expect(rollWidthWarning({ ...base, widthText: "145", widthMm: 1450, chosenRoll: null })).toBeNull();
    expect(rollWidthWarning({ ...base, availableRolls: [], widthMm: 1400, chosenRoll: null })).toContain("Poka-Yoke");
    expect(rollWidthWarning({ ...base, widthMm: null, chosenRoll: null })).toBeNull();
  });
});
