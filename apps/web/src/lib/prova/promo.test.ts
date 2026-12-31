import { describe, expect, it } from "vitest";
import { DUST_COUNT, dustGrain, promoBlock, promoFileName, PROMO_SAMPLES, PROMO_SHUTTER, shutterTimes } from "./promo";

describe("obturador", () => {
  it("cobre o tempo aberto por igual, uma vez cada, e qualquer começo já fica espalhado", () => {
    for (const count of [4, 8, 12, 16]) {
      const times = shutterTimes(count);
      expect(new Set(times).size).toBe(count);
      expect(Math.min(...times)).toBeCloseTo(PROMO_SHUTTER / count / 2);
      expect(Math.max(...times)).toBeLessThan(PROMO_SHUTTER);
      expect(times.reduce((a, b) => a + b) / count).toBeCloseTo(PROMO_SHUTTER / 2);
    }
    const [a, b] = shutterTimes(PROMO_SAMPLES);
    expect(Math.abs(a! - b!)).toBeGreaterThan(PROMO_SHUTTER / 4);
  });
});

describe("poeira", () => {
  it("fica atrás do corpo, na frente da parede, e a volta emenda", () => {
    for (let i = 0; i < DUST_COUNT; i++) {
      for (let k = 0; k <= 20; k++) {
        const g = dustGrain(i, k / 20);
        expect(g.z).toBeLessThan(-0.6);
        expect(g.z).toBeGreaterThan(-3.4);
        expect(g.y).toBeGreaterThan(0);
        expect(g.glow).toBeGreaterThanOrEqual(0);
        expect(g.glow).toBeLessThanOrEqual(1);
      }
      const [a, b] = [dustGrain(i, 0), dustGrain(i, 1)];
      for (const key of ["x", "y", "z", "glow"] as const) expect(b[key]).toBeCloseTo(a[key], 9);
    }
  });
});

describe("na tela", () => {
  it("só na vista Tecido, em Alta, com a cena livre; e o arquivo não se confunde com o da aprovação", () => {
    const ok = { view: "tecido", quality: "alta", busy: false, ready: true };
    expect(promoBlock(ok)).toBeNull();
    for (const change of [{ view: "pressao" }, { quality: "leve" }, { busy: true }, { ready: false }]) expect(promoBlock({ ...ok, ...change })).toBeTruthy();
    expect(promoFileName("Saia évasê", "M", "video/mp4")).toBe("divulgacao-saia-evase-m.mp4");
  });
});
