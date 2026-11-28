import { describe, expect, it } from "vitest";
import { FITTING_CRITERIA, isFittingPhotoPath, shrinkageWarning } from "./fittings";

const ORG = "11111111-2222-3333-4444-555555555555";
const PROD = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

describe("diário de provas e encolhimento", () => {
  it("lista os 6 critérios de caimento da estilista", () => {
    expect(FITTING_CRITERIA.map((c) => c.key)).toEqual(["grain", "hang", "line", "balance", "ease", "donning"]);
  });

  it("valida o caminho das fotos de prova por organização, produto e rodada", () => {
    expect(isFittingPhotoPath(`${ORG}/${PROD}/1/frente_1.webp`, ORG, PROD, 1)).toBe(true);
    expect(isFittingPhotoPath(`${ORG}/${PROD}/3/costas.jpg`, ORG, PROD)).toBe(true);
    expect(isFittingPhotoPath(`${ORG}/${PROD}/2/frente.png`, ORG, PROD, 1)).toBe(false);
    expect(isFittingPhotoPath(`${ORG}/${PROD}/4/frente.webp`, ORG, PROD)).toBe(false);
    expect(isFittingPhotoPath(`${ORG}/${PROD}/1/frente.gif`, ORG, PROD)).toBe(false);
    expect(isFittingPhotoPath(`${PROD}/${ORG}/1/frente.webp`, ORG, PROD)).toBe(false);
  });

  it("avisa quando o tecido não tem urdume e trama de encolhimento cadastrados", () => {
    expect(shrinkageWarning(null)).toBeNull();
    expect(shrinkageWarning({ name: "Sarja", shrinkage_warp_pct: 2, shrinkage_weft_pct: 1.5 })).toBeNull();
    expect(shrinkageWarning({ name: "Viscose", shrinkage_warp_pct: null, shrinkage_weft_pct: null })).toMatch(/Viscose/);
    expect(shrinkageWarning({ name: "Malha", shrinkage_warp_pct: 4, shrinkage_weft_pct: null })).toMatch(/Malha/);
  });
});
