import { describe, expect, it } from "vitest";
import { hypot2, hypot3 } from "./hypot";

describe("hypot2 e hypot3", () => {
  it("dão o mesmo que Math.hypot, a menos do último algarismo (a conta dele muda de um navegador para outro)", () => {
    let s = 7;
    const next = () => {
      s = (s * 16807) % 2147483647;
      return (s / 2147483647 - 0.5) * 10 ** ((s % 9) - 4);
    };
    for (let i = 0; i < 20000; i++) {
      const [x, y, z] = [next(), next(), next()];
      const three = Math.hypot(x, y, z);
      const two = Math.hypot(x, y);
      expect(Math.abs(hypot3(x, y, z) - three)).toBeLessThanOrEqual(three * 5e-16);
      expect(Math.abs(hypot2(x, y) - two)).toBeLessThanOrEqual(two * 5e-16);
    }
  });

  it("zero, infinito e o que não é número", () => {
    expect(hypot3(0, 0, 0)).toBe(0);
    expect(hypot2(0, -0)).toBe(0);
    expect(hypot3(-3, 0, 4)).toBe(5);
    expect(hypot3(1, -Infinity, 2)).toBe(Infinity);
    expect(hypot3(0, NaN, 0)).toBeNaN();
    expect(hypot2(NaN, 1)).toBeNaN();
  });
});
