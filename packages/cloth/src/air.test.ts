import { describe, expect, it } from "vitest";
import { AIR_LEE, createAirSolver, type Air } from "./air";
import { decodeMakeHuman } from "./body/makehuman";
import { MAKEHUMAN_DATA } from "./body/makehuman-data";
import { headwind, mannequinBuilder, motionClip, motionDuration, MOTIONS, motionPose, posedWith, clipBodyOptionsWith } from "./body/motion";
import { realisticBuilder, realisticModel } from "./body/realistic";
import { FABRICS, type Fabric } from "./fabrics";
import { meshPiece } from "./mesh";
import { createMotionRun } from "./motion-run";
import { dressRealistic, REALISTIC_BODY } from "./realistic-test-run";
import { createSimulation } from "./simulation";
import { saia } from "./test-garments";

const BODY = { busto: 880, cintura: 720, quadril: 900, altura: 1650 };
const STILL: Air = () => ({ x: 0, y: 0, z: 0 });

/** Pano de w × h mm com pontos a cada 30 mm, no molde (u, v). */
function cloth(w = 300, h = 480) {
  const piece = {
    id: "pano",
    name: "pano",
    start: "A",
    points: { A: { x: 0, y: 0 }, B: { x: w, y: 0 }, C: { x: w, y: h }, D: { x: 0, y: h } },
    outline: ["B", "C", "D", "A"].map((to) => ({ kind: "line" as const, to })),
    seamAllowance: 0,
    grainline: { from: { x: 0, y: 0 }, to: { x: 0, y: 100 } },
  };
  return meshPiece(piece, { spacing: 30 });
}

describe("conta do ar", () => {
  /** Um pano só com o ar: as velocidades mudam, as posições não. */
  function onlyAir(density: number, h: number, air: { x: number; y: number; z: number }, seed: number, bumpy: boolean) {
    const mesh = cloth(120, 120);
    const n = mesh.positions.length / 2;
    let s = seed;
    const random = () => (s = (s * 16807) % 2147483647) / 2147483647 - 0.5;
    const x = new Float64Array(n * 3);
    const v = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) x.set([mesh.positions[i * 2]!, -mesh.positions[i * 2 + 1]!, bumpy ? random() * 30 : 0], i * 3);
    for (let i = 0; i < v.length; i++) v[i] = bumpy ? random() * 20000 : i % 3 === 2 ? 20000 : 0;
    const perArea = density * 1e-6;
    const triangleMass = Float64Array.from(mesh.restArea, (a) => a * perArea);
    const mass = new Float64Array(n);
    mesh.triangles.forEach((i, k) => (mass[i] = mass[i]! + triangleMass[Math.floor(k / 3)]! / 3));
    const invMass = mass.map((m) => 1 / m);
    const energy = () => v.reduce((sum, value, i) => sum + 0.5 * mass[Math.floor(i / 3)]! * (value - [air.x, air.y, air.z][i % 3]!) ** 2, 0);
    const solve = createAirSolver({ triangles: mesh.triangles, triangleMass, triangleDensity: new Float64Array(triangleMass.length).fill(perArea), signs: new Int8Array(triangleMass.length).fill(1) });
    return { v, invMass, energy, step: () => solve(x, v, invMass, air, h) };
  }

  it("a energia em relação ao ar nunca cresce, nem com tecido levíssimo, 10 m/s e passo enorme", () => {
    for (const density of [20, 130, 800])
      for (const h of [1 / 2400, 1 / 60, 10])
        for (const seed of [1, 7, 99]) {
          const pano = onlyAir(density, h, { x: 0, y: 0, z: 0 }, seed, true);
          let before = pano.energy();
          for (let k = 0; k < 20; k++) {
            pano.step();
            const after = pano.energy();
            expect(after).toBeLessThanOrEqual(before * (1 + 1e-12));
            before = after;
          }
        }
  });

  it("pano plano de frente: freia sem nunca inverter, e o vento não o leva mais rápido que ele", () => {
    const still = onlyAir(20, 10, { x: 0, y: 0, z: 0 }, 1, false);
    still.step();
    for (let i = 2; i < still.v.length; i += 3) {
      expect(still.v[i]!).toBeGreaterThan(0);
      expect(still.v[i]!).toBeLessThan(20000);
    }
    const wind = onlyAir(20, 10, { x: 0, y: 0, z: 3000 }, 1, false);
    wind.v.fill(0);
    for (let k = 0; k < 50; k++) wind.step();
    for (let i = 2; i < wind.v.length; i += 3) {
      expect(wind.v[i]!).toBeGreaterThan(0);
      expect(wind.v[i]!).toBeLessThanOrEqual(3000);
    }
  });

  it("o lado de trás do corpo recebe só parte do ar de frente", () => {
    const gain = (z: number) => {
      const pano = onlyAir(130, 1 / 2400, { x: 0, y: 0, z }, 1, false);
      pano.v.fill(0);
      pano.step();
      return Math.abs(pano.v[2]!);
    };
    // Um dos sentidos é o de frente e o outro o de trás; a pressão vai com o quadrado da velocidade.
    const [low, high] = [gain(3000), gain(-3000)].sort((a, b) => a - b);
    expect(low! / high!).toBeCloseTo(AIR_LEE ** 2, 2);
  });

  it("vértice preso não se mexe", () => {
    const pano = onlyAir(130, 1 / 60, { x: 0, y: 0, z: 3000 }, 3, true);
    pano.invMass[0] = 0;
    const before = Array.from(pano.v.subarray(0, 3));
    pano.step();
    expect(Array.from(pano.v.subarray(0, 3))).toEqual(before);
  });
});

describe("ar na simulação", () => {
  const hung = (fabric: Fabric) => {
    const mesh = cloth();
    const sim = createSimulation([{ mesh }], { fabric, iterations: 2 });
    const top: number[] = [];
    for (let i = 0; i < mesh.positions.length / 2; i++) if (mesh.positions[i * 2 + 1]! < 1) top.push(i);
    top.forEach((i) => sim.pin(i));
    return { sim, low: [...Array(sim.vertexCount).keys()].filter((i) => mesh.positions[i * 2 + 1]! > 479) };
  };

  it("sem ar, e com o ar desligado depois de um passo, nada fica guardado", () => {
    const a = hung(FABRICS.viscose).sim;
    const b = hung(FABRICS.viscose).sim;
    for (let f = 0; f < 30; f++) {
      a.step();
      b.step(1 / 60, undefined, undefined);
    }
    expect(Array.from(b.positions)).toEqual(Array.from(a.positions));
    // Pano parado e plano no ar parado: o ar não faz nada na direção z, e o passo seguinte sem ar é o de sempre.
    b.step(1 / 60, undefined, () => ({ x: 0, y: 0, z: 0 }));
    a.step();
    a.step();
    b.step();
    b.positions.forEach((value, i) => expect(value).toBeCloseTo(a.positions[i]!, 6));
  });

  it("o mesmo ar de frente leva a viscose bem mais longe que o jeans, para trás", () => {
    const push = (fabric: Fabric) => {
      const { sim, low } = hung(fabric);
      for (let f = 0; f < 240; f++) sim.step(1 / 60, undefined, () => ({ x: 0, y: 0, z: -1300 }));
      return low.reduce((sum, i) => sum + sim.positions[i * 3 + 2]!, 0) / low.length;
    };
    const viscose = push(FABRICS.viscose);
    const jeans = push(FABRICS.jeans);
    expect(viscose).toBeLessThan(-20);
    expect(jeans).toBeLessThan(0);
    expect(viscose / jeans).toBeGreaterThan(2);
  });

  it("o ar parado freia o balanço, mais na viscose que no jeans", () => {
    const left = (fabric: Fabric, air?: Air) => {
      const mesh = cloth();
      const sim = createSimulation([{ mesh, placement: { origin: { x: 0, y: 0, z: 0 }, xAxis: { x: 1, y: 0, z: 0 }, yAxis: { x: 0, y: -0.94, z: 0.34 } } }], { fabric, iterations: 2 });
      let low = 0;
      for (let i = 0; i < sim.vertexCount; i++) {
        if (mesh.positions[i * 2 + 1]! < 1) sim.pin(i);
        if (mesh.positions[i * 2 + 1]! > mesh.positions[low * 2 + 1]!) low = i;
      }
      let widest = 0;
      for (let f = 0; f < 150; f++) {
        sim.step(1 / 60, undefined, air);
        if (f >= 90) widest = Math.max(widest, Math.abs(sim.positions[low * 3 + 2]!));
      }
      return widest;
    };
    const viscose = left(FABRICS.viscose, STILL) / left(FABRICS.viscose);
    const jeans = left(FABRICS.jeans, STILL) / left(FABRICS.jeans);
    expect(jeans).toBeLessThan(0.95);
    expect(viscose).toBeLessThan(jeans - 0.1);
  });
});

describe("ar nos movimentos", () => {
  it("só o andar e o correr têm ar de frente; ele entra e sai de zero, sem tranco", () => {
    expect(MOTIONS.filter((m) => m.pace).map((m) => m.id)).toEqual(["andar", "correr"]);
    for (const clip of MOTIONS) {
      const end = motionDuration(clip);
      expect(headwind(clip, 0)).toBe(0);
      expect(headwind(clip, end)).toBe(0);
      for (let t = 0; t < end; t += 1 / 120) expect(Math.abs(headwind(clip, t + 1 / 120) - headwind(clip, t))).toBeLessThan((clip.pace ?? 0) * 0.03 + 1e-12);
    }
  });

  it("nas duas passadas que o looping do andar mistura, o ar é constante", () => {
    const clip = motionClip("andar");
    const { from, to } = clip.loop!;
    for (let t = from - (to - from); t <= to; t += 0.01) expect(headwind(clip, t)).toBe(clip.pace);
  });

  it("o ar do correr é o da passada que se vê: a velocidade do pé perto do chão", () => {
    const clip = motionClip("correr");
    const builder = mannequinBuilder(BODY);
    const options = { ...clipBodyOptionsWith(clip, builder), mesh: false };
    const dt = 0.005;
    const feet: { y: number; z: number }[][] = [[], []];
    let leg = 0;
    for (let t = 0.5; t <= motionDuration(clip) - 0.5; t += dt) {
      const { left, right } = posedWith(builder, motionPose(clip, t), options).body.landmarks.legs;
      const length = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      leg ||= length(left[0]!, left[1]!) + length(left[1]!, left[2]!);
      feet[0]!.push(left[2]!);
      feet[1]!.push(right[2]!);
    }
    for (const foot of feet) {
      const ground = Math.min(...foot.map((p) => p.y)) + 30;
      const back = foot.flatMap((p, i) => (i > 0 && p.y < ground && p.z < foot[i - 1]!.z ? [(foot[i - 1]!.z - p.z) / dt / leg] : [])).sort((a, b) => a - b);
      expect(Math.abs(back[back.length >> 1]! / clip.pace! - 1)).toBeLessThan(0.1);
    }
  });

  // No corpo realista: no manequim a saia de viscose de teste não para na cintura, com ou sem ar.
  it("saia correndo: o ar leva a barra para trás, mais na viscose que no jeans", () => {
    const builder = realisticBuilder(realisticModel(decodeMakeHuman(MAKEHUMAN_DATA), REALISTIC_BODY));
    /** Onde a barra fica em z, na média da corrida já no ritmo. */
    const hemAt = (fabric: Fabric, air: boolean) => {
      const { sim, floor } = dressRealistic(saia(), fabric);
      const low = Math.min(...Array.from({ length: sim.vertexCount }, (_, i) => sim.positions[i * 3 + 1]!));
      expect(low).toBeGreaterThan(100); // vestida, não no chão
      const hem = Array.from({ length: sim.vertexCount }, (_, i) => i).filter((i) => sim.positions[i * 3 + 1]! < low + 40);
      const run = createMotionRun(sim, { clip: motionClip("correr"), table: REALISTIC_BODY, builder, fixed: [floor], air });
      let sum = 0;
      let count = 0;
      for (let fr = run.next(); fr && fr.t <= 2; fr = run.next()) {
        if (fr.t < 0.5) continue;
        for (const i of hem) sum += fr.positions[i * 3 + 2]!;
        count += hem.length;
      }
      return sum / count;
    };
    const viscose = hemAt(FABRICS.viscose, true) - hemAt(FABRICS.viscose, false);
    const jeans = hemAt(FABRICS.jeans, true) - hemAt(FABRICS.jeans, false);
    expect(jeans).toBeLessThan(0);
    expect(viscose).toBeLessThan(-5);
    expect(viscose / jeans).toBeGreaterThan(1.3);
  }, 240_000);
});
