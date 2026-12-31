import { describe, expect, it } from "vitest";
import { MAKEHUMAN_DATA } from "./makehuman-data";
import { decodeMakeHuman } from "./makehuman";
import { BODY_INSET, createRealisticBody, dressedRest, realisticCover, realisticModel } from "./realistic";
import { createMannequin } from "./mannequin";
import type { Body } from "./types";

// Corpo realista vestido (Fase 10.4): body neutro pintado na malha.

const asset = decodeMakeHuman(MAKEHUMAN_DATA);
const TABELA_M = { busto: 880, cintura: 720, quadril: 900, altura: 1650 };

type V = { x: number; y: number; z: number };
const at = (b: Body, i: number): V => ({ x: b.mesh.positions[i * 3]!, y: b.mesh.positions[i * 3 + 1]!, z: b.mesh.positions[i * 3 + 2]! });
const drawn = (b: Body) => {
  const used = new Uint8Array(b.mesh.positions.length / 3);
  for (const i of b.mesh.indices) used[i] = 1;
  return used;
};

/** O vértice desenhado mais perto de p. */
function nearest(b: Body, p: V): number {
  const used = drawn(b);
  let best = -1;
  let d = Infinity;
  for (let i = 0; i < used.length; i++) {
    if (!used[i]) continue;
    const q = at(b, i);
    const e = (q.x - p.x) ** 2 + (q.y - p.y) ** 2 + (q.z - p.z) ** 2;
    if (e < d) [d, best] = [e, i];
  }
  return best;
}

const distToSegment = (p: V, a: V, b: V) => {
  const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y + (p.z - a.z) * ab.z) / (ab.x ** 2 + ab.y ** 2 + ab.z ** 2 || 1)));
  return Math.hypot(p.x - a.x - ab.x * t, p.y - a.y - ab.y * t, p.z - a.z - ab.z * t);
};

describe("corpo realista vestido", () => {
  for (const sex of ["feminino", "masculino"] as const) {
    it(`${sex}: o body cobre o busto e o quadril, e não os braços, as pernas abaixo da virilha nem a cabeça`, () => {
      const b = createRealisticBody(asset, TABELA_M, "em-pe", {}, { sex });
      const cover = b.mesh.cover!;
      expect(cover.length).toBe(b.mesh.positions.length / 3);
      const L = b.landmarks;
      // Frente do busto e frente do quadril, no centro.
      expect(cover[nearest(b, { x: 0, y: L.bust.y, z: L.bust.centerZ + L.bust.halfDepth })]).toBe(1);
      expect(cover[nearest(b, { x: 0, y: L.hip.y, z: L.hip.centerZ + L.hip.halfDepth })]).toBe(1);
      expect(cover[nearest(b, { x: 0, y: L.hip.y, z: L.hip.centerZ - L.hip.halfDepth })]).toBe(1);
      const used = drawn(b);
      for (let i = 0; i < used.length; i++) {
        if (!used[i] || !cover[i]) continue;
        const p = at(b, i);
        expect(p.y, "abaixo da virilha").toBeGreaterThan(L.crotch.y - 40);
        expect(p.y, "no pescoço").toBeLessThan(L.neck.y);
        for (const arm of [L.arms.left, L.arms.right]) {
          // Do cotovelo para baixo o braço fica todo de fora.
          expect(distToSegment(p, arm[1]!, arm[2]!), "no antebraço").toBeGreaterThan(arm[1]!.r * 0.9);
        }
      }
    }, 60_000);
  }

  it("vale por índice em outra pose (mesmo número de vértices) e o manequim não leva body", () => {
    const pe = createRealisticBody(asset, TABELA_M, "em-pe");
    const sentada = createRealisticBody(asset, TABELA_M, "sentada");
    expect(sentada.mesh.cover).toEqual(pe.mesh.cover);
    expect(sentada.mesh.positions.length).toBe(pe.mesh.positions.length);
    expect(sentada.mesh.display!.length).toBe(sentada.mesh.positions.length);
    expect(createMannequin(TABELA_M, "em-pe").mesh.cover).toBeUndefined();
  }, 60_000);

  it("o body fica para dentro da pele (alisado e recolhido), e a pele de fora não muda (menos os dedos, das mãos relaxadas)", () => {
    const model = realisticModel(asset, TABELA_M);
    const cover = realisticCover(model);
    const drawn = dressedRest(model);
    // Na frente do busto, o body está atrás da pele original.
    const S = model.sections;
    let front = -1;
    for (let v = 0; v < cover.length; v++) {
      if (!cover[v] || Math.abs(model.rest[v * 3 + 1]! - S.bust.y) > 10 || Math.abs(model.rest[v * 3]!) > 15) continue;
      if (front < 0 || model.rest[v * 3 + 2]! > model.rest[front * 3 + 2]!) front = v;
    }
    expect(front).toBeGreaterThanOrEqual(0);
    expect(drawn[front * 3 + 2]!).toBeLessThan(model.rest[front * 3 + 2]! - BODY_INSET / 2);
    const fingers = new Set(model.fingers.vertices);
    for (let v = 0; v < cover.length; v++) {
      if (cover[v] || fingers.has(v)) continue;
      for (let c = 0; c < 3; c++) expect(drawn[v * 3 + c]).toBe(model.rest[v * 3 + c]);
    }
  }, 60_000);
});
