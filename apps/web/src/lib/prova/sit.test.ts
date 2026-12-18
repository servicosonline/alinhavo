import type { SitReading } from "@alinhavo/cloth";
import { describe, expect, it } from "vitest";
import { crotchDropText, sitCrotchReminder, sitNoteFrom, sitVerdict } from "./sit";

const reading = (hip: number, over: SitReading["over"], sits: SitReading["sits"], pressure = 0): SitReading => ({
  rows: [{ region: "quadril", garment: 987 + hip, body: 987, ease: hip, pressure }],
  sits,
  over,
  near: [],
});

describe("folga sentada em palavras", () => {
  it("diz se senta, se senta justa ou onde falta", () => {
    expect(sitVerdict(reading(40, [], true))!.title).toBe("Senta no quadril.");
    expect(sitVerdict(reading(-20, [], true, 0.7))!.title).toBe("Senta no quadril, justa.");
    expect(sitVerdict({ ...reading(10, [], true), near: ["quadril"] })!.title).toBe("No limite no quadril: confira na piloto.");
    expect(sitVerdict(reading(-120, ["quadril", "coxa"], false, 4))!.title).toBe("Não senta: falta volta no quadril e na coxa.");
    expect(sitVerdict({ rows: [], sits: null, over: [], near: [] })).toBeNull();
  });

  it("a nota da prova virtual leva as folgas e o veredito", () => {
    expect(sitNoteFrom(reading(-120, ["quadril"], false, 4))).toBe("Folga sentada (pelo molde): Quadril −12 cm. Não senta: falta volta no quadril.");
    expect(sitNoteFrom(null)).toBe("");
  });

  it("lembra de conferir o gancho só na roupa com perna", () => {
    const skirt = reading(40, [], true);
    expect(sitCrotchReminder(skirt)).toBe("");
    const pants = { ...skirt, rows: [...skirt.rows, { region: "coxa" as const, garment: 600, body: 443, ease: 157, pressure: 0 }] };
    expect(sitCrotchReminder(pants)).toMatch(/^Gancho: não avaliado sentada/);
  });

  it("a altura do gancho", () => {
    expect(crotchDropText(43)).toBe("4,3 cm abaixo do gancho do corpo");
    expect(crotchDropText(-12)).toBe("1,2 cm acima do gancho do corpo");
    expect(crotchDropText(3)).toBe("na altura do gancho do corpo");
  });
});
