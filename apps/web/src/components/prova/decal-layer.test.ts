import { describe, expect, it } from "vitest";
import { liftAlongNormals } from "./decal-layer";

describe("liftAlongNormals", () => {
  it("todo ponto sai para o lado da normal, também onde ela fica de lado para o eixo do corpo", () => {
    // Uma volta numa perna em x = 100 mm (raio 60): a normal para fora da perna aponta para o eixo do corpo
    // no lado de dentro e fica perpendicular ao raio do corpo na frente; a regra antiga trocava de lado ali.
    const n = 24;
    const out = new Float32Array(n * 3);
    const normal = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      out.set([100 + 60 * Math.cos(a), 500, 60 * Math.sin(a)], i * 3);
      normal.set([Math.cos(a), 0, Math.sin(a)], i * 3);
    }
    liftAlongNormals(out, normal, 1.5);
    for (let i = 0; i < n; i++) {
      expect(Math.hypot(out[i * 3]! - 100, out[i * 3 + 2]!)).toBeCloseTo(61.5, 5);
    }
  });

  it("ponto sem normal fica onde está", () => {
    const out = new Float32Array([1, 2, 3]);
    liftAlongNormals(out, new Float32Array(3), 1.5);
    expect([...out]).toEqual([1, 2, 3]);
  });
});
