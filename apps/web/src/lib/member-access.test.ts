import { describe, expect, it } from "vitest";
import { accessDiff, readAccess, roleCan } from "./member-access";

describe("acessos por pessoa", () => {
  it("desligar um acesso desliga o que depende dele", () => {
    expect(roleCan("modelista", { colecao: false }, "producao")).toBe(false);
    expect(accessDiff("modelista", { colecao: false })).toEqual({ colecao: false, producao: false });
    expect(roleCan("estilista", { producao: false, pagamentos: true }, "pagamentos")).toBe(false);
  });

  it("o papel vence a diferença no mínimo e no bloqueado", () => {
    expect(roleCan("modelista", { moldes: false }, "moldes")).toBe(true);
    expect(roleCan("estilista", { moldes: true }, "moldes")).toBe(false);
    expect(accessDiff("leitura", { colecao: true, encaixe: true })).toEqual({});
    expect(accessDiff("admin", { encaixe: false })).toEqual({});
  });

  it("só guarda o que foge do padrão", () => {
    expect(accessDiff("modelista", { encaixe: true, pagamentos: false })).toEqual({});
    expect(accessDiff("estilista", { encaixe: true, producao: true })).toEqual({ encaixe: true });
  });

  it("lê o banco sem confiar no formato", () => {
    expect(readAccess({ encaixe: false, producao: "sim", outro: true })).toEqual({ encaixe: false });
    expect(readAccess(null)).toEqual({});
    expect(readAccess([true])).toEqual({});
  });
});
