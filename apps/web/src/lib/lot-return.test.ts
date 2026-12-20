import { describe, expect, it } from "vitest";
import { readReturnBySize, readReturnForm, returnBySizeText, returnField, returnLimits, sizesText } from "./lot-return";

const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};

describe("retorno por tamanho (Fase 13.8)", () => {
  it("lê do banco na ordem da grade, com tolerância; sem a divisão, null", () => {
    expect(readReturnBySize(null)).toBeNull();
    expect(readReturnBySize([])).toBeNull();
    expect(readReturnBySize({})).toEqual({});
    const r = readReturnBySize({ G: { first: 1 }, M: { first: "2", second: -1, lost: 1.9 }, P: 3 })!;
    expect(Object.keys(r)).toEqual(["M", "G"]);
    expect(r.M).toEqual({ first: 2, second: 0, lost: 1 });
  });

  it("lê o formulário por tamanho e soma os totais", () => {
    const fd = form({ [returnField("first", "P")]: "28", [returnField("second", "P")]: "2", [returnField("lost", "P")]: "", [returnField("first", "GG/EG")]: "5", first: "99" });
    expect(readReturnForm(fd)).toEqual({
      bySize: { P: { first: 28, second: 2, lost: 0 }, "GG/EG": { first: 5, second: 0, lost: 0 } },
      totals: { first: 33, second: 2, lost: 0 },
    });
    expect(readReturnForm(form({ [returnField("first", "M")]: "1,5" }))).toEqual({ error: "Use números inteiros no tamanho M." });
  });

  it("romaneio de antes: só os totais", () => {
    expect(readReturnForm(form({ first: "25", second: "2" }))).toEqual({ bySize: null, totals: { first: 25, second: 2, lost: 0 } });
    expect(readReturnForm(form({ first: "-1" }))).toEqual({ error: "Use números inteiros em 1ª, 2ª e extravio." });
  });

  it("limite de cada tamanho: o recebido; sem confirmação, o enviado", () => {
    expect(returnLimits({ P: 10, M: 20, G: 0 }, null)).toEqual({ P: 10, M: 20 });
    expect(returnLimits({ P: 10, M: 20 }, { P: 0, M: 19 })).toEqual({ P: 0, M: 19 });
  });

  it("textos", () => {
    expect(returnBySizeText({ M: { first: 55, second: 3, lost: 1 }, P: { first: 28, second: 0, lost: 0 }, G: { first: 0, second: 0, lost: 0 } })).toBe(
      "P 28 de 1ª · M 55 de 1ª, 3 de 2ª, 1 extraviada",
    );
    expect(sizesText({ G: 2, M: 1 })).toBe("M 1, G 2");
    expect(sizesText(null)).toBe("");
  });
});
