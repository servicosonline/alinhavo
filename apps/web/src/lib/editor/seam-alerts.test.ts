import { addNotch, pairNotchAcrossSeam, setSeamEase, setSeamTolerance, updateNotch, type PatternDocument } from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { exampleDocument } from "../examples";
import { formatSmall, notchPairAlerts, notchPairState, openSeamAlerts, seamFromHere } from "./seam-alerts";

/** A calça de exemplo com a lateral do quadril das costas 12 mm maior (sem gradação mexida). */
function calcaComSobra(): PatternDocument {
  const doc = exampleDocument("calca");
  const costas = doc.pieces.find((p) => p.id === "calca-costas")!;
  const P = costas.points.P!;
  return {
    ...doc,
    pieces: doc.pieces.map((p) => (p.id === costas.id ? { ...costas, points: { ...costas.points, P: { x: P.x, y: P.y - 12 } } } : p)),
  };
}

describe("avisos de costura", () => {
  it("formatSmall usa mm abaixo de 1 cm", () => {
    expect(formatSmall(0.5)).toBe("0,5 mm");
    expect(formatSmall(1)).toBe("1 mm");
    expect(formatSmall(12)).toBe("1,2 cm");
    expect(formatSmall(9.997)).toBe("1 cm");
  });

  it("a calça de exemplo abre sem aviso; com a sobra, o aviso dá os dois comprimentos", () => {
    expect(openSeamAlerts(exampleDocument("calca"))).toEqual([]);
    const alerts = openSeamAlerts(calcaComSobra());
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatch(/^A costura 1 não fecha: Calça frente 20,78 cm, Calça costas 21,\d+ cm/);
  });

  it("embebimento combinado cala o aviso; parte dele diz quanto sobra e a tolerância", () => {
    const doc = calcaComSobra();
    const diff = seamFromHere(doc, doc.seams[0]!, "calca-costas", 5).diff;
    expect(diff).toBeGreaterThan(10);
    // As costas (lado b) embebem: pelo lado delas, o embebimento é positivo.
    const easeMm = seamFromHere(doc, doc.seams[0]!, "calca-costas", 5).easeFor(Math.round(diff), true);
    expect(easeMm).toBeLessThan(0);
    expect(openSeamAlerts(setSeamEase(doc, "costura1", easeMm))).toEqual([]);

    const part = setSeamEase(doc, "costura1", easeMm + 5);
    expect(openSeamAlerts(part)[0]).toMatch(/com 0,\d+ cm de embebimento, sobra \d,\d mm \(tolerância 0,5 mm\)/);
    expect(openSeamAlerts(setSeamTolerance(part, "costura1", 10))).toEqual([]);
    // Embebimento maior que a diferença: falta.
    expect(openSeamAlerts(setSeamEase(doc, "costura1", easeMm - 5))[0]).toMatch(/de embebimento, falta \d,\d mm/);
  });
});

describe("piques com par", () => {
  it("descreve o estado de cada pique e o desencontro", () => {
    const base = exampleDocument("calca");
    expect(notchPairState(addNotch(base, "calca-frente", { segment: 3, t: 0.5 }).doc, "calca-frente", "N1")).toEqual({ kind: "sem-costura" });
    expect(notchPairState(addNotch(base, "calca-frente", { segment: 5, t: 0.5 }).doc, "calca-frente", "N1")).toEqual({ kind: "gancho" });

    const loose = addNotch(base, "calca-frente", { segment: 2, t: 0.5, label: "joelho" }).doc;
    expect(notchPairState(loose, "calca-frente", "N1")).toEqual({ kind: "solto" });

    const paired = pairNotchAcrossSeam(loose, "calca-frente", "N1").doc;
    expect(notchPairState(paired, "calca-frente", "N1")).toEqual({ kind: "ligado", partner: "Calça costas" });
    expect(notchPairAlerts(paired)).toEqual([]);

    const moved = updateNotch(paired, "calca-frente", "N1", { t: 0.52 });
    expect(notchPairAlerts(moved)[0]).toMatch(/^O pique "joelho" de Calça frente e o par em Calça costas estão desencontrados em 1,\d+ cm \(tolerância 0,5 mm\)\.$/);
    const state = notchPairState(moved, "calca-costas", "N1");
    expect(state).toMatchObject({ kind: "problema", canRealign: true });
  });
});
