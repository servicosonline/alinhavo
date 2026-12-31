import { describe, expect, it } from "vitest";
import { decodeMakeHuman } from "./makehuman";
import { MAKEHUMAN_DATA } from "./makehuman-data";
import { bodyBones, bodySeat, clipBodyOptionsWith, motionBody, motionClip, motionDuration, motionPose, motionSeatWith, posedWith, type MotionId } from "./motion";
import { MOVES } from "./moves-data";
import { CAPTURED } from "./motion-data";
import { realisticBuilder, realisticModel } from "./realistic";
import type { Body } from "./types";

const asset = decodeMakeHuman(MAKEHUMAN_DATA);
const M = { busto: 880, cintura: 720, quadril: 900, altura: 1650 };
const PLUS = { busto: 1360, cintura: 1200, quadril: 1420, altura: 1660 };

// O ajuste às medidas leva segundos: feito aqui, fora do tempo de cada teste.
const builders = new Map([M, PLUS].map((table) => [table as Record<string, number>, realisticBuilder(realisticModel(asset, table))]));

/** O corpo do clipe em quadros de 0,1 s. */
function frames(table: Record<string, number>, id: MotionId): Body[] {
  const builder = builders.get(table)!;
  const clip = motionClip(id);
  const options = { ...clipBodyOptionsWith(clip, builder), mesh: false };
  return Array.from({ length: Math.round(motionDuration(clip) * 10) + 1 }, (_, i) => posedWith(builder, motionPose(clip, i / 10), options).body);
}

describe("coluna e pés dos cinco movimentos", () => {
  it("a coluna tem os mesmos quadros da captura dos membros", () => {
    for (const id of ["dancar", "acenar", "agachar"]) expect(MOVES[id]!.length, id).toBe(CAPTURED[id]!.length);
  });

  it("todos começam e terminam em pé, e a coluna dobra no meio", () => {
    for (const id of ["dancar", "acenar", "agachar", "sentar", "deitar"] as const) {
      const clip = motionClip(id);
      expect(motionPose(clip, 0).trunk, id).toBeUndefined();
      expect(motionPose(clip, motionDuration(clip)).feet, id).toBeUndefined();
      const quarter = motionPose(clip, motionDuration(clip) * 0.25).trunk!;
      expect(Math.abs(quarter.chest.pitch) + Math.abs(quarter.chest.yaw) + Math.abs(quarter.chest.roll), id).toBeGreaterThan(1);
    }
  });

  describe.each([["M", M], ["plus", PLUS]] as const)("%s", (_, table) => {
    it.each(["acenar", "agachar", "sentar"] as const)("%s: os pés não saem do lugar nem do chão, com o corpo virando", (id) => {
      const list = frames(table, id);
      const standing = list[0]!.landmarks.legs;
      for (const b of list)
        for (const side of ["left", "right"] as const) {
          const [now, was] = [b.landmarks.legs[side][2]!, standing[side][2]!];
          expect(Math.hypot(now.x - was.x, now.y - was.y, now.z - was.z)).toBeLessThan(1);
        }
    });
  });

  it("dançar: nenhum pé entra no chão, e quase sempre há um nele", () => {
    const list = frames(M, "dancar");
    const floor = Math.min(...list[1]!.feet!.map((f) => f.ball.y));
    let up = 0;
    for (const b of list.slice(1, -1)) {
      const low = Math.min(...b.feet!.map((f) => f.ball.y)) - floor;
      expect(low).toBeGreaterThan(-3);
      if (low > 15) up++;
    }
    expect(up / list.length).toBeLessThan(0.1);
  });

  it("os ossos do pé viram junto quando o corpo inteiro vira (é deles que sai o atrito com a pele)", () => {
    const builder = realisticBuilder(realisticModel(asset, M));
    const clip = motionClip("agachar");
    const b = posedWith(builder, motionPose(clip, 2.2), { mesh: false }).body;
    expect(Math.abs(motionPose(clip, 2.2).root.yaw)).toBeGreaterThan(5);
    [b.landmarks.legs.left, b.landmarks.legs.right].forEach((leg, k) => {
      const ankle = b.feet![k]!.ankle;
      expect(Math.hypot(ankle.x - leg[2]!.x, ankle.y - leg[2]!.y, ankle.z - leg[2]!.z)).toBeLessThan(0.5);
    });
    expect(bodyBones(b).length).toBeGreaterThan(13);
  });

  it("sentar: a bacia vai para trás, o tronco inclina no caminho e o banco fica embaixo do corpo sentado, atrás dos pés", () => {
    const builder = realisticBuilder(realisticModel(asset, M));
    const clip = motionClip("sentar");
    const seated = posedWith(builder, motionPose(clip, 2), { mesh: false }).body;
    const standing = posedWith(builder, motionPose(clip, 0), { mesh: false }).body;
    expect(standing.landmarks.legs.left[0]!.z - seated.landmarks.legs.left[0]!.z).toBeGreaterThan(250);
    expect(motionPose(clip, 0.8).trunk!.chest.pitch).toBeLessThan(motionPose(clip, 2).trunk!.chest.pitch - 10);
    const seat = motionSeatWith(clip, builder)!;
    expect(Math.abs(seat.top - bodySeat(seated).top)).toBeLessThan(3);
    const hip = seated.landmarks.legs.left[0]!.z;
    expect(seat.minZ).toBeLessThan(hip - 60);
    expect(seat.maxZ).toBeGreaterThan(hip + 150);
    expect(seat.maxZ).toBeLessThan(standing.landmarks.legs.left[2]!.z);
  });

  it("deitado a coluna assenta reta: o corpo é o de antes", () => {
    const { chest, waist, head } = motionPose(motionClip("deitar"), 2.7).trunk!;
    for (const part of [chest, waist, head]) expect(Math.abs(part.pitch)).toBeLessThan(1e-9);
  });

  it("o manequim não lê nada disso: o corpo é o dos ângulos dos membros", () => {
    for (const id of ["agachar", "sentar", "dancar"] as const) {
      const pose = motionPose(motionClip(id), 1.3);
      const { trunk: _, feet: __, ...limbs } = pose;
      expect(motionBody(M, pose).mesh.positions).toEqual(motionBody(M, limbs).mesh.positions);
    }
  });
});
