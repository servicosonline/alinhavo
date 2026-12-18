import { scalePieceByGrain, type PatternDocument } from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { FABRICS } from "./fabrics";
import { dressMannequin, dressRealistic, movingRealistic, pressureSummary } from "./realistic-test-run";
import { calca, saia } from "./test-garments";

// Corpo realista além do alcance dos targets: o tronco vem de `widenTorso` e os braços abrem por `armsOut`
// (com a mão dentro do quadril, o tecido ficava 21 mm no corpo). Roupas de teste ampliadas para ele:
// saia com cintura de 130 cm (com 139 ela cai andando, como cairia de verdade) e calça de gancho mais alto (justa, a costura do gancho abre ao agachar, e no manequim abre mais).
const PLUS = { altura: 1660, busto: 1360, cintura: 1200, quadril: 1420 };
const wide = (doc: PatternDocument, weft: number, warp = 1): PatternDocument => ({ ...doc, pieces: doc.pieces.map((p) => scalePieceByGrain(p, warp, weft)) });
const SAIA = wide(saia(), 1.55);
const CALCA = wide(calca(), 1.7, 1.3);

describe("roupa no corpo realista plus grande", () => {
  for (const [name, doc] of [["saia", SAIA], ["calça", CALCA]] as const)
    it(`${name} em pé: assenta, fecha e a pressão bate com a do manequim`, () => {
      const linho = FABRICS.linho;
      const dressed = dressRealistic(doc, linho, 240, PLUS);
      expect(dressed.standing.inside).toBeLessThan(8);
      expect(dressed.standing.insideShare).toBeLessThan(0.02);
      expect(dressed.standing.gap).toBeLessThan(5);
      const real = pressureSummary(dressed, linho);
      const mannequin = pressureSummary(dressMannequin(doc, linho, 240, PLUS), linho);
      expect(real.highStretch).toBeLessThan(Math.max(0.06, mannequin.highStretch * 2));
    }, 240_000);

  for (const [name, doc, id] of [["saia", SAIA, "andar"], ["calça", CALCA, "andar"], ["calça", CALCA, "sentar"], ["calça", CALCA, "agachar"]] as const)
    it(`${name}: ${id}`, () => {
      const { worst } = movingRealistic(doc, FABRICS.jeans, id, 2.5, PLUS);
      expect(worst.inside).toBeLessThan(8);
      expect(worst.insideShare).toBeLessThan(0.02);
      expect(worst.gap).toBeLessThan(5);
      expect(worst.drop).toBeLessThan(50);
    }, 240_000);
});
