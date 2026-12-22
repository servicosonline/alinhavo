import { describe, expect, it } from "vitest";
import { formatDocument, parseDocument, validCnpj, validCpf } from "./document";

describe("CPF e CNPJ", () => {
  it("confere o dígito verificador (os mesmos casos do teste do banco)", () => {
    expect(validCpf("52998224725")).toBe(true);
    expect(validCpf("52998224724")).toBe(false);
    expect(validCpf("11111111111")).toBe(false);
    expect(validCnpj("11222333000181")).toBe(true);
    expect(validCnpj("11222333000182")).toBe(false);
    expect(validCnpj("00000000000000")).toBe(false);
  });

  it("CNPJ com letras: o exemplo da Receita, dígito errado, letra trocada, minúscula e letra no dígito", () => {
    expect(validCnpj("12ABC34501DE35")).toBe(true);
    for (const errado of ["12ABC34501DE34", "12ABD34501DE35", "12abc34501de35", "12ABC34501DE3A", "12ÁBC34501DE35", "12ABC34501DE3"]) {
      expect(validCnpj(errado), errado).toBe(false);
    }
    expect(parseDocument(" 12.abc.345/01de-35 ")).toEqual({ ok: true, value: { type: "cnpj", code: "12ABC34501DE35" } });
    expect(parseDocument("12.ABC.345/01DE-34")).toMatchObject({ ok: false, error: expect.stringContaining("CNPJ") });
    // CPF continua só com números; o rótulo colado junto não atrapalha.
    expect(parseDocument("529.982.247-2A").ok).toBe(false);
    expect(parseDocument("CNPJ: 11.222.333/0001-81")).toMatchObject({ ok: true, value: { code: "11222333000181" } });
  });

  it("lê com ou sem pontuação e diz o que está errado", () => {
    expect(parseDocument("529.982.247-25")).toEqual({ ok: true, value: { type: "cpf", code: "52998224725" } });
    expect(parseDocument("11.222.333/0001-81")).toEqual({ ok: true, value: { type: "cnpj", code: "11222333000181" } });
    expect(parseDocument("  ")).toEqual({ ok: true, value: null });
    expect(parseDocument("123")).toMatchObject({ ok: false });
    expect(parseDocument("529.982.247-24")).toMatchObject({ ok: false, error: expect.stringContaining("CPF") });
  });

  it("formata para a tela", () => {
    expect(formatDocument("52998224725")).toBe("529.982.247-25");
    expect(formatDocument("11222333000181")).toBe("11.222.333/0001-81");
    expect(formatDocument("12ABC34501DE35")).toBe("12.ABC.345/01DE-35");
    expect(formatDocument(null)).toBe("");
  });
});
