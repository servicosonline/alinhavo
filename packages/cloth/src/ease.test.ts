import { describe, expect, it } from "vitest";
import { edgeNames, garmentAtSize } from "@alinhavo/geometry";
import { createMannequin } from "./body/mannequin";
import { floorCollider } from "./collider";
import { crotchReading, crotchSeam, crotchSection } from "./crotch";
import { easeMask, easePlanes, easeReadings, garmentCut, restPositions } from "./ease";
import { FABRICS } from "./fabrics";
import { meshPiece } from "./mesh";
import { pieceHalf, placeGarment } from "./place";
import { createSimulation } from "./simulation";
import { SIT_MARGIN, sitReading } from "./sit";
import { calca } from "./test-garments";

/** Tubo de raio `r` em volta do eixo Y feito de um retângulo `width` × 200 mm do tecido plano (uma faixa de triângulos). */
function tube(width: number, r: number, segments = 48) {
  const positions: number[] = [];
  const rest: number[] = [];
  const triangles: number[] = [];
  for (let k = 0; k <= segments; k++) {
    const a = (k / segments) * 2 * Math.PI;
    for (const y of [0, 200]) {
      positions.push(Math.cos(a) * r, y, Math.sin(a) * r);
      rest.push((k / segments) * width, y);
    }
  }
  for (let k = 0; k < segments; k++) {
    const i = k * 2;
    triangles.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
  }
  return { positions, rest, triangles, triCount: triangles.length / 3, mask: new Uint8Array(positions.length / 3).fill(1) };
}

describe("folga por região", () => {
  it("a volta da roupa é medida no molde: não depende do raio em que o tecido assentou", () => {
    const plane = { o: { x: 0, y: 100, z: 0 }, n: { x: 0, y: 1, z: 0 } };
    for (const r of [100, 125, 140]) {
      // O mesmo retângulo de 80 cm: esticado num tubo justo ou franzido num largo, a volta no molde é 80 cm.
      const t = tube(800, r);
      const cut = garmentCut(t.positions, t.triangles, t.triCount, t.rest, t.mask, plane);
      expect(cut.length).toBeCloseTo(800, 0);
      expect(cut.coverage).toBe(1);
    }
  });

  it("meia volta cobre metade do ângulo (não conta como folga)", () => {
    const t = tube(400, 100, 48);
    const half = t.triangles.slice(0, t.triangles.length / 2);
    const cut = garmentCut(t.positions, half, half.length / 3, t.rest, t.mask, { o: { x: 0, y: 100, z: 0 }, n: { x: 0, y: 1, z: 0 } });
    expect(cut.coverage).toBeLessThan(0.6);
  });

  it("a calça de teste no manequim: folga na cintura, no quadril, na coxa, no joelho e na boca, pelo molde", () => {
    const body = createMannequin({ busto: 880, cintura: 720, quadril: 900, altura: 1650 }, "em-pe");
    const garment = garmentAtSize(calca(), "M");
    const { pieces, seams, foldLine } = garment;
    const meshes = pieces.map((p) => meshPiece(p, { spacing: 30, mirror: foldLine[p.id] }));
    const initial = placeGarment(meshes.map((mesh, i) => ({ mesh, placement: pieces[i]!.placement!, half: pieceHalf(pieces[i]!) })), body.landmarks);
    const sim = createSimulation(
      meshes.map((mesh, i) => ({ mesh, initial: initial[i] })),
      { fabric: FABRICS.planoLeve, seams, colliders: [body.collider, floorCollider(0)], iterations: 2, sewingTime: 2 },
    );
    for (let f = 0; f < 240; f++) sim.step();
    const mask = easeMask(meshes, pieces.map((p) => p.placement));
    // Bordas como o Worker monta (lib/prova/edges.ts): cada par de vértices da borda e o segmento do molde dono dele.
    const list: string[] = [];
    const lines: number[] = [];
    const owner: number[] = [];
    for (const mesh of meshes) {
      const off = sim.pieceOffset.get(mesh.pieceId)!;
      for (let b = 0; b < mesh.boundaryCount; b++) {
        const o = garment.origin[mesh.pieceId]![mesh.boundarySegment[b]!]!;
        const key = `${garment.source[mesh.pieceId]}#${o.segment}`;
        if (!list.includes(key)) list.push(key);
        lines.push(off + b, off + ((b + 1) % mesh.boundaryCount));
        owner.push(list.indexOf(key));
      }
    }
    const readings = easeReadings(easePlanes(body), body, sim.positions, sim.triangles, sim.triangles.length / 3, restPositions(meshes), mask, { lines, owner });
    const by = Object.fromEntries(readings.map((r) => [r.region, r]));
    // Calça sem manga e sem busto.
    expect(by.busto).toBeUndefined();
    expect(by.braco).toBeUndefined();
    for (const region of ["cintura", "quadril", "coxa", "joelho", "boca"]) expect(by[region], region).toBeDefined();
    // Boca: barra da frente (19 cm) + barra das costas (21 cm) = 40 cm por perna; a calça chega ao chão, então é medida 2 cm acima do tornozelo, onde a perna é um pouco mais larga.
    expect(by.boca!.garment).toBeGreaterThan(385);
    expect(by.boca!.garment).toBeLessThan(440);
    // Joelho do manequim pela fita, perto de 2πr no joelho.
    const knee = body.landmarks.legs.left[1]!;
    expect(Math.abs(by.joelho!.body - 2 * Math.PI * knee.r) / (2 * Math.PI * knee.r)).toBeLessThan(0.1);
    // Quadril: a volta da roupa sai do molde (frente + costas, × 2), entre 90 e 105 cm nesta calça.
    expect(by.quadril!.garment).toBeGreaterThan(900);
    expect(by.quadril!.garment).toBeLessThan(1050);
    for (const r of readings) {
      expect(r.ease).toBeCloseTo(r.garment - r.body, 6);
      // Tecido plano não veste menor que o corpo além do que estica (e 1 cm de sobra).
      expect(r.ease, r.region).toBeGreaterThan(-FABRICS.planoLeve.maxStretch * r.body - 10);
    }
    // Esta calça assenta abaixo da linha da cintura: a leitura diz quanto.
    expect(by.cintura!.below).toBeGreaterThan(10);
    // No joelho de uma perna: a lateral e o entrepernas da frente e das costas, uma vez cada.
    const joelho = Object.fromEntries(by.joelho!.crossings.map((c) => [list[c.edge], c.count]));
    expect(joelho).toEqual({ "frente#2": 1, "frente#4": 1, "costas#2": 1, "costas#4": 1 });

    // A volta no molde (folga sentada) contra a vestida, no mesmo corpo: a perda fica dentro da margem do veredito.
    const flat = sitReading(body, body, meshes.map((mesh, i) => ({ mesh, placement: pieces[i]!.placement!, half: pieceHalf(pieces[i]!) })), 0.05).rows;
    for (const region of ["quadril", "coxa"] as const) {
      const onPattern = flat.find((r) => r.region === region)!.garment;
      expect(by[region]!.garment, region).toBeGreaterThan(onPattern * (1 - SIT_MARGIN));
      expect(by[region]!.garment, region).toBeLessThan(onPattern * 1.06);
    }

    // Gancho: a costura da frente (~29 cm) mais a das costas (~34 cm) contra a volta do corpo entre os mesmos pontos.
    const names = edgeNames(calca());
    const isCrotch = (id: string, segment: number) => {
      const o = garment.origin[id]![segment]!;
      return names[garment.source[id]!]![o.segment]?.startsWith("gancho") ?? false;
    };
    const seam = crotchSeam(meshes, sim.pieceOffset, isCrotch)!;
    const gancho = crotchReading(seam, crotchSection(body), body, sim.positions)!;
    expect(gancho.garment).toBeGreaterThan(620);
    expect(gancho.garment).toBeLessThan(640);
    expect(gancho.body).toBeGreaterThan(500);
    expect(gancho.body).toBeLessThan(760);
    expect(gancho.ease).toBeCloseTo(gancho.garment - gancho.body, 6);
    // O gancho da roupa fica abaixo do gancho do corpo, a poucos centímetros.
    expect(gancho.drop).toBeGreaterThan(0);
    expect(gancho.drop).toBeLessThan(80);
  }, 120_000);
});
