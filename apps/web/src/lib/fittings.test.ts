import { describe, expect, it } from "vitest";
import { FITTING_CRITERIA, fittingDiary, fittingLimitReached, isFittingPhotoPath, shrinkageWarning } from "./fittings";

const ORG = "11111111-2222-3333-4444-555555555555";
const PROD = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

describe("aviso de que as 3 provas acabaram", () => {
  it("só depois da 3ª, se ela ainda pediu ajustes e a piloto não foi lacrada", () => {
    expect(fittingLimitReached(3, "ajustar", false)).toBe(true);
    expect(fittingLimitReached(2, "ajustar", false)).toBe(false);
    expect(fittingLimitReached(0, null, false)).toBe(false);
    expect(fittingLimitReached(3, "aprovada", false)).toBe(false);
    expect(fittingLimitReached(3, "aprovada", true)).toBe(false);
    expect(fittingLimitReached(3, "descartar", false)).toBe(false);
    expect(fittingLimitReached(3, "ajustar", true)).toBe(false);
  });
});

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

describe("diário com provas virtuais", () => {
  it("físicas e virtuais pela data, a física antes no mesmo dia", () => {
    const fis = [
      { number: 1, fitted_on: "2026-12-10" },
      { number: 2, fitted_on: "2026-12-14" },
    ];
    const vir = [
      { number: 1, created_at: "2026-12-08T15:00:00Z" },
      { number: 2, created_at: "2026-12-14T09:00:00Z" },
    ];
    expect(fittingDiary(fis, vir).map((e) => `${e.kind}${e.f.number}`)).toEqual(["virtual1", "fisica1", "fisica2", "virtual2"]);
    expect(fittingDiary(fis, [])).toHaveLength(2);
    // Fase 21.5: o pedido da Prova 3D entra pelo dia do envio, depois da prova do mesmo dia.
    const order = fittingDiary(
      [{ number: 1, fitted_on: "2026-12-30" }],
      [],
      [{ createdAt: "2026-12-31T01:00:00Z" }, { createdAt: "2026-12-30T12:00:00Z" }, { createdAt: "2026-12-29T12:00:00Z" }],
    ).map((e) => (e.kind === "pedido" ? e.f.createdAt : e.kind));
    expect(order).toEqual(["2026-12-29T12:00:00Z", "fisica", "2026-12-30T12:00:00Z", "2026-12-31T01:00:00Z"]);
  });

  it("a virtual registrada à noite fica no dia de Brasília, não no de UTC", () => {
    const entries = fittingDiary([{ number: 1, fitted_on: "2026-12-19" }], [{ number: 1, created_at: "2026-12-19T01:00:00Z" }]);
    expect(entries.map((e) => `${e.kind} ${e.at}`)).toEqual(["virtual 2026-12-18", "fisica 2026-12-19"]);
  });
});
