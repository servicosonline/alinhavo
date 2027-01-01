import { describe, expect, it } from "vitest";
import { FABRIC_MAX_THICKNESS, FABRICS } from "../fabrics";
import { MAX_OVERESTIMATE, TRUSTED_CLEARANCE_MM } from "../collider";
import { MAKEHUMAN_DATA } from "./makehuman-data";
import { garmentAtSize } from "@alinhavo/geometry";
import { floorCollider } from "../collider";
import { meshPiece } from "../mesh";
import { pieceHalf, placeGarment } from "../place";
import { createSimulation } from "../simulation";
import { saia } from "../test-garments";
import { convexHull, decodeMakeHuman, fitRealistic, hullPerimeter, jointPositions, PARAM_LIMIT, sliceMesh, SKIN_GROUPS } from "./makehuman";
import { bodyBones, motionClip, motionDuration, motionPose, posedWith } from "./motion";
import { armRoom, armsOut, buildRealistic, createRealisticBody, realisticBuilder, realisticModel } from "./realistic";
import { bodyMisses, type MeasurementKey } from "./measurements";

const asset = decodeMakeHuman(MAKEHUMAN_DATA);
const PLUS_66 = { altura: 1660, busto: 1480, cintura: 1320, quadril: 1540 };
const TABELA_M = { busto: 880, cintura: 720, quadril: 900, altura: 1650 };

describe("arquivo do corpo realista", () => {
  it("é pequeno e diz a origem e a licença de cada arquivo (CC0, só dados do MakeHuman)", () => {
    // Base64 de ~1,2 MB de dados (~610 KB comprimido no download).
    expect(MAKEHUMAN_DATA.length).toBeLessThan(1_700_000);
    expect(asset.source.licenca).toBe("CC0 1.0 Universal");
    expect(asset.source.repositorio).toBe("https://github.com/makehumancommunity/makehuman");
    expect(asset.source.arquivos).toContain("3dobjs/base.obj");
    expect(asset.source.arquivos).toContain("rigs/default.mhskel");
    expect(asset.source.arquivos).toContain("rigs/default_weights.mhw");
    // Só arquivos de dados: nada de código (.py) do MakeHuman.
    for (const f of asset.source.arquivos) expect(f).toMatch(/\.(obj|target|mhskel|mhw)$/);
  });

  it("lê a malha, os pesos (somam 1) e os targets", () => {
    expect(asset.drawnCount).toBeGreaterThan(10_000);
    expect(asset.triangles.length % 3).toBe(0);
    for (let i = 0; i < asset.triangles.length; i++) expect(asset.triangles[i]!).toBeLessThan(asset.drawnCount);
    for (let v = 0; v < asset.drawnCount; v += 97) {
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        sum += asset.skinWeights[v * 4 + k]!;
        expect(asset.skinGroups[v * 4 + k]!).toBeLessThan(SKIN_GROUPS.length);
      }
      expect(sum).toBeCloseTo(1, 5);
    }
    for (const id of ["busto", "cintura", "quadril", "masculino", "pesoF", "pesoM"]) expect(asset.targets[id]?.incr.idx.length).toBeGreaterThan(0);
  });
});

describe("ajuste às medidas (mínimos quadrados)", () => {
  const cases = [
    { name: "feminino M", table: TABELA_M, sex: "feminino" as const },
    { name: "plus size", table: { busto: 1100, cintura: 950, quadril: 1150, altura: 1600 }, sex: "feminino" as const },
    { name: "masculino", table: { busto: 1000, cintura: 850, quadril: 980, altura: 1780 }, sex: "masculino" as const },
  ];
  for (const c of cases) {
    it(`${c.name}: busto, cintura e quadril batem a 2%, a altura exata e as outras medidas a 7%`, () => {
      const fit = fitRealistic(asset, c.table, {}, c.sex);
      const want = fit.reading.values;
      const rel = (k: MeasurementKey) => Math.abs(fit.obtained[k] - want[k]) / want[k];
      expect(rel("altura")).toBeLessThan(0.002);
      for (const k of ["busto", "cintura", "quadril"] as const) expect(rel(k), k).toBeLessThan(0.02);
      for (const k of ["entrepernas", "comprimentoDoBraco", "punho", "pescoco", "coxa", "joelho", "tornozelo", "braco"] as const) expect(rel(k), k).toBeLessThan(0.07);
      for (const w of Object.values(fit.weights)) expect(Math.abs(w)).toBeLessThanOrEqual(PARAM_LIMIT);
    });
  }

  it("60+: o ajuste não para no meio do caminho (as voltas saíam todas ~4% menores)", () => {
    const fit = fitRealistic(asset, { altura: 1680, busto: 920, cintura: 740, quadril: 1000 }, { altura: 1646, busto: 957, cintura: 829, quadril: 1020, coxa: 553 });
    expect(bodyMisses(fit.reading.values, fit.obtained)).toEqual([]);
  }, 60_000);

  it("plus grande: o tronco passa do limite dos targets e chega à medida (a cintura de 120 cm saía com 112)", () => {
    for (const [table, sex] of [
      [{ altura: 1660, busto: 1360, cintura: 1200, quadril: 1420 }, "feminino"],
      [PLUS_66, "feminino"],
      [{ altura: 1780, busto: 1400, cintura: 1350, quadril: 1350 }, "masculino"],
    ] as const) {
      const fit = fitRealistic(asset, table, {}, sex);
      for (const k of ["busto", "cintura", "quadril", "altura"] as const) expect(Math.abs(fit.obtained[k] - table[k]) / table[k], `${k} ${table[k]}`).toBeLessThan(0.006);
      for (const k of ["entrepernas", "coxa", "braco"] as const) expect(Math.abs(fit.obtained[k] / fit.reading.values[k] - 1), k).toBeLessThan(0.05);
    }
  }, 60_000);

  it("os braços abrem só em quem tem o quadril largo, até a mão sair da carne", () => {
    expect(armsOut(realisticModel(asset, TABELA_M))).toBe(0);
    const plus = realisticModel(asset, PLUS_66);
    expect(armRoom(plus, 0)).toBeLessThan(0);
    expect(armsOut(plus)).toBeLessThan(25);
    expect(armRoom(plus, armsOut(plus))).toBeGreaterThanOrEqual(12);
  }, 60_000);

  it("no desenho, a pele das pernas não passa do colisor (a coxa aparecia através da saia)", () => {
    const legs = ["coxaE", "canelaE", "coxaD", "canelaD"].map((g) => SKIN_GROUPS.indexOf(g as (typeof SKIN_GROUPS)[number]));
    for (const table of [TABELA_M, PLUS_66])
      for (const pose of ["em-pe", "sentada"] as const) {
        const m = realisticModel(asset, table);
        const { body } = buildRealistic(m, pose);
        const P = body.mesh.display!;
        let worst = 0;
        for (let v = 0; v < P.length / 3; v++) {
          let best = 0;
          for (let k = 1; k < 4; k++) if (m.skinWeights[v * 4 + k]! > m.skinWeights[v * 4 + best]!) best = k;
          if (legs.includes(m.skinGroups[v * 4 + best]!)) worst = Math.max(worst, body.collider.query(P[v * 3]!, P[v * 3 + 1]!, P[v * 3 + 2]!).distance);
        }
        expect(worst, `${table.quadril} ${pose}`).toBeLessThan(3);
      }
  }, 60_000);

  it("plus grande: a pele fica no colisor e a distância cumpre o contrato do Collider", () => {
    const m = realisticModel(asset, PLUS_66);
    const band = Math.max(FABRIC_MAX_THICKNESS, ...Object.values(FABRICS).map((f) => f.thickness)) + TRUSTED_CLEARANCE_MM;
    const h = 0.5;
    for (const pose of ["em-pe", "passo", "bracos-abertos", "sentada"] as const) {
      const { body } = buildRealistic(m, pose);
      const P = body.mesh.positions;
      let outside = 0;
      let worst = 0;
      for (let v = 0; v < P.length / 3; v++) {
        const s = { x: P[v * 3]!, y: P[v * 3 + 1]!, z: P[v * 3 + 2]! };
        const q = body.collider.query(s.x, s.y, s.z);
        if (q.distance > 5) outside++;
        if (v % 5) continue;
        for (let t = 0.5; t <= band; t += 0.5) {
          const p = { x: s.x + q.normal.x * t, y: s.y + q.normal.y * t, z: s.z + q.normal.z * t };
          const d = body.collider.query(p.x, p.y, p.z).distance;
          if (d <= 0 || d > band) continue;
          for (const [ex, ey, ez] of [[h, 0, 0], [-h, 0, 0], [0, h, 0], [0, -h, 0], [0, 0, h], [0, 0, -h]] as const)
            worst = Math.max(worst, (d - body.collider.query(p.x + ex, p.y + ey, p.z + ez).distance) / h);
        }
      }
      if (pose === "em-pe") expect(outside / (P.length / 3)).toBeLessThan(0.04);
      expect(worst, pose).toBeLessThanOrEqual(MAX_OVERESTIMATE);
    }
  }, 60_000);

  it("braço normal por padrão: a volta no meio do braço fica perto da medida (antes saía ~15 cm num corpo M)", () => {
    for (const c of cases) {
      const fit = fitRealistic(asset, c.table, {}, c.sex);
      const J = jointPositions(asset, fit.positions);
      const sides = [
        [J.ombroE, J.cotoveloE],
        [J.ombroD, J.cotoveloD],
      ] as const;
      for (const [sh, el] of sides) {
        const d = Math.hypot(el.x - sh.x, el.y - sh.y, el.z - sh.z);
        const n = { x: (el.x - sh.x) / d, y: (el.y - sh.y) / d, z: (el.z - sh.z) / d };
        const mid = { x: (sh.x + el.x) / 2, y: (sh.y + el.y) / 2, z: (sh.z + el.z) / 2 };
        const volta = hullPerimeter(convexHull(sliceMesh(fit.positions, asset.triangles, null, mid, n, 70)));
        expect(volta / fit.reading.values.braco, c.name).toBeGreaterThan(0.85);
      }
      // O ajuste não precisa ir ao limite do target para chegar no braço.
      expect(Math.abs(fit.weights.braco), c.name).toBeLessThan(1);
    }
  }, 60_000);

  it("medida trocada na tela entra no ajuste (o corpo segue o quadril maior)", () => {
    const a = fitRealistic(asset, TABELA_M);
    const b = fitRealistic(asset, TABELA_M, { quadril: 1000 });
    expect(b.obtained.quadril - a.obtained.quadril).toBeGreaterThan(80);
    expect(Math.abs(b.obtained.quadril - 1000) / 1000).toBeLessThan(0.02);
  }, 30_000);
});

describe("corpo realista", () => {
  const model = realisticModel(asset, TABELA_M);

  it("entra pelo contrato Body: tipo, pés no chão, referências de cima para baixo", () => {
    const body = createRealisticBody(asset, TABELA_M, "em-pe");
    expect(body.kind).toBe("makehuman");
    expect(body.pose).toBe("em-pe");
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 1; i < body.mesh.positions.length; i += 3) {
      minY = Math.min(minY, body.mesh.positions[i]!);
      maxY = Math.max(maxY, body.mesh.positions[i]!);
    }
    expect(Math.abs(minY)).toBeLessThan(15);
    expect(Math.abs(maxY - 1650)).toBeLessThan(20);
    const l = body.landmarks;
    expect(l.crotch.y).toBeLessThan(l.hip.y + 1);
    expect(l.hip.y).toBeLessThan(l.waist.y);
    expect(l.waist.y).toBeLessThan(l.bust.y);
    expect(l.bust.y).toBeLessThan(l.shoulder.y);
    expect(l.shoulder.y).toBeLessThan(l.neck.y);
    for (const chain of [l.legs.left, l.legs.right, l.arms.left, l.arms.right]) {
      expect(chain).toHaveLength(3);
      expect(chain[0]!.y).toBeGreaterThan(chain[1]!.y);
      expect(chain[1]!.y).toBeGreaterThan(chain[2]!.y);
    }
    expect(l.legs.left[0]!.x).toBeGreaterThan(0); // esquerda em +X
    expect(l.shoulderPoints.left.x).toBeGreaterThan(0);
    expect(l.headTop).toBeGreaterThan(l.neck.y);
  });

  it("a pele do tronco fica dentro do colisor (a roupa não deixa o corpo aparecer por baixo)", () => {
    const { body } = buildRealistic(model, "em-pe");
    const P = body.mesh.positions;
    let outside = 0;
    for (let v = 0; v < P.length / 3; v++) if (body.collider.query(P[v * 3]!, P[v * 3 + 1]!, P[v * 3 + 2]!).distance > 5) outside++;
    // Fica de fora só o que o cone não pega: dedos abertos e a ponta do polegar.
    expect(outside / (P.length / 3)).toBeLessThan(0.04);
  });

  it("perto da pele a distância cumpre o contrato do Collider (o simulador pula perguntas com ela)", () => {
    const band = Math.max(FABRIC_MAX_THICKNESS, ...Object.values(FABRICS).map((f) => f.thickness)) + TRUSTED_CLEARANCE_MM;
    const h = 0.5;
    const steps = [
      [h, 0, 0], [-h, 0, 0], [0, h, 0], [0, -h, 0], [0, 0, h], [0, 0, -h],
    ] as const;
    for (const pose of ["em-pe", "passo", "bracos-abertos"] as const) {
      const { body } = buildRealistic(model, pose);
      const P = body.mesh.positions;
      let worst = 0;
      let where = "";
      let checked = 0;
      for (let v = 0; v < P.length / 3; v += 5) {
        const s = { x: P[v * 3]!, y: P[v * 3 + 1]!, z: P[v * 3 + 2]! };
        const n = body.collider.query(s.x, s.y, s.z).normal;
        for (let t = 0.5; t <= band; t += 0.5) {
          const p = { x: s.x + n.x * t, y: s.y + n.y * t, z: s.z + n.z * t };
          const d = body.collider.query(p.x, p.y, p.z).distance;
          if (d <= 0 || d > band) continue;
          checked++;
          for (const [ex, ey, ez] of steps) {
            const rate = (d - body.collider.query(p.x + ex, p.y + ey, p.z + ez).distance) / h;
            if (rate > worst) {
              worst = rate;
              where = `${pose} (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}) d=${d.toFixed(2)}`;
            }
          }
        }
      }
      expect(checked).toBeGreaterThan(1000);
      expect(worst, where).toBeLessThanOrEqual(MAX_OVERESTIMATE);
    }
  }, 60_000);

  it("a malha anda com o esqueleto: o braço sobe no aceno, o tronco fica no lugar", () => {
    const builder = realisticBuilder(model);
    const clip = motionClip("acenar");
    const rest = posedWith(builder, motionPose(clip, 0)).body;
    // A pose do aceno com a mão direita mais alta (o aceno é capturado: o instante não é fixo).
    let best = clip.keys[0]!;
    let bestY = -Infinity;
    for (const k of clip.keys) {
      const y = posedWith(builder, k.pose, { mesh: false }).body.landmarks.arms.right[2]!.y;
      if (y > bestY) [best, bestY] = [k, y];
    }
    const up = posedWith(builder, motionPose(clip, best.t)).body;
    // Punho direito (−X) bem acima do ombro; o esquerdo embaixo, perto de onde estava (o aceno capturado mexe um pouco o outro braço).
    expect(up.landmarks.arms.right[2]!.y).toBeGreaterThan(up.landmarks.shoulderPoints.right.y);
    expect(Math.abs(up.landmarks.arms.left[2]!.y - rest.landmarks.arms.left[2]!.y)).toBeLessThan(60);
    expect(up.landmarks.arms.left[2]!.y).toBeLessThan(up.landmarks.waist.y);
    expect(Math.abs(up.landmarks.waist.y - rest.landmarks.waist.y)).toBeLessThan(30); // as pernas capturadas dobram um pouco e o corpo desce até o pé tocar o chão
    // A malha vai junto: há pele do lado direito bem acima do ombro (a mão e o antebraço do aceno, na altura do rosto).
    const shoulder = up.landmarks.shoulderPoints.right;
    let raised = 0;
    for (let i = 0; i < up.mesh.positions.length; i += 3) if (up.mesh.positions[i]! < shoulder.x * 0.5 && up.mesh.positions[i + 1]! > shoulder.y + 100) raised++;
    expect(raised).toBeGreaterThan(300);
    // Os ossos do corpo (o atrito contra a pele que anda) saem das referências, como no manequim.
    // Com os pés guiados há os ossos do pé a mais que em pé, os mesmos em todo quadro do meio do clipe.
    const middle = posedWith(builder, motionPose(clip, motionDuration(clip) / 2), { mesh: false }).body;
    expect(bodyBones(up)).toHaveLength(bodyBones(middle).length);
    expect(bodyBones(up).length).toBeGreaterThan(bodyBones(rest).length);
  });

  it("deitar gira o corpo inteiro e o apoia no chão", () => {
    const builder = realisticBuilder(model);
    const lying = posedWith(builder, motionPose(motionClip("deitar"), 2.5), { mesh: false }).body;
    let below = 0;
    for (let x = -300; x <= 300; x += 50) for (let z = -1800; z <= 300; z += 50) if (lying.collider.query(x, -5, z).distance < 0) below++;
    expect(below).toBe(0);
    expect(lying.collider.query(0, 300, -800).distance).toBeLessThan(200);
  });
});

describe("gestante no corpo realista", () => {
  const plain = realisticModel(asset, TABELA_M);
  /** Volta do tronco na altura y: corte da malha em repouso (sem as mãos: só triângulos dentro da largura do quadril). */
  const perimeter = (model: ReturnType<typeof realisticModel>, y: number) => {
    const P = model.rest;
    const T = model.triangles;
    const half = model.sections.hip.halfWidth + 5;
    const mask = new Uint8Array(T.length / 3);
    for (let t = 0; t < mask.length; t++) mask[t] = [0, 1, 2].every((k) => Math.abs(P[T[t * 3 + k]! * 3]!) < half) ? 1 : 0;
    return hullPerimeter(convexHull(sliceMesh(P, T, mask, { x: 0, y, z: 0 }, { x: 0, y: 1, z: 0 })));
  };
  /** O ponto mais atrás das costas, perto do meio, na altura y (malha em repouso). */
  const backAt = (model: ReturnType<typeof realisticModel>, y: number) => {
    const P = model.rest;
    let minZ = Infinity;
    for (let v = 0; v < P.length / 3; v++) if (Math.abs(P[v * 3 + 1]! - y) < 8 && Math.abs(P[v * 3]!) < 60) minZ = Math.min(minZ, P[v * 3 + 2]!);
    return minZ;
  };

  it("a barriga cresce com o controle e a volta no ponto mais saliente bate com o pedido", () => {
    const sizes = [1000, 1150, 1300];
    const models = sizes.map((b) => realisticModel(asset, TABELA_M, {}, "feminino", { belly: b }));
    models.forEach((m, i) => {
      expect(m.belly, `barriga de ${sizes[i]} mm`).not.toBeNull();
      expect(Math.abs(m.belly!.obtained - sizes[i]!) / sizes[i]!).toBeLessThan(0.01);
    });
    // A frente avança mais a cada passo do controle.
    const front = models.map((m) => m.sections.belly!.centerZ + m.sections.belly!.halfDepth);
    expect(front[1]! - front[0]!).toBeGreaterThan(20);
    expect(front[2]! - front[1]!).toBeGreaterThan(20);
    expect(perimeter(models[2]!, models[2]!.belly!.y)).toBeGreaterThan(perimeter(plain, models[2]!.belly!.y) + 250);
  });

  it("busto, quadril e costas ficam onde estavam; o corpo leva o ponto da barriga", () => {
    const m = realisticModel(asset, TABELA_M, {}, "feminino", { belly: 1200 });
    expect(Math.abs(m.fit.obtained.busto - plain.fit.obtained.busto)).toBeLessThan(3);
    expect(Math.abs(m.fit.obtained.quadril - plain.fit.obtained.quadril)).toBeLessThan(3);
    expect(Math.abs(backAt(m, m.belly!.y) - backAt(plain, m.belly!.y))).toBeLessThan(4);
    const body = buildRealistic(m, "em-pe").body;
    expect(body.landmarks.belly).toBeDefined();
    expect(buildRealistic(plain, "em-pe").body.landmarks.belly).toBeUndefined();
  });

  it("menor que a volta do corpo ali: nada muda", () => {
    const m = realisticModel(asset, TABELA_M, {}, "feminino", { belly: 600 });
    expect(m.belly).toBeNull();
    expect(m.rest).toEqual(plain.rest);
  });

  it("a barriga fica dentro do colisor e perto dela a distância cumpre o contrato do Collider", () => {
    const m = realisticModel(asset, TABELA_M, {}, "feminino", { belly: 1250 });
    const { body } = buildRealistic(m, "em-pe");
    const P = body.mesh.positions;
    const B = body.landmarks.belly!;
    const band = Math.max(FABRIC_MAX_THICKNESS, ...Object.values(FABRICS).map((f) => f.thickness)) + TRUSTED_CLEARANCE_MM;
    const h = 0.5;
    const steps = [[h, 0, 0], [-h, 0, 0], [0, h, 0], [0, -h, 0], [0, 0, h], [0, 0, -h]] as const;
    let outside = 0;
    let front = 0;
    let worst = 0;
    for (let v = 0; v < P.length / 3; v++) {
      const s = { x: P[v * 3]!, y: P[v * 3 + 1]!, z: P[v * 3 + 2]! };
      // A barriga: a frente do tronco a até 15 cm da altura do ponto mais saliente.
      if (Math.abs(s.y - B.y) > 150 || s.z < B.centerZ) continue;
      front++;
      const q = body.collider.query(s.x, s.y, s.z);
      if (q.distance > 5) outside++;
      for (let t = 0.5; t <= band; t += 0.5) {
        const p = { x: s.x + q.normal.x * t, y: s.y + q.normal.y * t, z: s.z + q.normal.z * t };
        const d = body.collider.query(p.x, p.y, p.z).distance;
        if (d <= 0 || d > band) continue;
        for (const [ex, ey, ez] of steps) worst = Math.max(worst, (d - body.collider.query(p.x + ex, p.y + ey, p.z + ez).distance) / h);
      }
    }
    expect(front).toBeGreaterThan(80);
    expect(outside / front).toBeLessThan(0.04);
    expect(worst).toBeLessThanOrEqual(MAX_OVERESTIMATE);
  });

  it("a saia de teste costura e não atravessa a barriga", () => {
    const m = realisticModel(asset, TABELA_M, {}, "feminino", { belly: 1050 });
    const { body } = buildRealistic(m, "em-pe");
    const { pieces, seams, foldLine } = garmentAtSize(saia(), "M");
    const meshes = pieces.map((p) => meshPiece(p, { spacing: 30, mirror: foldLine[p.id] }));
    const initial = placeGarment(meshes.map((mesh, i) => ({ mesh, placement: pieces[i]!.placement!, half: pieceHalf(pieces[i]!) })), body.landmarks, body.collider);
    const sim = createSimulation(meshes.map((mesh, i) => ({ mesh, initial: initial[i] })), {
      fabric: FABRICS.planoLeve,
      seams,
      colliders: [body.collider, floorCollider(0)],
      iterations: 2,
      sewingTime: 2,
    });
    for (let f = 0; f < 4 * 60; f++) sim.step();
    let closest = Infinity;
    for (let i = 0; i < sim.vertexCount; i++) closest = Math.min(closest, body.collider.query(sim.positions[i * 3]!, sim.positions[i * 3 + 1]!, sim.positions[i * 3 + 2]!).distance);
    expect(sim.positions.every(Number.isFinite)).toBe(true);
    expect(sim.seamGap()).toBeLessThan(2);
    expect(closest).toBeGreaterThan(FABRICS.planoLeve.thickness - 0.5);
  }, 120_000);
});

describe("membro cortado e salto no corpo realista", () => {
  it("corte em 0 tira o membro do colisor e da malha; corte em 1,5 fica no meio da corrente", () => {
    const whole = realisticModel(asset, TABELA_M);
    expect(whole.cones).toHaveLength(12);
    const cut = realisticModel(asset, TABELA_M, {}, "feminino", { limbs: { leftArm: 0 } });
    expect(cut.cones).toHaveLength(9);
    expect(cut.cones.map((c) => c.group)).not.toContain("bracoE");
    expect(cut.cones.map((c) => c.group)).not.toContain("maoE");
    const half = realisticModel(asset, TABELA_M, {}, "feminino", { limbs: { leftLeg: 1.5 } });
    expect(half.cones).toHaveLength(11);
    expect(half.cones.map((c) => c.group)).toContain("coxaE");
    expect(half.cones.map((c) => c.group)).toContain("canelaE");
    expect(half.cones.map((c) => c.group)).not.toContain("peE");
    const body = buildRealistic(cut, "em-pe").body;
    expect(body.landmarks.arms.left).toHaveLength(3);
  });
  it("salto de 80 mm sobe o corpo em 80 mm; salto zero e o corpo de sempre", () => {
    const plain = buildRealistic(realisticModel(asset, TABELA_M), "em-pe");
    const heeled = buildRealistic(realisticModel(asset, TABELA_M, {}, "feminino", { heel: 80 }), "em-pe");
    expect(heeled.body.landmarks.headTop! - plain.body.landmarks.headTop!).toBeCloseTo(80, 0);
    expect(heeled.shift - plain.shift).toBeCloseTo(-80, 0);
  });
});

describe("colisor das pernas do corpo realista", () => {
  // A Prova media pressão contra o colisor: um cone mais grosso que a perna
  // desenhada esticava a calça onde ela estava solta (docs/13, 15/12/2026).
  const model = realisticModel(asset, TABELA_M);
  const [, knee, ankle] = model.legRadii;

  it("a canela tem a grossura da perna no joelho e no tornozelo, não a distância da articulação à carne", () => {
    for (const s of ["E", "D"]) {
      const shin = model.cones.find((c) => c.group === `canela${s}`)!;
      const thigh = model.cones.find((c) => c.group === `coxa${s}`)!;
      // Antes: 108 mm no joelho (a perna tem 54 mm) e 65 mm no tornozelo (33 mm).
      expect(shin.r1).toBeLessThan(knee * 1.35);
      expect(shin.r2).toBeLessThan(ankle * 1.35);
      expect(thigh.r2).toBeLessThan(knee * 1.35);
    }
  });

  it("a pele desenhada do calcanhar não passa do colisor (atravessava a barra da calça); os dedos ficam como são", () => {
    for (const sex of ["feminino", "masculino"] as const) {
      const { body } = buildRealistic(realisticModel(asset, TABELA_M, {}, sex), "em-pe");
      const skin = body.mesh.display!;
      const plain = body.mesh.positions;
      const joint = body.landmarks.legs.left[2]!;
      let before = -Infinity;
      let after = -Infinity;
      for (let i = 0; i < skin.length; i += 3) {
        const [x, y, z] = [plain[i]!, plain[i + 1]!, plain[i + 2]!];
        if (y > joint.y + 60) continue;
        if (z > joint.z + 75) {
          expect(Math.hypot(skin[i]! - x, skin[i + 1]! - y, skin[i + 2]! - z)).toBeLessThan(1e-3);
        } else if (z < joint.z + 10) {
          before = Math.max(before, body.collider.query(x, y, z).distance);
          after = Math.max(after, body.collider.query(skin[i]!, skin[i + 1]!, skin[i + 2]!).distance);
        }
      }
      expect(before, sex).toBeGreaterThan(4);
      expect(after, sex).toBeLessThan(1.5);
    }
  });

  it("o pé tem a grossura do pé: a volta do colisor passa pouco da da pele (Fase 13.12)", () => {
    // Antes era um cone só: 530 mm a 6 cm do chão (a pele tem 312) e 440 a 8 cm (255).
    for (const sex of ["feminino", "masculino"] as const) {
      const { body } = buildRealistic(realisticModel(asset, TABELA_M, {}, sex), "em-pe");
      const p = body.mesh.positions;
      const tri = body.mesh.indices;
      // Só a perna esquerda (x > 5).
      const mask = Uint8Array.from({ length: tri.length / 3 }, (_, t) => ([0, 1, 2].every((c) => p[tri[t * 3 + c]! * 3]! > 5) ? 1 : 0));
      for (const y of [60, 80, 100]) {
        const skin = hullPerimeter(convexHull(sliceMesh(p, tri, mask, { x: 130, y, z: 30 }, { x: 0, y: 1, z: 0 }, 400)));
        const pts: number[] = [];
        for (let x = 5; x < 320; x += 3) for (let z = -150; z < 320; z += 3) if (body.collider.query(x, y, z).distance < 0) pts.push(x, z);
        const solid = hullPerimeter(convexHull(pts));
        expect(solid / skin, `${sex}, y ${y}: colisor ${Math.round(solid)}, pele ${Math.round(skin)}`).toBeLessThan(1.4);
        expect(solid / skin, `${sex}, y ${y}`).toBeGreaterThan(0.95);
      }
    }
  }, 60_000);

  it("o pé cortado no meio segue com o cone único; o inteiro usa os cones finos", () => {
    const groups = (m: typeof model) => m.solid.filter((c) => c.group === "peE").length;
    expect(groups(model)).toBe(6);
    expect(groups(realisticModel(asset, TABELA_M, {}, "feminino", { limbs: { leftLeg: 2.5 } }))).toBe(1);
    expect(groups(realisticModel(asset, TABELA_M, {}, "feminino", { limbs: { leftLeg: 1.5 } }))).toBe(0);
  }, 60_000);

  it("a pele das pernas fica no máximo 10 mm fora do colisor, em pé, no passo e sentada", () => {
    const leg = new Set(["coxaE", "canelaE", "peE", "coxaD", "canelaD", "peD"].map((g) => SKIN_GROUPS.indexOf(g as (typeof SKIN_GROUPS)[number])));
    const n = model.rest.length / 3;
    const isLeg = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      let best = 0;
      for (let k = 1; k < 4; k++) if (model.skinWeights[i * 4 + k]! > model.skinWeights[i * 4 + best]!) best = k;
      isLeg[i] = leg.has(model.skinGroups[i * 4 + best]!) ? 1 : 0;
    }
    for (const pose of ["em-pe", "passo", "sentada"] as const) {
      const { body } = buildRealistic(model, pose);
      const p = body.mesh.positions;
      const outside: number[] = [];
      for (let i = 0; i < n; i++) {
        if (!isLeg[i]) continue;
        outside.push(body.collider.query(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!).distance);
      }
      outside.sort((a, b) => a - b);
      expect(outside[Math.floor(outside.length * 0.98)]!, pose).toBeLessThan(10);
    }
  });
});
