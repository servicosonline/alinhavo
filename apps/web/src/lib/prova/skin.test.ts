import { describe, expect, it } from "vitest";
import { NOISE_SIZE, REAL_SKIN_IN_SHOTS, shownSkin, SKIN_LOOKS, skinColor, skinNoise, skinScatter } from "./skin";
import { STUDIO_DEFAULT } from "./studio";

describe("pele do corpo realista", () => {
  it("só aparece no estúdio em Alta, e nunca no que vai para a cliente enquanto o Paulo não decidir", () => {
    expect(shownSkin(STUDIO_DEFAULT, "alta", false)).toBe("media");
    expect(shownSkin(null, "alta", false)).toBeNull();
    expect(shownSkin(STUDIO_DEFAULT, "leve", false)).toBeNull();
    expect(shownSkin({ ...STUDIO_DEFAULT, skin: "neutra" }, "alta", false)).toBeNull();
    expect(REAL_SKIN_IN_SHOTS).toBe(false);
    expect(shownSkin(STUDIO_DEFAULT, "alta", true)).toBeNull();
  });

  it("mais melanina, pele mais escura em todas as cores, sempre mais vermelha que azul", () => {
    const tones = SKIN_LOOKS.flatMap((l) => (l.melanin === null ? [] : [l.melanin]));
    expect(tones).toEqual([...tones].sort((a, b) => a - b));
    tones.map((m) => skinColor(m)).forEach(([r, g, b], i, all) => {
      expect(r).toBeGreaterThan(g);
      expect(g).toBeGreaterThan(b);
      expect(b).toBeGreaterThan(0);
      expect(r).toBeLessThan(1);
      if (i) expect([r, g, b].every((c, k) => c < all[i - 1]![k]!)).toBe(true);
    });
    expect(skinScatter(2)).toBeLessThan(skinScatter(0.2));
  });

  it("o ruído é sempre o mesmo e se repete sem emenda", () => {
    const n = NOISE_SIZE;
    const noise = skinNoise();
    expect(skinNoise(16)).toEqual(skinNoise(16));
    const at = (x: number, y: number, z: number, c: number) => noise[((z * n + y) * n + x) * 2 + c]!;
    for (const c of [0, 1]) {
      // A diferença entre a última fatia e a primeira é como a de duas fatias vizinhas do meio.
      let seam = 0;
      let inside = 0;
      for (let z = 0; z < n; z++) {
        for (let y = 0; y < n; y++) {
          seam += Math.abs(at(n - 1, y, z, c) - at(0, y, z, c));
          inside += Math.abs(at(30, y, z, c) - at(31, y, z, c));
        }
      }
      expect(seam).toBeGreaterThan(0);
      expect(seam).toBeLessThan(inside * 1.5);
    }
  }, 30_000);
});
