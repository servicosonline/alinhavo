import { describe, expect, it } from "vitest";
import { isExampleId } from "./examples";
import { baseStartId, baseStartMessage, baseStartValue } from "./pattern-bases";

const ID = "3f2b8c1e-5a4d-4c6b-9e7f-0a1b2c3d4e5f";

describe("começar de uma base", () => {
  it("o valor da opção volta ao id e não se confunde com um exemplo", () => {
    expect(baseStartId(baseStartValue(ID))).toBe(ID);
    expect(isExampleId(baseStartValue(ID))).toBe(false);
    for (const v of ["saia", "vazio", ID, "base:", "base:saia", null, 3]) expect(baseStartId(v)).toBeNull();
  });

  it("a nota diz de qual base e versão", () => {
    expect(baseStartMessage("Calça 5 bolsos", 4)).toBe("Começou da base: Calça 5 bolsos (versão 4)");
  });
});
