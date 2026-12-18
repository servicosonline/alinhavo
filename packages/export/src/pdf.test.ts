import type { PatternDocument } from "@alinhavo/geometry";
import { PDFDocument, PDFRawStream, decodePDFRawStream, PDFArray, PDFRef } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { saia } from "./fixture";
import { A4, exportPdf, MM_TO_PT, nestStroke, plotLayout, tileLayout, toPage, usedTiles, type PdfOptions } from "./pdf";
import { arrange } from "./plot-layout";

/** Texto dos operadores de desenho de uma página (descomprimido). */
function pageContent(pdf: PDFDocument, index: number): string {
  const node = pdf.getPage(index).node;
  const contents = node.Contents();
  const refs = contents instanceof PDFArray ? contents.asArray() : [contents];
  return refs
    .map((ref) => {
      const stream = pdf.context.lookup(ref as PDFRef);
      return stream instanceof PDFRawStream ? new TextDecoder().decode(decodePDFRawStream(stream).decode()) : "";
    })
    .join("\n");
}

describe("tileLayout", () => {
  it("escolhe a orientação que usa menos folhas", () => {
    // 400 × 700 mm (+5 mm de folga): retrato daria 3×3 = 9, paisagem 2×4 = 8
    const l = tileLayout({ minX: 0, minY: 0, maxX: 400, maxY: 700 });
    expect(l.orientation).toBe("paisagem");
    expect([l.cols, l.rows]).toEqual([2, 4]);
    expect(l.tiles.map((t) => t.label)).toEqual(["A1", "A2", "B1", "B2", "C1", "C2", "D1", "D2"]);
    expect([l.areaW, l.areaH]).toEqual([277, 190]);
  });

  it("molde pequeno cabe numa folha só, em retrato", () => {
    const l = tileLayout({ minX: 10, minY: 10, maxX: 150, maxY: 200 });
    expect(l.tiles).toHaveLength(1);
    expect(l.orientation).toBe("retrato");
  });

  it("cada folha continua exatamente onde a anterior parou", () => {
    const l = tileLayout({ minX: 0, minY: 0, maxX: 400, maxY: 700 });
    const [a1, a2, b1] = l.tiles;
    expect(a2!.ox - a1!.ox).toBe(l.areaW);
    expect(b1!.oy - a1!.oy).toBe(l.areaH);
  });
});

describe("escala 1:1", () => {
  it("1 mm do molde vira 72/25,4 pt na folha", () => {
    const l = tileLayout({ minX: 0, minY: 0, maxX: 100, maxY: 100 });
    const t = l.tiles[0]!;
    const a = toPage(l, t, { x: t.ox, y: t.oy });
    const b = toPage(l, t, { x: t.ox + 100, y: t.oy + 100 });
    expect(b.x - a.x).toBeCloseTo(100 * MM_TO_PT, 6); // 10 cm = 283,46 pt
    expect(a.y - b.y).toBeCloseTo(100 * MM_TO_PT, 6); // Y do molde desce, o do PDF sobe
    expect(a).toEqual({ x: 10 * MM_TO_PT, y: (297 - 10) * MM_TO_PT });
  });
});

describe("exportPdf", () => {
  it("gera folha de conferência + folhas A4 do molde", async () => {
    const bytes = await exportPdf(saia(), { title: "Saia base", size: "M" });
    const pdf = await PDFDocument.load(bytes);
    // peças de 0 a 530 mm de largura e 0 a 600 de altura (com margens): 2×4 em paisagem? 3×3 em retrato?
    const pages = pdf.getPages();
    expect(pages.length).toBeGreaterThan(2);
    const [conf, ...folhas] = pages;
    expect(conf!.getSize().width).toBeCloseTo(A4.w * MM_TO_PT, 2);
    expect(conf!.getSize().height).toBeCloseTo(A4.h * MM_TO_PT, 2);
    for (const f of folhas) {
      const { width, height } = f.getSize();
      expect([Math.round(width), Math.round(height)].sort()).toEqual([595, 842]);
    }
    expect(pdf.getTitle()).toBe("Saia base - tamanho M");
  });

  it("o quadrado de conferência tem 10 cm e o molde é desenhado na escala 1:1", async () => {
    const pdf = await PDFDocument.load(await exportPdf(saia(), { title: "Saia", size: "G" }));
    const lado = 100 * MM_TO_PT; // 283,46 pt
    expect(pageContent(pdf, 0)).toContain(`${lado} ${lado} l`);
    const folha = pageContent(pdf, 1);
    // a folha recorta o desenho na margem de 10 mm
    expect(folha).toContain(`${10 * MM_TO_PT} ${10 * MM_TO_PT} ${190 * MM_TO_PT} ${277 * MM_TO_PT} re\nW\nn`);
    // escala mm → pt com o Y invertido, aplicada antes de cada contorno
    expect(folha).toContain(`${MM_TO_PT} 0 0 -${MM_TO_PT} 0 0 cm`);
    // linha de corte do G em mm: 210 × 615 + 1 cm de margem (3 cm na barra)
    expect(folha).toMatch(/-10 -10 m\n220 -10 l\n220 645 l\n-10 645 l\nh\nS/);
    // linha de costura tracejada
    expect(folha).toMatch(/\[3 2\] 0 d\n0 0 m\n210 0 l\n210 615 l/);
  });

  it("recusa tamanho fora da grade e molde vazio", async () => {
    await expect(exportPdf(saia(), { title: "x", size: "XG" })).rejects.toThrow(/não está na grade/);
    await expect(exportPdf({ ...saia(), pieces: [] }, { title: "x", size: "M" })).rejects.toThrow(/não tem partes/);
  });
});

describe("folhas vazias", () => {
  it("não imprime as folhas entre peças distantes", async () => {
    const doc = saia();
    // costas bem longe da frente: abre um vão de folhas sem nada
    doc.pieces[1]!.points = Object.fromEntries(
      Object.entries(doc.pieces[1]!.points).map(([k, p]) => [k, { x: p.x + 1200, y: p.y }]),
    );
    doc.pieces[1]!.outline = [
      { kind: "line", to: "B" },
      { kind: "line", to: "C" },
      { kind: "line", to: "D" },
      { kind: "line", to: "A" },
    ];
    const layout = tileLayout({ minX: -10, minY: -10, maxX: 1730, maxY: 640 });
    const usadas = usedTiles(layout, [
      { minX: -10, minY: -10, maxX: 210, maxY: 640 },
      { minX: 1490, minY: -10, maxX: 1730, maxY: 640 },
    ]);
    expect(usadas.length).toBeLessThan(layout.tiles.length);
    const pdf = await PDFDocument.load(await exportPdf(doc, { title: "Saia", size: "M" }));
    expect(pdf.getPageCount()).toBe(1 + usadas.length);
  });
});

describe("PDF de plotter", () => {
  const mm = (pt: number) => pt / MM_TO_PT;
  const paginas = async (doc: PatternDocument, o: Partial<PdfOptions>) => {
    const pdf = await PDFDocument.load(await exportPdf(doc, { title: "Saia", size: "M", ...o }));
    return { pdf, sizes: pdf.getPages().map((p) => ({ w: mm(p.getWidth()), h: mm(p.getHeight()) })) };
  };

  it.each([
    ["rolo-90", 900],
    ["rolo-120", 1200],
    ["rolo-160", 1600],
  ] as const)("%s: uma página na largura do rolo, no comprimento do molde, com o quadrado de 10 cm", async (paper, largura) => {
    const { pdf, sizes } = await paginas(saia(), { paper });
    expect(sizes).toHaveLength(1);
    expect(sizes[0]!.w).toBeCloseTo(largura, 3);
    expect(sizes[0]!.h).toBeLessThan(900);
    const lado = 100 * MM_TO_PT;
    expect(pageContent(pdf, 0)).toContain(`${lado} ${lado} l`);
  });

  it("A0: uma folha de 841 × 1189 mm para a saia inteira", async () => {
    const { sizes } = await paginas(saia(), { paper: "a0" });
    expect(sizes).toHaveLength(1);
    expect([sizes[0]!.w, sizes[0]!.h].map(Math.round).sort((a, b) => a - b)).toEqual([841, 1189]);
  });

  it("rolo comprido vira páginas de até 5 m, sem cortar parte que cabe; parte mais larga que o rolo vira tiras", () => {
    const caixa = (w: number, h: number) => ({ minX: 0, minY: 0, maxX: w, maxY: h });
    const { layout, placements } = plotLayout("rolo-90", Array.from({ length: 14 }, () => caixa(800, 800)));
    expect([layout.cols, layout.rows]).toEqual([1, 3]); // 6 por página
    for (const p of placements) expect(Math.floor(p.y / layout.areaH)).toBe(Math.floor((p.y + 800) / layout.areaH));
    expect(plotLayout("rolo-90", [caixa(1000, 1300)]).layout.cols).toBe(2);
  });

  it("arruma sem sobrepor, dentro da largura e abaixo do cabeçalho", () => {
    const items = Array.from({ length: 25 }, (_, i) => ({ w: 60 + ((i * 137) % 700), h: 40 + ((i * 311) % 1100) }));
    const { placements } = arrange(items, { width: 880, pageHeight: 4980, top: 120 });
    const caixas = placements.map((p, i) => {
      const { w, h } = items[i]!;
      return { x0: p.x, y0: p.y, x1: p.x + (p.turned ? h : w), y1: p.y + (p.turned ? w : h) };
    });
    caixas.forEach((a, i) => {
      expect(a.x0).toBeGreaterThanOrEqual(5);
      expect(a.x1).toBeLessThanOrEqual(875);
      expect(a.y0).toBeGreaterThanOrEqual(125);
      for (const b of caixas.slice(i + 1)) expect(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0).toBe(true);
    });
  });

  it("parte girada no papel não sai espelhada", async () => {
    const doc = saia();
    doc.pieces = [{ ...doc.pieces[0]!, seamAllowance: 0, seamAllowanceByEdge: undefined, grading: undefined, grainline: undefined }];
    const { pdf } = await paginas(doc, { paper: "rolo-90" });
    const p = "(-?[\\d.]+) (-?[\\d.]+)";
    const m = new RegExp(`${p} m\\n${p} l\\n${p} l\\n${p} l\\nh\\nS`).exec(pageContent(pdf, 0))!.slice(1).map(Number);
    expect(Math.abs(m[2]! - m[0]!)).toBeCloseTo(0, 3); // a cintura ficou de pé: girou
    const giro = (m[2]! - m[0]!) * (m[5]! - m[3]!) - (m[3]! - m[1]!) * (m[4]! - m[2]!);
    expect(giro).toBeCloseTo(200 * 600, 2); // o mesmo sinal do molde (A→B→C)
  });
});

describe("ninho de tamanhos", () => {
  it("um contorno de corte por tamanho, cada um com o seu traço, sem a linha de costura", async () => {
    const pdf = await PDFDocument.load(await exportPdf(saia(), { title: "Saia", size: "M", nest: true, paper: "rolo-120" }));
    expect(pdf.getTitle()).toBe("Saia - ninho P, M, G");
    const txt = pageContent(pdf, 0);
    // a frente (só retas) em P, M e G; as costas têm curva e não casam
    const contornos = txt.match(/\[([\d. ]*)\] 0 d\n-?[\d.]+ -?[\d.]+ m\n(?:-?[\d.]+ -?[\d.]+ l\n){3}h\nS/g) ?? [];
    const tracos = contornos.map((c) => /\[([\d. ]*)\]/.exec(c)![1]);
    expect(tracos).toEqual(expect.arrayContaining(["8 2", "4 2"]));
    expect(txt).not.toContain("[3 2] 0 d");
  });

  it("os 10 primeiros tamanhos têm tracejados diferentes (plotter de uma cor)", () => {
    expect(new Set(Array.from({ length: 10 }, (_, i) => JSON.stringify(nestStroke(i).dash ?? []))).size).toBe(10);
  });

  it("também sai em folhas A4, e não depende do tamanho escolhido", async () => {
    const pdf = await PDFDocument.load(await exportPdf(saia(), { title: "Saia", size: "", nest: true }));
    expect(pdf.getPageCount()).toBeGreaterThan(2);
  });
});
