import { describe, expect, it } from "vitest";
import { crotchSegments, edgeNames } from "./edge-names";
import type { PatternDocument, Piece, PiecePlacement, Seam } from "./pattern";
import type { Point } from "./polygon";

/** Parte só de retas pelos pontos, na ordem do contorno. */
function piece(id: string, pts: [string, number, number][], extra: Partial<Piece> = {}): Piece {
  const points: Record<string, Point> = Object.fromEntries(pts.map(([k, x, y]) => [k, { x, y }]));
  const ids = pts.map(([k]) => k);
  return {
    id,
    name: id,
    points,
    start: ids[0]!,
    outline: ids.map((_, i) => ({ kind: "line" as const, to: ids[(i + 1) % ids.length]! })),
    seamAllowance: 10,
    ...extra,
  };
}

const seam = (id: string, a: [string, number], b: [string, number]): Seam => ({ id, a: { piece: a[0], segment: a[1] }, b: { piece: b[0], segment: b[1] }, direction: "opposite" });
const doc = (pieces: Piece[], seams: Seam[]): PatternDocument => ({ schema: 8, unit: "mm", sizes: ["M"], baseSize: "M", pieces, seams });
const at = (anchor: PiecePlacement["anchor"], side: PiecePlacement["side"], more: Partial<PiecePlacement> = {}): PiecePlacement => ({ side, anchor, offset: 0, ...more });

describe("nomes das bordas", () => {
  it("calça de cortar par: cintura, lateral, barra, entrepernas e gancho", () => {
    // Como o exemplo do app: a frente com o gancho à esquerda, as costas à direita.
    const frente = piece("frente", [["A", 0, 0], ["B", 190, 0], ["C", 245, 197], ["F", 200, 980], ["G", 5, 980], ["E", -42, 281]], { cutPair: true, placement: at("cintura", "frente", { leg: "esquerda" }) });
    const costas = piece("costas", [["P", 420, 0], ["Q", 625, -15], ["S", 732, 282], ["V", 672, 980], ["U", 457, 980], ["T", 380, 200]], { cutPair: true, placement: at("cintura", "costas", { leg: "esquerda" }) });
    const names = edgeNames(
      doc(
        [frente, costas],
        [seam("1", ["frente", 1], ["costas", 5]), seam("2", ["frente", 2], ["costas", 4]), seam("3", ["frente", 4], ["costas", 2]), seam("4", ["frente", 5], ["frente", 5]), seam("5", ["costas", 1], ["costas", 1])],
      ),
    );
    expect(names.frente).toEqual(["cintura", "lateral, trecho 1 de 2", "lateral, trecho 2 de 2", "barra", "entrepernas", "gancho"]);
    expect(names.costas).toEqual(["cintura", "gancho", "entrepernas", "barra", "lateral, trecho 2 de 2", "lateral, trecho 1 de 2"]);
  });

  it("blusa na dobra com manga: decote, ombro, cava, lateral, barra e centro; na manga, cabeça, costura e barra", () => {
    const frente = piece("frente", [["N", 0, 110], ["S1", 85, 0], ["S2", 150, 25], ["A", 232, 200], ["L", 252, 640], ["C", 0, 640]], { fold: 5, placement: at("ombro", "frente") });
    const costas = piece("costas", [["N", 380, 30], ["S1", 465, 0], ["S2", 530, 25], ["A", 612, 200], ["L", 632, 640], ["C", 380, 640]], { fold: 5, placement: at("ombro", "costas") });
    const manga = piece("manga", [["T", 900, 0], ["B1", 1075, 95], ["C1", 1065, 220], ["C2", 735, 220], ["B2", 725, 95]], { cutPair: true, placement: at("ombro", "esquerda", { arm: "esquerda" }) });
    const names = edgeNames(
      doc(
        [frente, costas, manga],
        [seam("1", ["frente", 1], ["costas", 1]), seam("2", ["frente", 3], ["costas", 3]), seam("3", ["manga", 4], ["frente", 2]), seam("4", ["manga", 0], ["costas", 2]), seam("5", ["manga", 1], ["manga", 3])],
      ),
    );
    expect(names.frente).toEqual(["decote", "ombro", "cava", "lateral", "barra", "centro da frente (dobra)"]);
    expect(names.costas).toEqual(["decote", "ombro", "cava", "lateral", "barra", "centro das costas (dobra)"]);
    expect(names.manga).toEqual([
      "cabeça da manga (lado das costas)",
      "costura da manga (lado das costas)",
      "barra da manga",
      "costura da manga (lado da frente)",
      "cabeça da manga (lado da frente)",
    ]);
  });

  it("top sem manga: a curva solta do alto que não encosta no centro é a cava", () => {
    const frente = piece("frente", [["N", 0, 110], ["S1", 85, 0], ["S2", 150, 25], ["A", 232, 200], ["L", 252, 640], ["C", 0, 640]], { fold: 5, placement: at("ombro", "frente") });
    const names = edgeNames(doc([frente], []));
    expect(names.frente![0]).toBe("decote");
    expect(names.frente![2]).toBe("cava");
  });

  it("manga sozinha no molde: as curvas soltas do alto são a cabeça", () => {
    const manga = piece("manga", [["T", 900, 0], ["B1", 1075, 95], ["C1", 1065, 220], ["C2", 735, 220], ["B2", 725, 95]], { cutPair: true, placement: at("ombro", "esquerda", { arm: "esquerda" }) });
    const names = edgeNames(doc([manga], [seam("1", ["manga", 1], ["manga", 3])]));
    expect(names.manga![0]).toBe("cabeça da manga (lado das costas)");
    expect(names.manga![4]).toBe("cabeça da manga (lado da frente)");
  });

  it("cós separado: a borda de baixo, costurada na calça, não é barra", () => {
    const calca = piece("calca", [["A", 0, 0], ["B", 200, 0], ["C", 200, 600], ["D", 0, 600]], { placement: at("cintura", "frente") });
    const cos = piece("cos", [["A", 0, -40], ["B", 200, -40], ["C", 200, 0], ["D", 0, 0]], { placement: at("cintura", "frente", { offset: 40 }) });
    const names = edgeNames(doc([calca, cos], [seam("1", ["cos", 2], ["calca", 0])]));
    expect(names.cos![2]).toBe("costura da cintura");
    expect(names.calca![2]).toBe("barra");
  });

  it("cós em par (14.10): o centro costurado com o par é o centro, não o gancho, e continua na costura do gancho", () => {
    const calca = piece("calca", [["A", 0, 0], ["B", 200, 0], ["C", 230, 600], ["G", 30, 600], ["E", -40, 260]], { cutPair: true, placement: at("cintura", "frente", { leg: "esquerda" }) });
    const cos = piece("cos", [["A", 0, -40], ["B", 200, -40], ["C", 200, 0], ["D", 0, 0]], { cutPair: true, placement: at("cintura", "frente") });
    const costas = piece("costas", [["A", 300, -40], ["B", 500, -40], ["C", 500, 0], ["D", 300, 0]], { cutPair: true, placement: at("cintura", "costas") });
    const d = doc([calca, cos, costas], [seam("1", ["cos", 2], ["calca", 0]), seam("2", ["cos", 3], ["cos", 3]), seam("3", ["costas", 1], ["costas", 1]), seam("4", ["calca", 4], ["calca", 4])]);
    const names = edgeNames(d);
    expect(names.cos![3]).toBe("centro da frente (costura)");
    expect(names.cos![2]).toBe("costura da cintura");
    expect(names.costas![1]).toBe("centro das costas (costura)");
    expect(crotchSegments(d).cos).toEqual([false, false, false, true]);
    expect(crotchSegments(d).costas).toEqual([false, true, false, false]);
  });

  it("calça sem a perna marcada continua com o gancho, pela entrepernas", () => {
    const frente = piece("frente", [["A", 0, 0], ["B", 190, 0], ["C", 245, 197], ["F", 200, 980], ["G", 5, 980], ["E", -42, 281]], { cutPair: true, placement: at("cintura", "frente") });
    const costas = piece("costas", [["P", 420, 0], ["Q", 625, -15], ["S", 732, 282], ["V", 672, 980], ["U", 457, 980], ["T", 380, 200]], { cutPair: true, placement: at("cintura", "costas") });
    const d = doc(
      [frente, costas],
      [seam("1", ["frente", 1], ["costas", 5]), seam("2", ["frente", 2], ["costas", 4]), seam("3", ["frente", 4], ["costas", 2]), seam("4", ["frente", 5], ["frente", 5]), seam("5", ["costas", 1], ["costas", 1])],
    );
    expect(edgeNames(d).frente![5]).toBe("gancho");
    expect(edgeNames(d).costas![1]).toBe("gancho");
    expect(crotchSegments(d).frente![5]).toBe(true);
  });

  it("boca do bolso (13.14): a borda costurada no espelho, do mesmo lado do corpo, é o recorte; a lateral continua lateral", () => {
    const calca = piece("calca", [["A", 0, 0], ["M", 140, 0], ["N", 200, 130], ["C", 200, 600], ["D", 0, 600]], { placement: at("cintura", "frente") });
    const espelho = piece("espelho", [["M", 140, 0], ["B", 200, 0], ["N", 200, 130]], { placement: at("cintura", "frente") });
    const costas = piece("costas", [["A", 300, 0], ["B", 500, 0], ["C", 500, 600], ["D", 300, 600], ["N", 300, 130]], { placement: at("cintura", "costas") });
    const names = edgeNames(doc([calca, espelho, costas], [seam("1", ["calca", 1], ["espelho", 2]), seam("2", ["calca", 2], ["costas", 3]), seam("3", ["espelho", 1], ["costas", 4])]));
    expect(names.calca).toEqual(["cintura", "recorte", "lateral", "barra", null]);
    expect(names.espelho).toEqual(["cintura", "lateral", "recorte"]);
  });

  it("frente sem dobra: o centro é a reta solta em pé, e o decote encosta nela", () => {
    // Desenhada com o centro à direita: o decote sai do centro, a cava fica do outro lado.
    const frente = piece("frente", [["N", 250, 110], ["C", 250, 640], ["L", 0, 640], ["A", 20, 200], ["S2", 100, 25], ["S1", 165, 0]], { cutPair: true, placement: at("ombro", "frente") });
    const costas = piece("costas", [["A", 400, 0], ["B", 600, 0], ["C", 600, 640], ["D", 400, 640]], { placement: at("ombro", "costas") });
    const names = edgeNames(doc([frente, costas], [seam("1", ["frente", 2], ["costas", 1])]));
    expect(names.frente![0]).toBe("centro da frente");
    expect(names.frente![5]).toBe("decote");
    expect(names.frente![3]).toBe("cava");
  });

  it("parte de cima com costura do centro (o segmento com o par) não vira gancho", () => {
    const frente = piece("frente", [["N", 250, 110], ["C", 250, 640], ["L", 0, 640], ["A", 20, 200], ["S2", 100, 25], ["S1", 165, 0]], { cutPair: true, placement: at("ombro", "frente") });
    const names = edgeNames(doc([frente], [seam("1", ["frente", 0], ["frente", 0])]));
    expect(names.frente![0]).toBe("centro da frente (costura)");
    expect(names.frente![5]).toBe("decote");
  });

  it("parte sem posição e sem costura fica sem nome no que não reconhece", () => {
    const solta = piece("solta", [["A", 0, 0], ["B", 0, 300], ["C", 50, 150]]);
    expect(edgeNames(doc([solta], [])).solta).toEqual([null, null, null]);
  });
});
