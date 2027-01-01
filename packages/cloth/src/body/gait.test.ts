import { describe, expect, it } from "vitest";
import { walkFeet, walkHipHeight } from "./gait";
import { decodeMakeHuman } from "./makehuman";
import { MAKEHUMAN_DATA } from "./makehuman-data";
import { clipBodyOptionsWith, motionClip, motionPose, posedWith } from "./motion";
import { realisticBuilder, realisticModel } from "./realistic";
import { WALK_FRAMES } from "./walk-cycle";

const asset = decodeMakeHuman(MAKEHUMAN_DATA);
const BODIES = {
  P: { busto: 840, cintura: 680, quadril: 860, altura: 1620 },
  M: { busto: 880, cintura: 720, quadril: 900, altura: 1650 },
  plus: { busto: 1360, cintura: 1200, quadril: 1420, altura: 1660 },
};
const MODELS = [
  ...Object.entries(BODIES).map(([name, table]) => ({ name, model: realisticModel(asset, table) })),
  { name: "masculino", model: realisticModel(asset, { busto: 1000, cintura: 860, quadril: 980, altura: 1760 }, {}, "masculino") },
];
const clip = motionClip("andar");
const { from, to } = clip.loop!;

describe("o caminho dos pés", () => {
  it("volta igual a cada passada, com um pé sempre no chão e o esquerdo meia passada depois", () => {
    for (let i = 0; i < 40; i++) {
      const [left, right] = walkFeet(i / 40);
      expect(Math.min(left.y, right.y)).toBe(0);
      const [later] = walkFeet(i / 40 + 0.5);
      for (const k of ["x", "y", "z", "pitch", "toe"] as const) expect(later[k]).toBeCloseTo(right[k], 9);
      expect(walkHipHeight(i / 40 + 1)).toBeCloseTo(walkHipHeight(i / 40), 9);
    }
  });
});

describe.each(MODELS)("andar no corpo realista $name", ({ model }) => {
  const builder = realisticBuilder(model);
  const options = clipBodyOptionsWith(clip, builder);
  const standing = posedWith(builder, motionPose(clip, 0), options).body;
  const rest = standing.mesh.positions;
  const lowOf = (P: Float32Array, side: 1 | -1) => {
    let low = Infinity;
    for (let v = 0; v < P.length; v += 3) if (rest[v + 1]! < 60 && rest[v]! * side > 0) low = Math.min(low, P[v + 1]!);
    return low;
  };
  const floor = lowOf(rest, 1);
  const frames = Array.from({ length: WALK_FRAMES }, (_, i) => posedWith(builder, motionPose(clip, from + ((to - from) * i) / WALK_FRAMES), options).body);
  // O caminho pedido em cada quadro: diz quando o pé está no chão.
  const paths = frames.map((_, i) => motionPose(clip, from + ((to - from) * i) / WALK_FRAMES).feet!);

  it("o pé de apoio encosta no chão o tempo todo, sem entrar nele", () => {
    frames.forEach((b, i) => {
      if (paths[i]![0].y !== 0) return;
      const gap = lowOf(b.mesh.positions, 1) - floor;
      expect(gap).toBeGreaterThan(-3);
      expect(gap).toBeLessThan(3);
    });
  });

  it("os pés passam perto do centro, sem abrir para o lado, e não escorregam no apoio", () => {
    const x = frames.map((b) => b.landmarks.legs.left[2]!.x);
    expect(Math.max(...x) - Math.min(...x)).toBeLessThan(2);
    expect(Math.max(...x)).toBeLessThan(standing.landmarks.legs.left[2]!.x * 0.6);
    // A planta da frente anda na velocidade do chão, sempre a mesma.
    const speed = frames.flatMap((b, i) => {
      const n = (i + 1) % WALK_FRAMES;
      return paths[i]![0].y === 0 && paths[n]![0].y === 0 && paths[i]![0].pitch < 0 && paths[n]![0].pitch < 0 ? [b.feet![0]!.ball.z - frames[n]!.feet![0]!.ball.z] : [];
    });
    expect(speed.length).toBeGreaterThan(5);
    expect(Math.max(...speed) - Math.min(...speed)).toBeLessThan(0.5);
  });

  it("a perna alcança o pé (o joelho nunca trava reto) e não anda agachada", () => {
    const bend = frames.map((b) => {
      const [h, k, a] = b.landmarks.legs.left;
      const [u, v] = [{ x: k!.x - h!.x, y: k!.y - h!.y, z: k!.z - h!.z }, { x: a!.x - k!.x, y: a!.y - k!.y, z: a!.z - k!.z }];
      return (Math.acos((u.x * v.x + u.y * v.y + u.z * v.z) / Math.hypot(u.x, u.y, u.z) / Math.hypot(v.x, v.y, v.z)) * 180) / Math.PI;
    });
    expect(Math.min(...bend)).toBeGreaterThan(1.5);
    expect(Math.max(...bend)).toBeLessThan(60);
    const flat = bend.filter((_, i) => paths[i]![0].y === 0 && paths[i]![0].pitch === 0);
    expect(Math.max(...flat)).toBeLessThan(24);
  });

  it("sai de em pé e volta sem tranco no joelho", () => {
    const knee = (t: number) => posedWith(builder, motionPose(clip, t), { ...options, mesh: false }).body.landmarks.legs.left[1]!;
    const step = (a: number, b: number) => Math.hypot(knee(a).x - knee(b).x, knee(a).y - knee(b).y, knee(a).z - knee(b).z);
    expect(step(0, 1e-4)).toBeLessThan(0.5);
    // Nenhum quadro da saída anda mais que os da passada.
    for (let t = 0; t < 0.5; t += 1 / 60) expect(step(t, t + 1 / 60)).toBeLessThan(45);
  });
});
