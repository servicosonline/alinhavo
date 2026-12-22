import { describe, expect, it } from "vitest";
import { MOTION_FPS, MOTION_OPTIONS, frameAt, frameOf, loopFrames, motionName, motionProgressText, packFrames } from "./motion";

describe("movimento na Prova", () => {
  it("os 7 movimentos com nome", () => {
    expect(MOTION_OPTIONS.map((m) => m.id)).toEqual(["andar", "correr", "dancar", "acenar", "sentar", "agachar", "deitar"]);
    expect(motionName("dancar")).toBe("Dançar");
  });

  it("junta e separa os quadros sem trocar a ordem", () => {
    const packed = packFrames([new Float32Array([1, 2, 3]), new Float32Array([4, 5, 6])]);
    expect(Array.from(frameOf(packed, 2, 1))).toEqual([4, 5, 6]);
    expect(Array.from(frameOf(packed, 2, 9))).toEqual([4, 5, 6]);
    expect(() => packFrames([new Float32Array(3), new Float32Array(2)])).toThrow(/mesmo tamanho/);
    expect(packFrames([]).length).toBe(0);
  });

  it("toca em volta, na velocidade dos quadros", () => {
    expect(frameAt(0, MOTION_FPS, 100)).toBe(0);
    expect(frameAt(1000, MOTION_FPS, 100)).toBe(30);
    expect(frameAt(4000, MOTION_FPS, 100)).toBe(20);
    expect(frameAt(500, MOTION_FPS, 1)).toBe(0);
  });

  it("looping: só o trecho, sem repetir o último quadro, e a roupa emenda sem pulo", () => {
    // Um vértice que vai e volta a cada 4 quadros e desce 1 mm por quadro (a roupa assentando).
    const wave = [0, 5, 0, -5];
    const garment = Array.from({ length: 14 }, (_, i) => new Float32Array([wave[i % 4]! - i]));
    const body = Array.from({ length: 14 }, (_, i) => new Float32Array([wave[i % 4]!]));
    const out = loopFrames(garment, body, { from: 0.8, to: 1.2 }, 10);
    expect(out.body.map((f) => f[0])).toEqual([0, 5, 0, -5]);
    // A descida some: sobra só o vai e volta, a partir de onde o trecho começa.
    expect(out.garment.map((f) => f[0])).toEqual([-8, -3, -8, -13]);
    expect(loopFrames(garment, body, undefined, 10).garment).toBe(garment);
    // Sem um ciclo antes do trecho não há com o que emendar.
    expect(loopFrames(garment, body, { from: 0.2, to: 0.6 }, 10).garment).toBe(garment);
  });

  it("texto do preparo em porcentagem", () => {
    expect(motionProgressText(40, 100)).toBe("Preparando o movimento… 40%");
    expect(motionProgressText(5, 0)).toBe("Preparando o movimento… 0%");
  });
});
