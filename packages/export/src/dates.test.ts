import { describe, expect, it } from "vitest";
import { brDay, brDayOf } from "./dates";

describe("datas dos documentos", () => {
  it("dia sem hora: só reordena, sem fuso", () => {
    expect(brDay("2026-12-18")).toBe("18/12/2026");
    expect(brDay("2026-01-01")).toBe("01/01/2026");
    expect(brDay(null)).toBe("");
    expect(brDay("a combinar")).toBe("a combinar");
  });

  it("instante: o dia em Brasília, também depois das 21 h", () => {
    expect(brDayOf("2026-12-19T01:30:00Z")).toBe("18/12/2026"); // 22h30 de 18/12
    expect(brDayOf("2026-12-18T15:00:00Z")).toBe("18/12/2026");
    expect(brDayOf("2026-12-19T03:00:00Z")).toBe("19/12/2026"); // meia-noite em Brasília
    expect(brDayOf("lixo")).toBe("");
    expect(brDayOf(undefined)).toBe("");
  });
});
