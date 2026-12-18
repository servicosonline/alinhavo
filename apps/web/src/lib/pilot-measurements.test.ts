import { describe, expect, it } from "vitest";
import { readPilotForm } from "./pilot-measurements";

const form = (fields: Record<string, string>) => readPilotForm((n) => fields[n] ?? null);

describe("formulário das medidas da piloto (12.11)", () => {
  it("lê cm com vírgula em mm e deixa de fora o que não foi medido", () => {
    expect(form({ pilot_size: "40", pilot_washed: "1", pilot_cintura: "84,5", pilot_quadril: " " })).toEqual({
      pilot: { size: "40", washed: true, values: { cintura: 845 } },
    });
    expect(form({ pilot_size: "40", pilot_washed: "0", pilot_boca: "40" })).toMatchObject({ pilot: { washed: false } });
  });

  it("tudo em branco apaga; campo desconhecido é ignorado", () => {
    expect(form({ pilot_size: "40", pilot_outra: "12" })).toEqual({ pilot: null });
  });

  it("recusa texto, zero, negativo e medida absurda, dizendo qual", () => {
    for (const v of ["abc", "0", "-3", "501"]) {
      expect(form({ pilot_size: "40", pilot_coxa: v })).toEqual({ error: expect.stringContaining("Coxa") });
    }
    expect(form({ pilot_cintura: "84" })).toHaveProperty("error");
  });
});
