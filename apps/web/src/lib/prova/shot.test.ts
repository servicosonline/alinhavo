import { describe, expect, it } from "vitest";
import { domeDirection, sameWithin, SHOT_SAMPLES, shotSamples } from "./shot";

describe("shotSamples", () => {
  const samples = shotSamples(SHOT_SAMPLES);

  it("dá um lugar por quadro, sempre os mesmos", () => {
    expect(samples).toHaveLength(SHOT_SAMPLES);
    expect(shotSamples(SHOT_SAMPLES)).toEqual(samples);
  });

  it("fica centrado: a média não muda a direção da luz nem desloca a imagem", () => {
    for (const name of ["key", "top", "pixel"] as const) {
      expect(samples.reduce((s, p) => s + p[name].x, 0)).toBeCloseTo(0, 9);
      expect(samples.reduce((s, p) => s + p[name].y, 0)).toBeCloseTo(0, 9);
    }
  });

  it("cobre a luz inteira sem sair dela, e a câmera anda menos de um pixel", () => {
    for (const name of ["key", "top"] as const) {
      const radii = samples.map((p) => Math.hypot(p[name].x, p[name].y));
      expect(Math.max(...radii)).toBeLessThan(1.05);
      expect(Math.max(...radii)).toBeGreaterThan(0.9);
      // Metade da área do disco fica dentro de raio 0,71.
      const inside = radii.filter((r) => r < Math.SQRT1_2).length;
      expect(Math.abs(inside - SHOT_SAMPLES / 2)).toBeLessThanOrEqual(2);
    }
    for (const p of samples) expect(Math.max(Math.abs(p.pixel.x), Math.abs(p.pixel.y))).toBeLessThan(0.6);
  });

  it("um quadro só é a cena como está", () => {
    const [one] = shotSamples(1);
    for (const name of ["key", "top", "pixel"] as const) {
      expect(one![name].x).toBeCloseTo(0, 12);
      expect(one![name].y).toBeCloseTo(0, 12);
    }
  });
});

describe("sameWithin", () => {
  it("aceita só o que não se vê; tamanho diferente e NaN contam como mudança", () => {
    expect(sameWithin([1, 2], [1.04, 1.97], 0.05)).toBe(true);
    expect(sameWithin([1, 2], [1.06, 2], 0.05)).toBe(false);
    expect(sameWithin([1], [1, 2], 0.05)).toBe(false);
    expect(sameWithin([NaN], [1], 0.05)).toBe(false);
  });
});

describe("domeDirection", () => {
  it("cobre todos os lados por igual: qualquer face aberta recebe a mesma luz", () => {
    const dirs = Array.from({ length: SHOT_SAMPLES }, (_, i) => domeDirection(i, SHOT_SAMPLES));
    for (const d of dirs) expect(Math.hypot(d.x, d.y, d.z)).toBeCloseTo(1, 9);
    for (const n of [[1, 0, 0], [0, 1, 0], [0, 0, -1], [0.6, 0.8, 0]] as const) {
      const light = dirs.reduce((s, d) => s + Math.max(0, d.x * n[0] + d.y * n[1] + d.z * n[2]), 0) / SHOT_SAMPLES;
      expect(light).toBeGreaterThan(0.23);
      expect(light).toBeLessThan(0.27);
    }
  });
});
