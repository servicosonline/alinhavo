import { describe, expect, it } from "vitest";
import { orderGrade, orderProductOptions } from "./production";
import { repeatDraft } from "./repeat-order";

const grade = ["36", "38", "40"];
const row = { id: "p", name: "Calça", reference: "REF 1", status: "producao", sealed_at: "2026-12-01T00:00:00Z" as string | null, sourcing_mode: "propria" as const };
const product = (over: Partial<typeof row> = {}, sizes: string[] | null = grade) =>
  orderProductOptions(
    [{ ...row, ...over }],
    [{ id: "azul", product_id: "p", name: "Azul", quantities: { "36": 1 } }],
    [{ id: "r9", product_id: "p", number: 9, demand: { "36": 1 }, fabric_role: null }],
    () => ({ sizes, unread: sizes === null }),
  )[0]!;
const order = { number: 12, colorway_id: "azul" as string | null, colorway_name: "Azul" as string | null, marker_id: "r3" as string | null, quantities: { "38": 20, "36": 10 } };
const marker = { number: 3, pattern_id: "m", pattern_version: 2, block_pattern_id: null as string | null, block_version: null as number | null };
const pattern = { id: "m", current_version: 2 };
const draft = (over: Partial<Parameters<typeof repeatDraft>[0]> = {}) => repeatDraft({ order, product: product(), marker, pattern, block: null, ...over });

describe("Repetir OP (Fase 20.3)", () => {
  it("nada mudou: cor, risco e grade da OP, sem aviso", () => {
    expect(draft()).toEqual({ orderNumber: 12, colorwayId: "azul", markerId: "r3", quantities: { "36": 10, "38": 20 }, notices: [] });
  });

  it("cor apagada: avisa pelo nome e não escolhe outra; OP que nunca teve cor não avisa", () => {
    const d = draft({ order: { ...order, colorway_id: null, colorway_name: "Verde" } });
    expect(d.colorwayId).toBe("");
    expect(d.notices).toEqual([expect.stringContaining('A cor "Verde" foi apagada')]);
    expect(draft({ order: { ...order, colorway_id: null, colorway_name: null } }).notices).toEqual([]);
  });

  it("risco apagado: fica sem risco, não o mais novo", () => {
    const d = draft({ order: { ...order, marker_id: null }, marker: null });
    expect(d.markerId).toBe("");
    expect(d.notices).toEqual([expect.stringContaining("A OP nº 12 está sem risco")]);
  });

  it("risco de versão antiga, de outro molde ou com o outro bloco mudado: fica o da OP, com o aviso", () => {
    const old = draft({ pattern: { id: "m", current_version: 4 } });
    expect(old.markerId).toBe("r3");
    expect(old.notices).toEqual([expect.stringContaining("é da versão 2 do molde, e a atual é a 4")]);
    expect(draft({ pattern: { id: "outro", current_version: 2 } }).notices).toEqual([expect.stringContaining("outro molde")]);
    const blocks = { marker: { ...marker, block_pattern_id: "b", block_version: 1 } };
    expect(draft({ ...blocks, block: { id: "b", current_version: 1 } }).notices).toEqual([]);
    expect(draft({ ...blocks, block: { id: "b", current_version: 2 } }).notices).toEqual([expect.stringContaining("outro bloco")]);
  });

  it("tamanho que saiu da grade: avisa e as peças continuam no formulário", () => {
    const d = draft({ order: { ...order, quantities: { "36": 10, "48": 4 } } });
    expect(d.notices).toEqual([expect.stringContaining("O tamanho 48 não está na grade atual do molde. As peças dele (4)")]);
    expect(orderGrade(product().sizes, d.quantities)).toEqual(["36", "38", "40", "48"]);
  });

  it("sem conseguir ler o molde, não afirma que um tamanho saiu", () => {
    expect(draft({ product: product({}, null), order: { ...order, quantities: { "48": 4 } } }).notices).toEqual([]);
  });

  it("sem a piloto lacrada, repetir também pede o motivo", () => {
    expect(product({ sealed_at: null }).gate.needsReason).toBe(true);
  });
});
