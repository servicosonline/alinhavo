import type { EaseReading } from "@alinhavo/cloth";
import { describe, expect, it } from "vitest";
import { easeChanges, easeSuggestion, parseTargetCm, readTargets } from "./ease";

const joelho = (ease: number): EaseReading => ({
  region: "joelho",
  garment: 340 + ease,
  body: 340,
  ease,
  // Lateral e entrepernas da frente e das costas, uma vez cada numa perna.
  crossings: [
    { edge: 2, count: 1 },
    { edge: 4, count: 1 },
    { edge: 7, count: 1 },
    { edge: 9, count: 1 },
  ],
});

describe("folga desejada e ajuste sugerido", () => {
  it("joelho com 1,2 cm de folga e alvo de 3 cm: alargar 1,8 cm dividido pelas 4 bordas", () => {
    const s = easeSuggestion(joelho(12), 30)!;
    expect(s.delta).toBe(18);
    expect(s.crossings).toBe(4);
    expect(s.mmPerEdge).toBe(4.5);
    expect(s.edges).toEqual([2, 4, 7, 9]);
  });

  it("gancho 14,8 cm curto e alvo de 2 cm: subir a cintura da frente e a das costas 8,4 cm cada (Fase 10.5)", () => {
    const gancho: EaseReading = { region: "gancho", garment: 630, body: 778, ease: -148, crossings: [{ edge: 0, count: 1 }, { edge: 6, count: 1 }] };
    const s = easeSuggestion(gancho, 20)!;
    expect(s.delta).toBe(168);
    expect(s.crossings).toBe(2);
    expect(s.mmPerEdge).toBe(84);
    expect(s.edges).toEqual([0, 6]);
  });

  it("diz onde cada borda atravessa (só um lugar por borda), para mover só aquele trecho (Fase 10.5)", () => {
    const r: EaseReading = {
      ...joelho(12),
      crossings: [
        { edge: 2, count: 1, at: [0.42] },
        // Metade espelhada e a desenhada no mesmo lugar: vale a média.
        { edge: 4, count: 2, at: [0.6, 0.62] },
        // Em lugares diferentes: sem lugar só.
        { edge: 7, count: 2, at: [0.2, 0.7] },
        // Sem a posição (bordas da cintura, no gancho).
        { edge: 9, count: 1 },
      ],
    };
    expect(easeSuggestion(r, 30)!.at).toEqual([0.42, 0.61, null, null]);
  });

  it("folga maior que a desejada sugere estreitar (negativo)", () => {
    expect(easeSuggestion(joelho(60), 30)!.mmPerEdge).toBe(-7.5);
  });

  it("sem alvo, perto do alvo ou sem borda que atravesse, não sugere", () => {
    expect(easeSuggestion(joelho(12), undefined)).toBeNull();
    expect(easeSuggestion(joelho(29), 30)).toBeNull();
    expect(easeSuggestion({ ...joelho(0), crossings: [] }, 30)).toBeNull();
  });

  it("lê os alvos guardados e ignora o que não é do formato", () => {
    expect(readTargets(JSON.stringify({ joelho: 30, quadril: "x", xis: 5 }))).toEqual({ joelho: 30 });
    expect(readTargets("{quebrado")).toEqual({});
    expect(readTargets(null)).toEqual({});
  });

  it("lê o alvo em cm com vírgula", () => {
    expect(parseTargetCm("3")).toBe(30);
    expect(parseTargetCm("2,5")).toBe(25);
    expect(parseTargetCm("-1")).toBe(-10);
    expect(parseTargetCm("")).toBeNull();
    expect(parseTargetCm("abc")).toBe("erro");
  });

  it("a roupa que desceu da cintura não ganha sugestão na cintura", () => {
    expect(easeSuggestion({ ...joelho(-40), region: "cintura", below: 77 }, 20)).toBeNull();
  });

  it("o efeito do ajuste mostra cada região que mudou, inclusive a que não era o alvo", () => {
    const antes = [{ ...joelho(225) }, { ...joelho(36), region: "quadril" as const }];
    const depois = [{ ...joelho(141) }, { ...joelho(-22), region: "quadril" as const }];
    expect(easeChanges(antes, depois)).toEqual([
      { region: "joelho", before: 225, after: 141 },
      { region: "quadril", before: 36, after: -22 },
    ]);
    expect(easeChanges(antes, antes)).toEqual([]);
  });
});
