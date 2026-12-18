import { describe, expect, it } from "vitest";
import { garmentAtSize, type PatternDocument } from "@alinhavo/geometry";
import { createMannequin } from "./body/mannequin";
import { decodeMakeHuman } from "./body/makehuman";
import { MAKEHUMAN_DATA } from "./body/makehuman-data";
import { buildRealistic, realisticModel } from "./body/realistic";
import { easePlanes } from "./ease";
import { FABRICS } from "./fabrics";
import { meshPiece } from "./mesh";
import { pieceHalf } from "./place";
import { sitReading } from "./sit";
import { calca, saia, top } from "./test-garments";

const BODY = { busto: 880, cintura: 720, quadril: 900, altura: 1650 };
const model = realisticModel(decodeMakeHuman(MAKEHUMAN_DATA), BODY);
const BODIES = {
  manequim: { up: createMannequin(BODY, "em-pe"), down: createMannequin(BODY, "sentada") },
  realista: { up: buildRealistic(model, "em-pe").body, down: buildRealistic(model, "sentada").body },
};

/** A calça de teste com as larguras × `k` (o comprimento não muda). */
function wide(k: number): PatternDocument {
  const doc = calca();
  for (const p of doc.pieces) {
    for (const q of Object.values(p.points)) q.x *= k;
    for (const s of p.outline) {
      if (s.kind !== "cubic") continue;
      s.c1.x *= k;
      s.c2.x *= k;
    }
  }
  return doc;
}

function sit(doc: PatternDocument, limit: number, who: keyof typeof BODIES = "manequim") {
  const { up, down } = BODIES[who];
  const g = garmentAtSize(doc, "M");
  const meshes = g.pieces.map((p) => meshPiece(p, { spacing: 30, mirror: g.foldLine[p.id] }));
  const pieces = meshes.map((mesh, i) => ({ mesh, placement: g.pieces[i]!.placement!, half: pieceHalf(g.pieces[i]!) }));
  return sitReading(up, down, pieces, limit);
}

describe("folga sentada", { timeout: 30_000 }, () => {
  it("sentado, o quadril e o joelho dobrado crescem e a coxa fica igual, nos dois corpos", () => {
    for (const [name, { up, down }] of Object.entries(BODIES)) {
      const girth = (b: typeof up, region: string) => easePlanes(b).find((p) => p.region === region)!.body;
      const growth = (region: string) => girth(down, region) / girth(up, region);
      // Muito acima disso, o plano estaria pegando as coxas junto.
      expect(growth("quadril"), name).toBeGreaterThan(1.02);
      expect(growth("quadril"), name).toBeLessThan(1.15);
      expect(growth("joelho"), name).toBeGreaterThan(1.03);
      expect(growth("joelho"), name).toBeLessThan(1.3);
      expect(growth("coxa"), name).toBeGreaterThan(0.9);
      expect(growth("coxa"), name).toBeLessThan(1.1);
    }
  });

  it("a volta da roupa é a do molde: quadril, coxa e joelho da calça de teste", () => {
    const by = Object.fromEntries(sit(calca(), 0.05).rows.map((r) => [r.region, r]));
    // No quadril (y = 200), (235 + 270) × 2 = 101 cm de molde, menos o que o gancho já tirou do centro.
    expect(by.quadril!.garment).toBeGreaterThan(930);
    expect(by.quadril!.garment).toBeLessThan(1050);
    expect(by.coxa!.garment).toBeGreaterThan(540);
    expect(by.coxa!.garment).toBeLessThan(660);
    expect(by.joelho!.garment).toBeGreaterThan(470);
    expect(by.joelho!.garment).toBeLessThan(580);
    for (const r of Object.values(by)) expect(r.ease).toBeCloseTo(r.garment - r.body, 6);
  });

  it("a mesma calça: folgada senta em jeans; estreita não senta em jeans e senta em malha", () => {
    for (const who of ["manequim", "realista"] as const) {
      const solta = sit(wide(1.05), FABRICS.jeans.maxStretch, who);
      expect(solta.sits, who).toBe(true);
      expect(solta.over).toEqual([]);
      expect(solta.near, who).toEqual([]);
      const justa = sit(wide(0.85), FABRICS.jeans.maxStretch, who);
      expect(justa.sits, who).toBe(false);
      expect(justa.over, who).toContain("quadril");
      expect(sit(wide(0.85), FABRICS.malha.maxStretch, who).sits, who).toBe(true);
    }
  });

  it("a calça muito justa continua medida no quadril; só a frente no molde, não", () => {
    for (const who of ["manequim", "realista"] as const) {
      expect(sit(wide(0.7), FABRICS.malha.maxStretch, who).rows.map((r) => r.region), who).toContain("quadril");
      const front = calca();
      front.pieces = front.pieces.filter((p) => p.id === "frente");
      front.seams = front.seams.filter((x) => x.a.piece === "frente" && x.b.piece === "frente");
      expect(sit(front, 0.05, who).sits, who).toBeNull();
    }
  });

  it("a calça que só dá a volta se não descer na cintura fica no limite", () => {
    // Quadril: 100 cm de molde contra 98,7 cm de corpo sentado, em jeans.
    const r = sit(wide(1), FABRICS.jeans.maxStretch);
    expect(r.sits).toBe(true);
    expect(r.near).toEqual(["quadril"]);
    expect(sit(wide(1), FABRICS.malha.maxStretch).near).toEqual([]);
  });

  it("a saia é medida no quadril; o top, em nada", () => {
    expect(sit(saia(), 0.05).rows.map((r) => r.region)).toEqual(["quadril"]);
    const t = sit(top(), 0.05);
    expect(t.rows).toEqual([]);
    expect(t.sits).toBeNull();
  });
});
