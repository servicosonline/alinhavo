import { describe, expect, it } from "vitest";
import type { Vec3 } from "../collider";
import { bodyFrame, fitLimb, rootAngles, toFrame, type LimbAngles } from "./limb-fit";
import { limbDirection } from "./mannequin";

const close = (a: Vec3, b: Vec3, tol = 1e-6) => {
  expect(a.x).toBeCloseTo(b.x, -Math.log10(tol));
  expect(a.y).toBeCloseTo(b.y, -Math.log10(tol));
  expect(a.z).toBeCloseTo(b.z, -Math.log10(tol));
};

/** Gerador determinístico. */
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

describe("fitLimb", () => {
  const rest: LimbAngles = { abduction: 14, flexion: 0, bend: 8 };

  it("volta às mesmas direções do braço e da perna (ida e volta por limbDirection)", () => {
    const r = rng(7);
    for (let i = 0; i < 400; i++) {
      const side = r() < 0.5 ? 1 : -1;
      const elbow = r() < 0.5;
      const a = -20 + r() * 190; // inclui acima de 90° (braço para o alto)
      if (Math.abs(Math.cos((a * Math.PI) / 180)) < 0.15) continue; // perto do singular: testado à parte
      const f = -60 + r() * 180;
      const b = r() * 140;
      const upper = limbDirection(side, a, f);
      const lower = limbDirection(side, a, elbow ? f + b : f - b);
      const fit = fitLimb(side, upper, lower, elbow ? "elbow" : "knee", rest);
      close(limbDirection(side, fit.abduction, fit.flexion), upper);
      close(limbDirection(side, fit.abduction, elbow ? fit.flexion + fit.bend : fit.flexion - fit.bend), lower);
    }
  });

  it("fica com a resposta mais perto do membro em pé (o braço para o alto pelo lado é abertura; a coxa agachada é flexão)", () => {
    // 150° de abertura é a mesma direção que 30° com o braço levado para trás e para cima.
    const up = limbDirection(-1, 150, 15);
    const fore = limbDirection(-1, 150, 15 + 40);
    const fromUp = fitLimb(-1, up, fore, "elbow", { abduction: 140, flexion: 10, bend: 30 });
    expect(fromUp.abduction).toBeCloseTo(150, 6);
    expect(fromUp.flexion).toBeCloseTo(15, 6);
    expect(fromUp.bend).toBeCloseTo(40, 6);
    // Vindo de uma resposta torta (abertura 140°, flexão −160°), volta à natural.
    const down = limbDirection(1, 30, 20);
    const back = fitLimb(1, down, down, "elbow", { abduction: 150, flexion: -160, bend: 0 });
    expect(back.abduction).toBeCloseTo(30, 6);
    expect(back.flexion).toBeCloseTo(20, 6);
    // Coxa do agachamento, quase na horizontal: 110° de flexão, não 170° de abertura.
    const thigh = limbDirection(-1, 10, 110);
    const shin = limbDirection(-1, 10, 110 - 135);
    const squat = fitLimb(-1, thigh, shin, "knee", { abduction: 8, flexion: 95, bend: 120 });
    expect(squat.abduction).toBeCloseTo(10, 6);
    expect(squat.flexion).toBeCloseTo(110, 6);
    expect(squat.bend).toBeCloseTo(135, 6);
  });

  it("com o braço na horizontal para o lado guarda a flexão e o cotovelo de antes", () => {
    const side = limbDirection(1, 90, 0);
    const fit = fitLimb(1, side, side, "elbow", { abduction: 85, flexion: 12, bend: 20 });
    expect(fit.abduction).toBeCloseTo(90, 4);
    expect(fit.flexion).toBe(12);
    expect(fit.bend).toBe(20);
  });

  it("acha o cotovelo mais perto quando o antebraço sai do plano do membro", () => {
    const upper = limbDirection(1, 10, 0);
    // Antebraço dobrado 90° para a frente e um pouco para dentro (fora do plano).
    const lower = { x: -0.2, y: 0, z: Math.sqrt(1 - 0.04) };
    const fit = fitLimb(1, upper, lower, "elbow", rest);
    expect(fit.bend).toBeGreaterThan(85);
    expect(fit.bend).toBeLessThan(95);
  });
});

describe("bodyFrame e rootAngles", () => {
  it("lê de volta o giro do corpo", () => {
    for (const [yaw, pitch, roll] of [
      [0, 0, 0],
      [30, 10, -5],
      [-120, 60, 8],
      [170, -20, 15],
    ] as const) {
      const R = (deg: number) => (deg * Math.PI) / 180;
      // M = Ry(yaw) · Rz(roll) · Rx(−pitch), aplicada aos eixos do corpo.
      const m = (v: Vec3): Vec3 => {
        const p = R(-pitch);
        const a = { x: v.x, y: v.y * Math.cos(p) - v.z * Math.sin(p), z: v.y * Math.sin(p) + v.z * Math.cos(p) };
        const q = R(roll);
        const b = { x: a.x * Math.cos(q) - a.y * Math.sin(q), y: a.x * Math.sin(q) + a.y * Math.cos(q), z: a.z };
        const y = R(yaw);
        return { x: b.x * Math.cos(y) + b.z * Math.sin(y), y: b.y, z: -b.x * Math.sin(y) + b.z * Math.cos(y) };
      };
      const frame = bodyFrame(m({ x: 1, y: 0, z: 0 }), m({ x: 0, y: 1, z: 0 }));
      const got = rootAngles(frame, 0);
      expect(got.yaw).toBeCloseTo(yaw, 6);
      expect(got.pitch).toBeCloseTo(pitch, 6);
      expect(got.roll).toBeCloseTo(roll, 6);
      close(toFrame(frame, m({ x: 0, y: 0, z: 1 })), { x: 0, y: 0, z: 1 });
    }
  });
});
