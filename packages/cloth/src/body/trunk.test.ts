import { describe, expect, it } from "vitest";
import { newContact } from "../collider";
import { decodeMakeHuman } from "./makehuman";
import { MAKEHUMAN_DATA } from "./makehuman-data";
import { buildMannequin, poseAngles } from "./mannequin";
import { clipBodyOptionsWith, motionClip, motionDuration, motionPose, posedWith } from "./motion";
import { buildRealistic, realisticBuilder, realisticModel, rigOf } from "./realistic";
import { bendTrunk, TRUNK_PARTS, trunkIsStraight, type TrunkAngles, type TrunkPose } from "./trunk";
import { WALK_FRAMES, walkPose } from "./walk-cycle";

const asset = decodeMakeHuman(MAKEHUMAN_DATA);
const TABLES = {
  M: { busto: 880, cintura: 720, quadril: 900, altura: 1650 },
  plus: { busto: 1260, cintura: 1120, quadril: 1320, altura: 1680 },
};
/** O ajuste às medidas é a parte lenta: uma vez por corpo, fora do prazo dos testes. */
const MODELS = { M: realisticModel(asset, TABLES.M), plus: realisticModel(asset, TABLES.plus) };
const turn = (yaw = 0, pitch = 0, roll = 0): TrunkAngles => ({ yaw, pitch, roll });
const STRAIGHT: TrunkPose = { pelvis: turn(), waist: turn(), chest: turn(), neck: turn(), head: turn(), sway: { x: 0, y: 0, z: 0 } };
/** Uma dobra do tamanho da caminhada. */
const STEP: TrunkPose = { pelvis: turn(4, 0, 8), waist: turn(0, 0, 3), chest: turn(-6, 0, -2), neck: turn(-2), head: turn(), sway: { x: 5, y: -2, z: 1 } };

function random(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

describe("tronco que dobra", () => {
  it("reto (sem coluna ou com tudo em zero) é o corpo em pé, número a número", () => {
    const model = MODELS.M;
    const plain = buildRealistic(model, "em-pe");
    const zero = buildRealistic(model, { ...poseAngles("em-pe"), trunk: STRAIGHT });
    expect(trunkIsStraight(undefined)).toBe(true);
    expect(trunkIsStraight(STRAIGHT)).toBe(true);
    expect(trunkIsStraight(STEP)).toBe(false);
    expect(zero.shift).toBe(plain.shift);
    expect(zero.body.mesh.positions).toEqual(plain.body.mesh.positions);
    expect(zero.body.landmarks).toEqual(plain.body.landmarks);
    const next = random(3);
    for (let i = 0; i < 500; i++) {
      const p = [(next() - 0.5) * 700, next() * 1700, (next() - 0.5) * 500] as const;
      expect(zero.body.collider.query(...p)).toEqual(plain.body.collider.query(...p));
    }
  });

  it("o manequim não tem coluna: a pose com ela é a mesma, número a número", () => {
    const angles = poseAngles("passo");
    const a = buildMannequin(TABLES.M, angles);
    const b = buildMannequin(TABLES.M, { ...angles, trunk: STEP });
    expect(b.body.mesh.positions).toEqual(a.body.mesh.positions);
    expect(b.body.landmarks).toEqual(a.body.landmarks);
  });

  it("levar um ponto à pose e trazer de volta dá o mesmo ponto", () => {
    const model = MODELS.M;
    const bend = bendTrunk(rigOf(model), STEP);
    const out = new Float64Array(6);
    for (let v = 0; v < model.rest.length / 3; v += 37) {
      const p = { x: model.rest[v * 3]!, y: model.rest[v * 3 + 1]!, z: model.rest[v * 3 + 2]! };
      if (p.y < model.torso.bottom || p.y > model.torso.top || Math.abs(p.x) > 200) continue;
      const q = bend.toPosed(p);
      bend.toRest(q.x, q.y, q.z, out);
      expect(Math.hypot(out[0]! - p.x, out[1]! - p.y, out[2]! - p.z)).toBeLessThan(0.1);
    }
  });

  it.each(Object.entries(MODELS))("a pele e o colisor dobram juntos, e os atalhos não mudam a resposta (%s)", (_name, model) => {
    const main = (v: number) => {
      let best = 0;
      for (let k = 1; k < 4; k++) if (model.skinWeights[v * 4 + k]! > model.skinWeights[v * 4 + best]!) best = k;
      return model.skinGroups[v * 4 + best];
    };
    const { body } = buildRealistic(model, { ...poseAngles("em-pe"), trunk: STEP });
    const P = body.mesh.positions;
    const next = random(5);
    const contact = newContact();
    let out = 0;
    let wrong = 0;
    for (let v = 0; v < P.length / 3; v += 3) {
      const y = model.rest[v * 3 + 1]!;
      if (main(v) !== 0 || y < model.torso.bottom + 5 || y > model.torso.top - 5) continue;
      out = Math.max(out, body.collider.query(P[v * 3]!, P[v * 3 + 1]!, P[v * 3 + 2]!).distance);
      // Em volta da pele: o caminho rápido da simulação contra a pergunta inteira.
      const w = [0, 1, 2].map((k) => P[v * 3 + k]! + (next() - 0.5) * 14) as [number, number, number];
      const full = body.collider.query(...w);
      body.collider.queryInto!(...w, 4, 1, contact);
      if (full.distance < 4 ? Math.abs(contact.distance - full.distance) > 1e-9 : contact.distance < 4) wrong++;
    }
    expect(out).toBeLessThan(5);
    expect(wrong).toBe(0);
  });
});

describe("a caminhada com a coluna", () => {
  const builder = realisticBuilder(MODELS.M);
  const clip = motionClip("andar");
  const options = clipBodyOptionsWith(clip, builder);
  const cycle = Array.from({ length: WALK_FRAMES }, (_, i) => walkPose(i).trunk);

  it("no passo mais aberto o quadril vira para um lado e os ombros para o outro", () => {
    // A abertura dos pés é maior um pouco depois da coxa mais à frente (0,17 de passada).
    const { trunk } = walkPose(Math.round(0.17 * WALK_FRAMES));
    expect(trunk.pelvis.yaw * trunk.chest.yaw).toBeLessThan(0);
  });

  it("a cabeça fica firme: gira menos que os ombros e o quadril, e até 2° para cada lado", () => {
    const swing = (part: (typeof TRUNK_PARTS)[number], axis: keyof TrunkAngles) => {
      const v = cycle.map((t) => t[part][axis]);
      return Math.max(...v) - Math.min(...v);
    };
    expect(swing("head", "yaw")).toBeLessThan(swing("chest", "yaw") / 2);
    expect(swing("head", "roll")).toBeLessThan(swing("pelvis", "roll") / 2);
    for (const axis of ["yaw", "pitch", "roll"] as const) expect(swing("head", axis)).toBeLessThan(4);
  });

  it("os quadros começam e terminam em pé, e a coluna volta igual a cada passada", () => {
    expect(motionPose(clip, 0).trunk).toBeUndefined();
    expect(motionPose(clip, motionDuration(clip)).trunk).toBeUndefined();
    const { from, to } = clip.loop!;
    const a = posedWith(builder, motionPose(clip, from), options).body.mesh.positions;
    const b = posedWith(builder, motionPose(clip, to), options).body.mesh.positions;
    let far = 0;
    for (let i = 0; i < a.length; i++) far = Math.max(far, Math.abs(a[i]! - b[i]!));
    expect(far).toBeLessThan(0.01);
  });

  it("o pé de apoio não entra no chão e não escorrega de lado (eram 76 mm)", () => {
    const standing = posedWith(builder, motionPose(clip, 0), options).body.landmarks.legs.left[2]!.y;
    const { from, to } = clip.loop!;
    const steps = 40;
    const ankles = Array.from({ length: steps }, (_, i) => posedWith(builder, motionPose(clip, from + ((to - from) * i) / steps), { ...options, mesh: false }).body.landmarks.legs);
    for (const side of ["left", "right"] as const) {
      // Apoio: os quadros em que este tornozelo é o mais baixo dos dois.
      const other = side === "left" ? "right" : "left";
      const x = ankles.filter((l) => l[side][2]!.y < l[other][2]!.y).map((l) => l[side][2]!.x);
      expect(Math.max(...x) - Math.min(...x)).toBeLessThan(2);
    }
    expect(Math.min(...ankles.flatMap((l) => [l.left[2]!.y, l.right[2]!.y])) - standing).toBeGreaterThan(-3);
  });

  it("clipe que gira o corpo inteiro leva junto a pele de desenho e o body", () => {
    const lying = motionClip("deitar");
    const { body } = posedWith(builder, motionPose(lying, motionDuration(lying) / 2), clipBodyOptionsWith(lying, builder));
    expect(body.mesh.cover).toBeDefined();
    const { display, positions } = body.mesh;
    let far = 0;
    for (let i = 0; i < positions.length; i++) far = Math.max(far, Math.abs(display![i]! - positions[i]!));
    expect(far).toBeGreaterThan(0);
    expect(far).toBeLessThan(60);
  });
});
