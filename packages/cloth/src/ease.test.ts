import { describe, expect, it } from "vitest";
import { edgeNames, garmentAtSize, moveEdgesAt, segmentLengths, type PatternDocument } from "@alinhavo/geometry";
import { createMannequin } from "./body/mannequin";
import { floorCollider } from "./collider";
import { crotchReading, crotchSeam, crotchSection } from "./crotch";
import { easeMask, easePlanes, easeReadings, garmentCut, restPositions } from "./ease";
import { FABRICS } from "./fabrics";
import { meshPiece } from "./mesh";
import { pieceHalf, placeGarment } from "./place";
import { createSimulation } from "./simulation";
import { SIT_MARGIN, sitReading } from "./sit";
import { calca, testEaseEdges } from "./test-garments";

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
    const doc = calca();
    const garment = garmentAtSize(doc, "M");
    const { pieces, seams, foldLine } = garment;
    const meshes = pieces.map((p) => meshPiece(p, { spacing: 30, mirror: foldLine[p.id] }));
    const initial = placeGarment(meshes.map((mesh, i) => ({ mesh, placement: pieces[i]!.placement!, half: pieceHalf(pieces[i]!) })), body.landmarks);
    const sim = createSimulation(
      meshes.map((mesh, i) => ({ mesh, initial: initial[i] })),
      { fabric: FABRICS.planoLeve, seams, colliders: [body.collider, floorCollider(0)], iterations: 2, sewingTime: 2 },
    );
    for (let f = 0; f < 240; f++) sim.step();
    const mask = easeMask(meshes, pieces.map((p) => p.placement));
    // Bordas como o Worker monta (lib/prova/edges.ts), com as do gancho marcadas pelo nome.
    const edges = testEaseEdges(doc, garment, meshes, sim.pieceOffset);
    const { list } = edges;
    const readings = easeReadings(easePlanes(body), body, sim.positions, sim.triangles, sim.triangles.length / 3, restPositions(meshes), mask, edges);
    const by = Object.fromEntries(readings.map((r) => [r.region, r]));
    // Calça sem manga e sem busto.
    expect(by.busto).toBeUndefined();
    expect(by.braco).toBeUndefined();
    for (const region of ["cintura", "quadril", "gancho", "coxa", "joelho", "boca"]) expect(by[region], region).toBeDefined();
    // Na ordem de EASE_REGIONS: o gancho entre o quadril e a coxa.
    expect(readings.map((r) => r.region)).toEqual(["cintura", "quadril", "gancho", "coxa", "joelho", "boca"]);
    // Boca: barra da frente (19 cm) + barra das costas (21 cm) = 40 cm por perna; a calça chega ao chão, então é medida 2 cm acima do tornozelo, onde a perna é um pouco mais larga.
    expect(by.boca!.garment).toBeGreaterThan(385);
    expect(by.boca!.garment).toBeLessThan(440);
    // Joelho do manequim pela fita, perto de 2πr no joelho.
    const knee = body.landmarks.legs.left[1]!;
    expect(Math.abs(by.joelho!.body - 2 * Math.PI * knee.r) / (2 * Math.PI * knee.r)).toBeLessThan(0.1);
    // Quadril: a volta da roupa sai do molde (frente + costas, × 2), entre 90 e 105 cm nesta calça.
    expect(by.quadril!.garment).toBeGreaterThan(900);
    expect(by.quadril!.garment).toBeLessThan(1050);
    // Gancho: a costura do gancho no molde (frente 29,4 cm + costas 33,8 cm) contra o corpo da cintura da frente
    // à das costas. O gancho do manequim é longo (~78 cm): a calça desce até a costura do gancho esticar, então a
    // falta é o dobro do quanto ela desceu da cintura (na frente e nas costas).
    const lens = (piece: string) => segmentLengths(doc.pieces.find((p) => p.id === piece)!);
    expect(by.gancho!.garment).toBeCloseTo(lens("frente")[5]! + lens("costas")[1]!, -1);
    expect(by.gancho!.body).toBeGreaterThan(740);
    expect(by.gancho!.body).toBeLessThan(820);
    expect(Math.abs(by.gancho!.ease + 2 * by.cintura!.below!)).toBeLessThan(30);
    // Subir a cintura da frente e a das costas alonga o gancho.
    expect(by.gancho!.crossings.map((c) => [list[c.edge], c.count])).toEqual([["frente#0", 1], ["costas#0", 1]]);
    for (const r of readings) {
      expect(r.ease).toBeCloseTo(r.garment - r.body, 6);
      // O gancho é um comprimento: a calça desce em vez de esticar, então ele não entra na regra das voltas abaixo.
      if (r.region === "gancho") continue;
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

  it("o braço é medido só no braço: no manequim, perto de 2πr (o tronco ao lado não entra)", () => {
    const body = createMannequin({ busto: 880, cintura: 720, quadril: 900, altura: 1650 }, "em-pe");
    const [shoulder, elbow] = body.landmarks.arms.left;
    const r = shoulder!.r + (elbow!.r - shoulder!.r) * 0.4;
    const bracos = easePlanes(body).filter((p) => p.region === "braco");
    expect(bracos).toHaveLength(2);
    for (const b of bracos) expect(Math.abs(b.body - 2 * Math.PI * r) / (2 * Math.PI * r)).toBeLessThan(0.08);
  });

  it("estreitar só o joelho (Fase 10.5): a volta do joelho cai perto do pedido, o quadril não muda no molde e a boca muda pouco", () => {
    const body = createMannequin({ busto: 880, cintura: 720, quadril: 900, altura: 1650 }, "em-pe");
    const read = (doc: PatternDocument) => {
      const garment = garmentAtSize(doc, "M");
      const { pieces, seams, foldLine } = garment;
      const meshes = pieces.map((p) => meshPiece(p, { spacing: 30, mirror: foldLine[p.id] }));
      const initial = placeGarment(meshes.map((mesh, i) => ({ mesh, placement: pieces[i]!.placement!, half: pieceHalf(pieces[i]!) })), body.landmarks);
      const sim = createSimulation(
        meshes.map((mesh, i) => ({ mesh, initial: initial[i] })),
        { fabric: FABRICS.planoLeve, seams, colliders: [body.collider, floorCollider(0)], iterations: 2, sewingTime: 2 },
      );
      for (let f = 0; f < 240; f++) sim.step();
      const edges = testEaseEdges(doc, garment, meshes, sim.pieceOffset);
      const mask = easeMask(meshes, pieces.map((p) => p.placement));
      const readings = easeReadings(easePlanes(body), body, sim.positions, sim.triangles, sim.triangles.length / 3, restPositions(meshes), mask, edges);
      return { by: Object.fromEntries(readings.map((r) => [r.region, r])), list: edges.list, gap: sim.seamGap() };
    };
    const doc = calca();
    const before = read(doc);
    const joelho = before.by.joelho!;
    // As 4 bordas (lateral e entrepernas da frente e das costas), cada uma num lugar só.
    expect(joelho.crossings).toHaveLength(4);
    for (const c of joelho.crossings) {
      expect(c.at).toHaveLength(1);
      expect(c.at![0]!).toBeGreaterThan(0.2);
      expect(c.at![0]!).toBeLessThan(0.8);
    }
    // Estreitar 4 cm na volta: 1 cm em cada borda.
    const moves = joelho.crossings.map((c) => {
      const [piece, segment] = before.list[c.edge]!.split("#");
      return { edge: { piece: piece!, segment: Number(segment) }, at: c.at![0]!, mm: -10 };
    });
    const { doc: narrowed, applied } = moveEdgesAt(doc, moves);
    expect(applied).toHaveLength(4);
    // Lateral e entrepernas ganham um ponto em cada parte (a costurada usa o da vizinha).
    for (const id of ["frente", "costas"]) {
      expect(narrowed.pieces.find((p) => p.id === id)!.outline.length).toBe(doc.pieces.find((p) => p.id === id)!.outline.length + 2);
    }
    const after = read(narrowed);
    expect(after.gap).toBeLessThan(5);
    expect(after.by.joelho!.garment - joelho.garment).toBeGreaterThan(-48);
    expect(after.by.joelho!.garment - joelho.garment).toBeLessThan(-32);
    // O quadril e a cintura não mudam no molde: os pontos de cima da lateral e da entrepernas e as curvas do quadril.
    for (const id of ["frente", "costas"]) {
      const a = doc.pieces.find((p) => p.id === id)!;
      const b = narrowed.pieces.find((p) => p.id === id)!;
      for (const [name, pt] of Object.entries(a.points)) expect(b.points[name], `${id}.${name}`).toEqual(pt);
    }
    // A calça assenta uns mm diferente a cada molde, e as voltas perto do gancho mudam rápido com a altura: o
    // quadril na Prova varia um pouco por isso, não pelo molde.
    expect(Math.abs(after.by.quadril!.garment - before.by.quadril!.garment)).toBeLessThan(15);
    // A boca fica 2 cm acima do tornozelo, ainda na transição do joelho à barra: muda bem menos que o joelho.
    const knee = after.by.joelho!.garment - joelho.garment;
    expect(Math.abs(after.by.boca!.garment - before.by.boca!.garment)).toBeLessThan(Math.abs(knee) * 0.4);
  }, 120_000);
});
