import { describe, expect, it } from "vitest";
import { STUDIO_DEFAULT, shownWrinkles } from "./studio";
import { FABRIC_LOOK, heightToNormal } from "./weave";
import { wrinkleHeight, wrinkleStrength } from "./wrinkles";

const SIZE = 128;

/** Inclinação (graus) de cada ponto do mapa. */
function slopes(look: (typeof FABRIC_LOOK)["malha"]["wrinkle"]): number[] {
  const n = heightToNormal(wrinkleHeight(look, 7, SIZE), SIZE, wrinkleStrength(look.heightMm, SIZE));
  return Array.from({ length: SIZE * SIZE }, (_, i) => Math.atan2(Math.hypot(n[i * 4]! - 127.5, n[i * 4 + 1]! - 127.5), n[i * 4 + 2]! - 127.5) * (180 / Math.PI));
}

describe("rugas do tecido", () => {
  it("repete sem emenda nas quatro bordas", () => {
    const h = wrinkleHeight(FABRIC_LOOK.linho.wrinkle, 3, SIZE);
    const at = (x: number, y: number) => h[y * SIZE + x]!;
    let inner = 0;
    for (let y = 0; y < SIZE - 1; y++) for (let x = 0; x < SIZE - 1; x++) inner = Math.max(inner, Math.abs(at(x + 1, y) - at(x, y)), Math.abs(at(x, y + 1) - at(x, y)));
    for (let k = 0; k < SIZE; k++) {
      expect(Math.abs(at(0, k) - at(SIZE - 1, k))).toBeLessThanOrEqual(inner);
      expect(Math.abs(at(k, 0) - at(k, SIZE - 1))).toBeLessThanOrEqual(inner);
    }
  });

  it("é determinístico e muda com a semente", () => {
    const look = FABRIC_LOOK.malha.wrinkle;
    expect(wrinkleHeight(look, 4, SIZE)).toEqual(wrinkleHeight(look, 4, SIZE));
    expect(wrinkleHeight(look, 4, SIZE)).not.toEqual(wrinkleHeight(look, 5, SIZE));
  });

  it("todo tecido tem ruga visível e nenhuma vira degrau (até 30°)", () => {
    for (const look of Object.values(FABRIC_LOOK)) {
      const max = Math.max(...slopes(look.wrinkle));
      expect(max).toBeGreaterThan(4);
      expect(max).toBeLessThan(30);
    }
  });

  it("o linho amassa mais que a malha, e a malha mais que o moletom", () => {
    const mean = (id: "linho" | "malha" | "moletom") => slopes(FABRIC_LOOK[id].wrinkle).reduce((a, b) => a + b, 0) / (SIZE * SIZE);
    expect(mean("linho")).toBeGreaterThan(mean("malha"));
    expect(mean("malha")).toBeGreaterThan(mean("moletom"));
  });
});

describe("onde as rugas aparecem", () => {
  it("na tela da vista Tecido; nas vistas de mapa (sem estúdio), nunca", () => {
    expect(shownWrinkles(STUDIO_DEFAULT, false)).toBe(STUDIO_DEFAULT.wrinkles);
    expect(shownWrinkles(null, false)).toBe(0);
    expect(shownWrinkles(null, true)).toBe(0);
  });

  it("nas capturas e no vídeo, só quando a pessoa pede", () => {
    expect(shownWrinkles(STUDIO_DEFAULT, true)).toBe(0);
    expect(shownWrinkles({ ...STUDIO_DEFAULT, wrinklesInShots: true }, true)).toBe(STUDIO_DEFAULT.wrinkles);
  });
});
