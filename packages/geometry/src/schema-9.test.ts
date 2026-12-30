import { describe, expect, it } from "vitest";
import { removeFinish, updateFinish } from "./finishes";
import { addImageFinish, FINISH_IMAGE_MAX, pruneImages, setFinishImage } from "./images";
import { migratePattern, validatePattern, type PairMode, type PatternDocument } from "./pattern";
import { garmentAtSize } from "./unfold";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const OUTRA = "data:image/png;base64,AAAA";
const area = { anchor: "A", offset: { x: 60, y: 90 }, width: 80, height: 40, rotation: 20 };
const contorno = {
  start: "A",
  points: { A: { x: 0, y: 0 }, B: { x: 200, y: 0 }, C: { x: 180, y: 400 }, D: { x: 0, y: 400 } },
  outline: ["B", "C", "D", "A"].map((to) => ({ kind: "line", to })),
  grading: { A: { P: { x: 5, y: 2 }, G: { x: -5, y: -2 } } },
  seamAllowance: 10,
};
/** Um documento gravado no formato 8: arte em par, na dobra e em parte inteira. */
const antigo = {
  schema: 8,
  unit: "mm",
  sizes: ["P", "M", "G"],
  baseSize: "M",
  pieces: [
    {
      ...contorno,
      id: "manga",
      name: "Manga",
      cutPair: true,
      placement: { side: "esquerda", anchor: "ombro", offset: 0, arm: "esquerda" },
      finishes: [
        { id: "A1", kind: "estampa", ...area, image: PNG },
        { id: "A2", kind: "bordado", ...area, image: PNG },
        { id: "A3", kind: "etiqueta", ...area, text: "Marca" },
      ],
    },
    { ...contorno, id: "frente", name: "Frente", fold: 3, finishes: [{ id: "A1", kind: "estampa", ...area, image: PNG }] },
    { ...contorno, id: "costas", name: "Costas", finishes: [{ id: "A1", kind: "estampa", ...area, image: OUTRA }] },
  ],
  seams: [],
};

describe("formato 9", () => {
  it("uma versão antiga sai na Prova igual a antes", () => {
    const doc = migratePattern(antigo)!;
    expect(
      doc.sizes.map((size) =>
        garmentAtSize(doc, size).finishes.map((f) =>
          [f.piece, f.finishId, f.mirrored, f.image ?? f.text, ...("corners" in f.shape ? f.shape.corners.map((c) => `${c.x.toFixed(2)},${c.y.toFixed(2)}`) : [])].join(" "),
        ),
      ),
    ).toMatchInlineSnapshot(`
      [
        [
          "manga A1 false data:image/png;base64,iVBORw0KGgo= 34.25,59.53 109.43,86.89 95.75,124.47 20.57,97.11",
          "manga A2 false data:image/png;base64,iVBORw0KGgo= 34.25,59.53 109.43,86.89 95.75,124.47 20.57,97.11",
          "manga A3 false Marca 34.25,59.53 109.43,86.89 95.75,124.47 20.57,97.11",
          "manga~par A1 true data:image/png;base64,iVBORw0KGgo= 165.75,59.53 90.57,86.89 104.25,124.47 179.43,97.11",
          "manga~par A2 true data:image/png;base64,iVBORw0KGgo= 165.75,59.53 90.57,86.89 104.25,124.47 179.43,97.11",
          "frente A1 false data:image/png;base64,iVBORw0KGgo= 34.25,59.53 109.43,86.89 95.75,124.47 20.57,97.11",
          "costas A1 false data:image/png;base64,AAAA 34.25,59.53 109.43,86.89 95.75,124.47 20.57,97.11",
        ],
        [
          "manga A1 false data:image/png;base64,iVBORw0KGgo= 29.25,57.53 104.43,84.89 90.75,122.47 15.57,95.11",
          "manga A2 false data:image/png;base64,iVBORw0KGgo= 29.25,57.53 104.43,84.89 90.75,122.47 15.57,95.11",
          "manga A3 false Marca 29.25,57.53 104.43,84.89 90.75,122.47 15.57,95.11",
          "manga~par A1 true data:image/png;base64,iVBORw0KGgo= 170.75,57.53 95.57,84.89 109.25,122.47 184.43,95.11",
          "manga~par A2 true data:image/png;base64,iVBORw0KGgo= 170.75,57.53 95.57,84.89 109.25,122.47 184.43,95.11",
          "frente A1 false data:image/png;base64,iVBORw0KGgo= 29.25,57.53 104.43,84.89 90.75,122.47 15.57,95.11",
          "costas A1 false data:image/png;base64,AAAA 29.25,57.53 104.43,84.89 90.75,122.47 15.57,95.11",
        ],
        [
          "manga A1 false data:image/png;base64,iVBORw0KGgo= 24.25,55.53 99.43,82.89 85.75,120.47 10.57,93.11",
          "manga A2 false data:image/png;base64,iVBORw0KGgo= 24.25,55.53 99.43,82.89 85.75,120.47 10.57,93.11",
          "manga A3 false Marca 24.25,55.53 99.43,82.89 85.75,120.47 10.57,93.11",
          "manga~par A1 true data:image/png;base64,iVBORw0KGgo= 170.75,55.53 95.57,82.89 109.25,120.47 184.43,93.11",
          "manga~par A2 true data:image/png;base64,iVBORw0KGgo= 170.75,55.53 95.57,82.89 109.25,120.47 184.43,93.11",
          "frente A1 false data:image/png;base64,iVBORw0KGgo= 24.25,55.53 99.43,82.89 85.75,120.47 10.57,93.11",
          "costas A1 false data:image/png;base64,AAAA 24.25,55.53 99.43,82.89 85.75,120.47 10.57,93.11",
        ],
      ]
    `);
  });

  it("a conversão guarda cada arte uma vez e marca só a estampa do par como espelhada", () => {
    const antes = JSON.stringify(antigo);
    const doc = migratePattern(antigo)!;
    expect(JSON.stringify(antigo)).toBe(antes);
    expect(validatePattern(doc)).toEqual([]);
    expect(doc.schema).toBe(9);
    expect(doc.images!.map((i) => i.data)).toEqual([PNG, OUTRA]);
    expect(doc.pieces.flatMap((p) => p.finishes!.map((f) => (f.kind === "estampa" ? f.pairMode : undefined)))).toEqual(["espelhar", undefined, undefined, undefined, undefined]);
    expect(JSON.stringify(doc.pieces)).not.toContain("data:");
  });

  it("de qualquer formato com imagem chega ao mesmo documento", () => {
    for (const schema of [5, 6, 7]) expect(migratePattern({ ...antigo, schema })).toEqual(migratePattern(antigo));
  });

  it("de 1 a 8, o molde salvo abre válido, sem mudar o que foi lido, e veste igual em todos os tamanhos", () => {
    const { seams: _seams, ...semCosturas } = antigo;
    const semArte = antigo.pieces.map(({ finishes: _finishes, ...p }) => p);
    for (let schema = 1; schema <= 8; schema++) {
      // O 1 não tinha costuras e os acabamentos são do 5 em diante.
      const salvo = { ...(schema === 1 ? semCosturas : antigo), schema, pieces: schema < 5 ? semArte : antigo.pieces };
      const antes = JSON.stringify(salvo);
      const doc = migratePattern(salvo)!;
      expect(JSON.stringify(salvo)).toBe(antes);
      expect(validatePattern(doc)).toEqual([]);
      // Só o número do formato e, onde há arte, o lugar da imagem mudam.
      const { schema: _a, images, ...resto } = doc;
      expect(images?.length).toBe(schema < 5 ? undefined : 2);
      if (schema < 5) expect(resto).toEqual({ ...semCosturas, seams: [], pieces: semArte, schema: undefined });
      const imagens = doc.sizes.map((size) => garmentAtSize(doc, size).finishes.filter((f) => f.shape.kind !== "etiqueta").map((f) => f.image));
      expect(imagens).toEqual(doc.sizes.map(() => (schema < 5 ? [] : [PNG, PNG, PNG, PNG, PNG, OUTRA])));
      // Ler de novo o que já está no 9 (salvo, rascunho, Worker) não muda nada.
      expect(migratePattern(JSON.parse(JSON.stringify(doc)))).toEqual(doc);
    }
  });

  it("o id vem do conteúdo: a mesma arte tem o mesmo id em versões convertidas à parte", () => {
    const outraOrdem = { ...antigo, pieces: [...antigo.pieces].reverse() };
    const ids = (d: PatternDocument) => Object.fromEntries(d.images!.map((i) => [i.data, i.id]));
    expect(ids(migratePattern(outraOrdem)!)).toEqual(ids(migratePattern(antigo)!));
  });

  it("documento malformado não derruba a conversão", () => {
    for (const pieces of [undefined, "x", [null, 3, { finishes: "x" }, { finishes: [null, 7, { kind: "estampa" }, { kind: "estampa", image: 5 }] }]]) {
      expect(migratePattern({ ...antigo, pieces })?.schema).toBe(9);
    }
  });
});

describe("imagens do molde", () => {
  const vazio = (): PatternDocument => ({ ...migratePattern({ ...antigo, pieces: antigo.pieces.map((p) => ({ ...p, finishes: [] })) })! });
  const estampa = { kind: "estampa" as const, ...area };
  /** Imagem do tamanho máximo, para o peso do molde aparecer. */
  const GRANDE = `data:image/png;base64,${"A".repeat(FINISH_IMAGE_MAX - 22)}`;
  const por = (doc: PatternDocument, piece: string, data: string) => addImageFinish(doc, piece, estampa, { data, width: 3000, height: 1500 }).doc;

  it("a mesma arte em quatro lugares pesa como uma", () => {
    const uma = por(vazio(), "frente", GRANDE);
    const quatro = ["costas", "manga", "manga"].reduce((d, p) => por(d, p, GRANDE), uma);
    expect(quatro.pieces.flatMap((p) => p.finishes ?? [])).toHaveLength(4);
    expect(quatro.images).toHaveLength(1);
    expect(quatro.images![0]).toMatchObject({ width: 3000, height: 1500 });
    expect(JSON.stringify(quatro).length - JSON.stringify(uma).length).toBeLessThan(1000);
    expect(validatePattern(quatro)).toEqual([]);
  });

  it("recusa devolve o mesmo documento: imagem ruim, parte que não existe e medida fora", () => {
    const doc = por(vazio(), "frente", PNG);
    for (const data of ["https://exemplo.com/a.png", "data:image/svg+xml;base64,PHN2Zz4=", `${GRANDE}A`]) {
      expect(addImageFinish(doc, "frente", estampa, { data })).toEqual({ doc, finishId: null });
      expect(setFinishImage(doc, "frente", "A1", { data })).toBe(doc);
    }
    expect(addImageFinish(doc, "nada", estampa, { data: OUTRA }).doc).toBe(doc);
    expect(addImageFinish(doc, "frente", { ...estampa, width: 1 }, { data: OUTRA }).doc).toBe(doc);
    expect(setFinishImage(doc, "frente", "A9", { data: OUTRA })).toBe(doc);
  });

  it("trocar a imagem de uma estampa não mexe nas outras, e a imagem sem uso sai", () => {
    const duas = por(por(vazio(), "frente", PNG), "costas", PNG);
    const trocada = setFinishImage(duas, "frente", "A1", { data: OUTRA });
    const imagem = (d: PatternDocument, piece: string) => garmentAtSize(d, "M").finishes.find((f) => f.piece === piece)!.image;
    expect([imagem(trocada, "frente"), imagem(trocada, "costas")]).toEqual([OUTRA, PNG]);
    expect(pruneImages(trocada)).toBe(trocada);
    const semCostas = pruneImages(removeFinish(trocada, "costas", "A1"));
    expect(semCostas.images!.map((i) => i.data)).toEqual([OUTRA]);
    expect("images" in pruneImages(removeFinish(semCostas, "frente", "A1"))).toBe(false);
  });

  it("a validação acusa imagem que falta, repetida e inválida; sem uso não é erro", () => {
    const doc = por(vazio(), "frente", PNG);
    expect(validatePattern({ ...doc, images: undefined }).join()).toMatch(/imagem da estampa não está no molde/);
    expect(validatePattern({ ...doc, images: [...doc.images!, ...doc.images!] }).join()).toMatch(/id repetido/);
    expect(validatePattern({ ...doc, images: [{ ...doc.images![0]!, data: "data:text/plain;base64,AAAA" }] }).join()).toMatch(/PNG, JPEG ou WebP/);
    expect(validatePattern({ ...doc, images: [...doc.images!, { id: "solta", data: OUTRA }] })).toEqual([]);
    expect(validatePattern({ ...doc, images: [null] as never }).length).toBeGreaterThan(0);
    expect(validatePattern({ ...doc, images: {} as never })).toHaveLength(1);
  });

  it("os campos da estampa são conferidos", () => {
    const doc = por(vazio(), "frente", PNG);
    const muda = (patch: object) => updateFinish(doc, "frente", "A1", patch);
    const bons = { name: "Serpente", hidden: true, opacity: 0.5, pairMode: "direita", adjust: { crop: { x: 0.1, y: 0, width: 0.9, height: 1 }, flipX: true, hue: -90, saturation: 0, color: "#112233" } };
    expect(validatePattern(muda(bons))).toEqual([]);
    expect(muda(bons)).not.toBe(doc);
    for (const ruim of [{ name: "x".repeat(61) }, { hidden: false }, { opacity: 1.2 }, { pairMode: "igual" }, { adjust: { crop: { x: 0.5, y: 0, width: 0.6, height: 1 } } }, { adjust: { hue: 200 } }, { adjust: { color: "azul" } }]) {
      expect(muda(ruim)).toBe(doc);
    }
  });
});

describe("modo da estampa no par", () => {
  const manga = (lado: "esquerda" | "direita" | null, pairMode?: PairMode) => {
    const base = migratePattern(antigo)!;
    const p = base.pieces[0]!;
    const placement = lado ? { ...p.placement!, arm: lado } : { side: "frente" as const, anchor: "cintura" as const, offset: 0 };
    const doc = { ...base, pieces: [{ ...p, placement, finishes: [{ id: "A1", kind: "estampa" as const, ...area, imageId: base.images![0]!.id, ...(pairMode ? { pairMode } : {}) }] }] };
    expect(validatePattern(doc)).toEqual([]);
    return garmentAtSize(doc, "M").finishes;
  };
  /** Positivo: o desenho se lê; negativo: sai espelhado. */
  const leitura = (f: ReturnType<typeof manga>[number]) => {
    if (f.shape.kind !== "estampa") return 0;
    const [a, b, , d] = f.shape.corners;
    return Math.sign((b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x));
  };

  it("sem modo: legível nas duas peças, no mesmo lugar da espelhada", () => {
    const nova = manga("esquerda");
    const velha = manga("esquerda", "espelhar");
    expect(nova.map((f) => f.piece)).toEqual(["manga", "manga~par"]);
    expect(nova.map(leitura)).toEqual([1, 1]);
    expect(velha.map(leitura)).toEqual([1, -1]);
    const cantos = (f: (typeof nova)[number]) => ("corners" in f.shape ? f.shape.corners.map((c) => `${c.x.toFixed(3)};${c.y.toFixed(3)}`).sort() : []);
    expect(cantos(nova[1]!)).toEqual(cantos(velha[1]!));
  });

  it("só num lado: vale o lado do corpo, não qual peça foi desenhada", () => {
    expect(manga("esquerda", "esquerda").map((f) => f.piece)).toEqual(["manga"]);
    expect(manga("esquerda", "direita").map((f) => f.piece)).toEqual(["manga~par"]);
    expect(manga("direita", "direita").map((f) => f.piece)).toEqual(["manga"]);
    expect(manga("direita", "esquerda").map((f) => f.piece)).toEqual(["manga~par"]);
    expect(manga("esquerda", "direita").map(leitura)).toEqual([1]);
  });

  it("sem lado na posição, a parte desenhada é a esquerda", () => {
    expect(manga(null, "esquerda").map((f) => f.piece)).toEqual(["manga"]);
    expect(manga(null, "direita").map((f) => f.piece)).toEqual(["manga~par"]);
  });
});
