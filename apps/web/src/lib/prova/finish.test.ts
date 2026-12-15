import { describe, expect, it } from "vitest";
import { finishFraction, finishProgressText, finishRemaining, formatDuration } from "./finish";
import { FINISH_ITERATIONS, FINISH_MESH_SPACING, FINISH_SOLVER, FINISH_TIME, PROVA_ITERATIONS, PROVA_MESH_SPACING } from "./protocol";

describe("andamento do Acabamento", () => {
  it("a fração fica entre 0 e 1", () => {
    expect(finishFraction(3, 6)).toBe(0.5);
    expect(finishFraction(7, 6)).toBe(1);
    expect(finishFraction(-1, 6)).toBe(0);
    expect(finishFraction(1, 0)).toBe(0);
  });

  it("quanto falta sai do ritmo até agora, e só depois do começo", () => {
    expect(finishRemaining(0.1, 6, 5)).toBeNull();
    expect(finishRemaining(3, 6, 60)).toBeCloseTo(60);
    expect(finishRemaining(1.5, 6, 30)).toBeCloseTo(90);
    expect(finishRemaining(6, 6, 120)).toBe(0);
  });

  it("escreve a duração em s e min", () => {
    expect(formatDuration(45.4)).toBe("45 s");
    expect(formatDuration(60)).toBe("1 min");
    expect(formatDuration(130)).toBe("2 min 10 s");
  });

  it("o texto traz a porcentagem e, com ritmo, quanto falta", () => {
    expect(finishProgressText(0, 6, 0)).toBe("Acabando… 0%");
    expect(finishProgressText(3, 6, 80)).toBe("Acabando… 50% (falta cerca de 1 min 20 s)");
  });
});

describe("parâmetros do Acabamento", () => {
  it("é mais fino e itera mais que a Prévia, com o resolvedor que não endurece", () => {
    expect(FINISH_MESH_SPACING).toBeLessThan(PROVA_MESH_SPACING);
    expect(FINISH_ITERATIONS).toBeGreaterThan(PROVA_ITERATIONS);
    expect(FINISH_SOLVER).toBe("xpbd-lambda");
    expect(FINISH_TIME).toBeGreaterThanOrEqual(6);
  });
});
