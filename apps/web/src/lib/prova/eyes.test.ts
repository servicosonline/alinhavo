import { BODY_SEXES, buildRealistic, decodeMakeHuman, realisticModel, type PoseAngles } from "@alinhavo/cloth";
import { MAKEHUMAN_DATA } from "@alinhavo/cloth/makehuman-data";
import { describe, expect, it } from "vitest";
import { EYE_VERTICES, eyeDirections, eyeFrames, eyeTriangles, placeEyes, REALISTIC_VERTICES } from "./eyes";

const asset = decodeMakeHuman(MAKEHUMAN_DATA);
const SIZES = { P: { altura: 1600, busto: 840, cintura: 660, quadril: 920 }, G: { altura: 1720, busto: 1000, cintura: 820, quadril: 1080 }, plus: { altura: 1660, busto: 1360, cintura: 1200, quadril: 1420 } };
const deg = (r: number) => (r * 180) / Math.PI;
const unit = (v: number[]) => v.map((x) => x / Math.hypot(...v));
/** Para onde o olho aponta: a direção "frente" dele no corpo. */
const gaze = (turn: number[]) => unit([turn[2]!, turn[5]!, turn[8]!]);
const drawn = (sex: (typeof BODY_SEXES)[number], table: Record<string, number>, pose?: PoseAngles | "sentada") => {
  const { mesh } = buildRealistic(realisticModel(asset, table, {}, sex), pose).body;
  return mesh.display ?? mesh.positions;
};

describe("olhos do corpo realista", () => {
  for (const sex of BODY_SEXES)
    for (const [size, table] of Object.entries(SIZES))
      it(`${sex} ${size}: no lugar, do tamanho do bolso e olhando para a frente`, () => {
        const body = drawn(sex, table);
        expect(body.length).toBe(REALISTIC_VERTICES * 3);
        const all = new Float32Array(body.length + EYE_VERTICES * 3);
        all.set(body);
        placeEyes(all, REALISTIC_VERTICES);
        expect(all.slice(0, body.length)).toEqual(Float32Array.from(body));
        const [left, right] = eyeFrames(body);
        // Esquerda do corpo em +X, os dois na mesma altura.
        expect(left.center[0]).toBeGreaterThan(20);
        expect(right.center[0]).toBeCloseTo(-left.center[0], 0);
        expect(right.center[1]).toBeCloseTo(left.center[1], 0);
        for (const { turn } of [left, right]) expect(deg(Math.acos(gaze(turn)[2]!))).toBeLessThan(8);
        for (let i = body.length; i < all.length; i++) expect(Number.isFinite(all[i]!)).toBe(true);
      }, 120_000);

  it("segue a cabeça quando ela gira e se inclina, e o corpo sentado", () => {
    const body = Float32Array.from(drawn("feminino", SIZES.P));
    const [a, b] = [0.4, -0.2];
    const turned = Float32Array.from(body);
    const spin = (x: number, y: number, z: number) => {
      const [y1, z1] = [y * Math.cos(b) - z * Math.sin(b), y * Math.sin(b) + z * Math.cos(b)];
      return [x * Math.cos(a) + z1 * Math.sin(a), y1, -x * Math.sin(a) + z1 * Math.cos(a)] as const;
    };
    for (let i = 0; i < body.length; i += 3) turned.set(spin(body[i]!, body[i + 1]!, body[i + 2]!), i);
    eyeFrames(turned).forEach((eye, k) => {
      const still = eyeFrames(body)[k]!;
      spin(...still.center).forEach((x, i) => expect(eye.center[i]).toBeCloseTo(x, 1));
      const [x, y, z] = gaze(still.turn) as [number, number, number];
      spin(x, y, z).forEach((q, i) => expect(gaze(eye.turn)[i]).toBeCloseTo(q, 3));
    });
    const seated = eyeFrames(drawn("feminino", SIZES.P, "sentada"));
    expect(seated[0].center[1]).toBeLessThan(eyeFrames(body)[0].center[1] - 200);
    for (const { turn } of seated) expect(gaze(turn)[2]).toBeGreaterThan(0.98);
  }, 120_000);

  it("os triângulos olham para fora e só usam os pontos dos olhos", () => {
    const directions = eyeDirections();
    const triangles = eyeTriangles(0);
    for (let t = 0; t < triangles.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((j) => directions[triangles[t + k]! * 3 + j]!)) as [number[], number[], number[]];
      const u = b.map((x, i) => x - a[i]!) as [number, number, number];
      const v = c.map((x, i) => x - a[i]!) as [number, number, number];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      expect(n.reduce((s, x, i) => s + x * (a[i]! + b[i]! + c[i]!), 0)).toBeGreaterThan(0);
    }
    expect(Math.min(...triangles)).toBe(0);
    expect(Math.max(...triangles)).toBe(EYE_VERTICES - 1);
  });
});
