import { describe, expect, it } from "vitest";
import type { EaseReading } from "@alinhavo/cloth";
import {
  easeNoteFrom,
  isVirtualFittingPhotoPath,
  isVirtualFittingVideoPath,
  readVirtualSetup,
  virtualFittingPhotoPath,
  virtualFittingVideoPath,
  virtualSetupText,
} from "./virtual-fitting";

const ORG = "11111111-1111-4111-8111-111111111111";
const PROD = "22222222-2222-4222-8222-222222222222";

describe("prova virtual: configuração gravada", () => {
  it("lê com tolerância e descreve a rodada", () => {
    const s = readVirtualSetup({ body: "makehuman", sex: "feminino", pose: "sentada", fabric: "Linho", heel: 80, changed: 2, belly: 1020, look: 1, wash: "Média" });
    expect(virtualSetupText(s, "M", 4)).toBe(
      "Tamanho M · molde v4 · Realista feminino · Sentada · Linho · lavagem média · 2 medidas trocadas · gestante (barriga 102 cm) · salto de 8 cm · look com mais 1 roupa",
    );
  });

  it("diz quando o corpo era estimado; as rodadas antigas não dizem nada", () => {
    expect(virtualSetupText(readVirtualSetup({ fabric: "Linho", estimated: true, changed: 1 }), "56", 2)).toBe(
      "Tamanho 56 · molde v2 · Manequim · Em pé · Linho · corpo estimado · 1 medida trocada",
    );
    expect(readVirtualSetup({ estimated: "sim" }).estimated).toBeUndefined();
  });

  it("guarda se a rodada mostrou a peça antes ou depois de lavar (13.7); as antigas não dizem", () => {
    expect(virtualSetupText(readVirtualSetup({ fabric: "Jeans", cloth: "lavada" }), "40", 3)).toBe(
      "Tamanho 40 · molde v3 · Manequim · Em pé · Jeans · peça depois de lavar",
    );
    expect(virtualSetupText(readVirtualSetup({ fabric: "Jeans", cloth: "costurada" }), "40", 3)).toContain("peça antes de lavar");
    expect(readVirtualSetup({ cloth: true })).not.toHaveProperty("cloth");
  });

  it("o que não reconhece vira o padrão", () => {
    const s = readVirtualSetup({ body: "smpl", pose: "voando", heel: -5, changed: "três", limbsCut: 99, extra: 1 });
    expect(s).toEqual({ body: "manequim", sex: "feminino", pose: "em-pe", fabric: "tecido não informado", heel: 0, changed: 0, limbsCut: 4 });
    expect(readVirtualSetup(null).pose).toBe("em-pe");
    expect(virtualSetupText(readVirtualSetup([]), null, 1)).toBe("molde v1 · Manequim · Em pé · tecido não informado");
  });
});

describe("prova virtual: capturas", () => {
  it("o caminho tem que ser do produto, sem pasta, jpg ou png", () => {
    const ok = virtualFittingPhotoPath(ORG, PROD, "a1b2-c3", false);
    expect(ok).toBe(`${ORG}/${PROD}/a1b2-c3.jpg`);
    expect(isVirtualFittingPhotoPath(ok, ORG, PROD)).toBe(true);
    expect(isVirtualFittingPhotoPath(`${ORG}/${PROD}/x.png`, ORG, PROD)).toBe(true);
    expect(isVirtualFittingPhotoPath(`${ORG}/${PROD}/1/x.jpg`, ORG, PROD)).toBe(false);
    expect(isVirtualFittingPhotoPath(`${ORG}/${PROD}/x.webp`, ORG, PROD)).toBe(false);
    expect(isVirtualFittingPhotoPath(`${PROD}/${ORG}/x.jpg`, ORG, PROD)).toBe(false);
  });
});

describe("prova virtual: nota de folga", () => {
  const r = (region: EaseReading["region"], ease: number, below?: number): EaseReading => ({ region, ease, garment: 0, body: 0, crossings: [], ...(below ? { below } : {}) });
  it("usa a leitura da Prova, com a cintura que desceu", () => {
    expect(easeNoteFrom([r("cintura", -40, 77), r("joelho", 141)])).toBe("Folga na Prova: Cintura assentou 7,7 cm abaixo da cintura · Joelho +14,1 cm");
    expect(easeNoteFrom([r("joelho", 141)], { garment: 630, body: 652, ease: -22, drop: 43 })).toBe("Folga na Prova: Joelho +14,1 cm · Gancho onde assentou −2,2 cm, 4,3 cm abaixo do gancho do corpo");
    expect(easeNoteFrom([])).toBe("");
  });
});

describe("prova virtual: caminho do vídeo 360° (Fase 10.5)", () => {
  const FIT = "33333333-3333-4333-8333-333333333333";

  it("monta pelo formato gravado e confere a rodada", () => {
    const webm = virtualFittingVideoPath(ORG, PROD, FIT, "video/webm;codecs=vp9");
    expect(webm).toBe(`${ORG}/${PROD}/${FIT}/video.webm`);
    expect(virtualFittingVideoPath(ORG, PROD, FIT, "video/mp4;codecs=avc1.42E01E")).toBe(`${ORG}/${PROD}/${FIT}/video.mp4`);
    expect(isVirtualFittingVideoPath(webm, ORG, PROD, FIT)).toBe(true);
  });

  it("recusa outra rodada, outro produto, nome ou formato errado", () => {
    expect(isVirtualFittingVideoPath(`${ORG}/${PROD}/${FIT}/video.webm`, ORG, PROD, ORG)).toBe(false);
    expect(isVirtualFittingVideoPath(`${ORG}/${FIT}/${FIT}/video.webm`, ORG, PROD, FIT)).toBe(false);
    expect(isVirtualFittingVideoPath(`${ORG}/${PROD}/${FIT}/filme.webm`, ORG, PROD, FIT)).toBe(false);
    expect(isVirtualFittingVideoPath(`${ORG}/${PROD}/${FIT}/video.mov`, ORG, PROD, FIT)).toBe(false);
    expect(isVirtualFittingVideoPath(`${ORG}/${PROD}/video.webm`, ORG, PROD, FIT)).toBe(false);
  });
});
