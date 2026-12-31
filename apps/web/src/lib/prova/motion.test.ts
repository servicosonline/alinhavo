import { describe, expect, it } from "vitest";
import { MOTION_FPS, MOTION_OPTIONS, blendFrame, frameOf, loopFrames, motionBetween, motionName, motionProgressText, packFrames } from "./motion";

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

  it("toca em volta, na velocidade dos quadros, entre os dois vizinhos", () => {
    expect(motionBetween(0, MOTION_FPS, 100)).toEqual({ from: 0, to: 1, mix: 0 });
    expect(motionBetween(1, MOTION_FPS, 100).from).toBe(30);
    expect(motionBetween(4, MOTION_FPS, 100).from).toBe(20);
    expect(motionBetween(-1, MOTION_FPS, 100).from).toBe(0);
    expect(motionBetween(0.5, MOTION_FPS, 1)).toEqual({ from: 0, to: 0, mix: 0 });
    const last = motionBetween(9.5 / 30, 30, 10);
    expect([last.from, last.to]).toEqual([9, 0]);
    expect(last.mix).toBeCloseTo(0.5);
    expect(motionBetween(10.25 / 30, 30, 10).from).toBe(0);
  });

  it("mistura os quadros: em 60 Hz o passo é sempre o mesmo, também na emenda do looping", () => {
    // Uma passada de 24 quadros: um vértice em círculo, que emenda no primeiro.
    const count = 24;
    const packed = packFrames(Array.from({ length: count }, (_, i) => new Float32Array([Math.cos((2 * Math.PI * i) / count), Math.sin((2 * Math.PI * i) / count), 7])));
    const out = new Float32Array(3);
    const at = (tick: number) => Array.from(blendFrame(packed, count, motionBetween(tick / 60 + 1e-6, 30, count), out));
    const steps = Array.from({ length: count * 4 }, (_, i) => {
      const [a, b] = [at(i), at(i + 1)];
      expect(b[2]).toBe(7);
      return Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);
    });
    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.001);
    // Bem no quadro guardado, é ele mesmo.
    expect(Array.from(blendFrame(packed, count, { from: 5, to: 6, mix: 0 }, out))).toEqual(Array.from(frameOf(packed, count, 5)));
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
