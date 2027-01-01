import { describe, expect, it } from "vitest";
import { bendAmount, byDualQuaternion, dualQuaternion, keepInside } from "./joint-skin";
import { decodeMakeHuman } from "./makehuman";
import { MAKEHUMAN_DATA } from "./makehuman-data";
import { motionClip, motionPose, posedWith } from "./motion";
import { buildRealistic, dressedRest, realisticBuilder, realisticModel } from "./realistic";
import { place, turnMatrix, type Transform } from "./trunk";

const model = realisticModel(decodeMakeHuman(MAKEHUMAN_DATA), { busto: 880, cintura: 720, quadril: 900, altura: 1650 });

describe("pele das dobras", () => {
  it("quatérnio duplo: um osso só leva o ponto como a matriz, também de cabeça para baixo", () => {
    const p = { x: 30, y: -50, z: 70 };
    for (const a of [{ yaw: 20, pitch: -40, roll: 10 }, { yaw: 170, pitch: 5, roll: 0 }, { yaw: 0, pitch: 175, roll: 3 }, { yaw: 2, pitch: 1, roll: 178 }]) {
      const bone: Transform = { r: turnMatrix(a), t: { x: 100, y: -20, z: 7 } };
      const [want, got] = [place(bone, p), byDualQuaternion(dualQuaternion(bone), p)];
      expect(Math.hypot(want.x - got.x, want.y - got.y, want.z - got.z)).toBeLessThan(1e-6);
    }
  });

  it("começa em zero na junta como em pé e chega inteira na dobra forte", () => {
    const straight = { from: turnMatrix({ yaw: 0, pitch: 0, roll: 0 }), to: turnMatrix({ yaw: 0, pitch: 0, roll: 0 }) };
    const bent = (pitch: number) => bendAmount({ ...straight, to: turnMatrix({ yaw: 0, pitch, roll: 0 }) }, straight);
    expect(bent(0)).toBe(0);
    expect(bent(5)).toBe(0);
    expect(bent(20)).toBeGreaterThan(0.2);
    expect(bent(90)).toBe(1);
  });

  it("agachado a pele de desenho muda na dobra, sem pontas e sem sair mais para fora do colisor que a linear", () => {
    const squat = posedWith(realisticBuilder(model), motionPose(motionClip("agachar"), 2.2)).body;
    const [linear, drawn] = [squat.mesh.positions, squat.mesh.display!];
    // Ponta: um vértice longe do meio dos vizinhos (na pele linear, até 19 mm).
    const near: Set<number>[] = [];
    for (let t = 0; t < model.triangles.length; t++) {
      const first = t - (t % 3);
      const set = (near[model.triangles[t]!] ??= new Set());
      for (let k = 0; k < 3; k++) if (first + k !== t) set.add(model.triangles[first + k]!);
    }
    let spike = 0;
    near.forEach((set, v) => {
      const d = [0, 1, 2].map((k) => drawn[v * 3 + k]! - [...set].reduce((sum, u) => sum + drawn[u * 3 + k]!, 0) / set.size);
      spike = Math.max(spike, Math.hypot(...d));
    });
    expect(spike).toBeLessThan(35);
    let moved = 0;
    for (let o = 0; o < drawn.length; o += 3) if (Math.hypot(drawn[o]! - linear[o]!, drawn[o + 1]! - linear[o + 1]!, drawn[o + 2]! - linear[o + 2]!) > 5) moved++;
    expect(moved).toBeGreaterThan(200);
  });

  it("quem a correção põe mais para fora volta até onde estava; quem está dentro fica", () => {
    // Colisor de faz de conta: a distância é o x.
    const linear = Float32Array.of(2, 0, 0, 2, 0, 0, -5, 0, 0);
    const fixed = Float32Array.of(12, 10, 0, 1, 7, 0, -9, 3, 0);
    keepInside(linear, fixed, (x) => x, 1);
    expect([...fixed]).toEqual([2, 0, 0, 1, 7, 0, -9, 3, 0]);
  });

  it("em pé não muda nada", () => {
    const standing = buildRealistic(model, "em-pe").body;
    const same = posedWith(realisticBuilder(model), motionPose(motionClip("agachar"), 0)).body;
    expect(same.mesh.display).toEqual(standing.mesh.display);
  });
});

describe("mãos relaxadas", () => {
  it("os dedos fecham e se juntam só no desenho; o resto do corpo e o punho ficam", () => {
    const { vertices } = model.fingers;
    const fingers = new Set(vertices);
    const drawn = dressedRest(model);
    let far = 0;
    const cover = buildRealistic(model, "em-pe").body.mesh.cover!;
    for (let v = 0; v < drawn.length / 3; v++) {
      const d = Math.hypot(drawn[v * 3]! - model.rest[v * 3]!, drawn[v * 3 + 1]! - model.rest[v * 3 + 1]!, drawn[v * 3 + 2]! - model.rest[v * 3 + 2]!);
      if (fingers.has(v)) far = Math.max(far, d);
      else if (!cover[v]) expect(d).toBe(0);
    }
    expect(far).toBeGreaterThan(20);
    expect(far).toBeLessThan(70);
  });

  it("nos dois lados igual", () => {
    const drawn = dressedRest(model);
    const lowest = (side: 1 | -1) => Math.min(...[...model.fingers.vertices].filter((v) => model.rest[v * 3]! * side > 0).map((v) => drawn[v * 3 + 1]!));
    expect(Math.abs(lowest(1) - lowest(-1))).toBeLessThan(2);
  });
});
