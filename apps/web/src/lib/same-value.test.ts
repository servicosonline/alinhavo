import { describe, expect, it } from "vitest";
import { exampleTop } from "./examples";
import { lookSetup, type LookItem, type LookOption } from "./prova/look";
import { fabricOptionsFrom, optionChoice, resolveFabric, type FabricProvaRow } from "./prova/fabric-options";
import { keepSame, sameValue } from "./same-value";

const again = <T,>(v: T): T => structuredClone(v);

describe("sameValue", () => {
  it("compara o conteúdo, sem ligar para a ordem dos campos", () => {
    expect(sameValue({ M: { busto: 920, cintura: 740 } }, { M: { cintura: 740, busto: 920 } })).toBe(true);
    expect(sameValue({ M: { busto: 920 } }, { M: { busto: 921 } })).toBe(false);
  });

  it("campo undefined é campo ausente, e a ordem das listas importa", () => {
    expect(sameValue({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(sameValue([1, 2], [2, 1])).toBe(false);
  });

  it("aceita ausente dos dois lados e diferencia de vazio", () => {
    expect(sameValue(undefined, undefined)).toBe(true);
    expect(sameValue(undefined, {})).toBe(false);
    expect(sameValue(null, undefined)).toBe(false);
  });
});

describe("keepSame", () => {
  it("dados iguais em objeto novo: fica o objeto de antes, e o novo não é comparado de novo", () => {
    const first = { M: { busto: 920 } };
    const fresh = again(first);
    const state = keepSame({ seen: first, kept: first }, fresh);
    expect(state.kept).toBe(first);
    expect(keepSame(state, fresh)).toBe(state);
  });

  it("dado que mudou de verdade passa, e volta a valer como o de antes", () => {
    const first = { M: { busto: 920 } };
    const changed = { M: { busto: 940 } };
    const state = keepSame({ seen: first, kept: first }, changed);
    expect(state.kept).toBe(changed);
    expect(keepSame(state, again(changed)).kept).toBe(changed);
  });
});

describe("o que a Prova recebe depois de a página atualizar", () => {
  const row: FabricProvaRow = { id: "f1", name: "Linho", preset: "linho", weight_gsm: 180, stretch_pct: 3, drape: 3, thickness_mm: 0.4, bending_length_mm: null, texture_cm: null };
  const tuning = (rows: FabricProvaRow[]) => resolveFabric(optionChoice("f1"), fabricOptionsFrom(rows)).tuning;
  const same = <T,>(a: T, b: T) => keepSame({ seen: a, kept: a }, b).kept === a;

  it("o ajuste do tecido só muda se o tecido escolhido mudar", () => {
    expect(same(tuning([row]), tuning([again(row)]))).toBe(true);
    expect(same(tuning([row]), tuning([{ ...row, id: "f0", weight_gsm: 300 }, row]))).toBe(true);
    expect(same(tuning([row]), tuning([{ ...row, weight_gsm: 220 }]))).toBe(false);
  });

  it("as outras roupas do look só mudam se uma delas mudar", () => {
    const main: LookItem[] = [{ key: "main", optionId: "", name: "Este molde", fabric: "linho", main: true }];
    const look: LookItem[] = [...main, { key: "a", optionId: "top", name: "Top", fabric: "viscose", main: false }];
    const top: LookOption = { id: "top", name: "Top", doc: exampleTop() };
    const outra: LookOption = { id: "outra", name: "Outra", doc: exampleTop() };
    const extras = (items: LookItem[], options: LookOption[]) => lookSetup(items, options).extras;
    expect(same(extras(main, [top]), extras(main, [again(top)]))).toBe(true);
    // A lista vem pela última alteração: a ordem muda sem a roupa mudar.
    expect(same(extras(look, [top, outra]), extras(look, [outra, again(top)]))).toBe(true);
    const edited = again(top);
    Object.values(edited.doc.pieces[0]!.points)[0]!.x += 5;
    expect(same(extras(look, [top]), extras(look, [edited]))).toBe(false);
  });
});
