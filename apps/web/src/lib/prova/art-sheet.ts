import type { ArtPrint, GarmentArt } from "@alinhavo/cloth";
import type { RenderQuality } from "./quality";

/**
 * A folha de arte: uma textura só com as partes que têm estampa, bem juntas, onde a tela pinta as
 * imagens (`components/prova/art-sheet.ts`). Contas puras. O arranjo é em mm, então não depende da
 * nitidez da folha: trocar a qualidade pinta outra folha e a malha não muda.
 *
 * Cada arte é recortada pelo retângulo da parte com uma sobra em volta. Quem corta na costura e na
 * barra é a própria malha; a sobra serve à tira da borda, que segue o tecido para lá do contorno
 * (`rimUv`, até uns 14 mm), e às versões reduzidas da textura, que leem em volta.
 */
export const ART_BLEED_MM = 16;
/** Espaço vazio entre a sobra de uma parte e a da vizinha, em mm. */
export const ART_GAP_MM = 12;
/** Vértice de parte sem estampa: o shader não lê a folha onde o lugar é negativo. */
export const ART_NONE = -1000;
/** Nitidez máxima, em pontos por mm, e quantos pontos da folha para cada ponto da imagem. */
const MAX_PX_PER_MM = 12;
const OVERSAMPLE = 2;

/** Lado máximo da folha, em pontos. Na grade é uma folha por tamanho, então cada uma é menor. */
export function artSheetSide(quality: RenderQuality, grade: boolean): number {
  return (quality === "alta" ? 4096 : 2048) / (grade ? 2 : 1);
}

export type ArtCell = {
  pieceId: string;
  /** Retângulo da parte na folha, com a sobra, em mm. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Do tecido plano (`garmentUv`) para a folha: soma. */
  dx: number;
  dy: number;
};

export type ArtLayout = { width: number; height: number; cells: ArtCell[] };

/** Arruma na folha as partes com estampa à vista; null se não houver nenhuma. `uv`: o `garmentUv` da malha. */
export function artLayout(art: GarmentArt, uv: ArrayLike<number>): ArtLayout | null {
  const cells: ArtCell[] = [];
  for (const part of art.parts) {
    const prints = art.prints.filter((p) => p.pieceId === part.pieceId);
    if (prints.length === 0) continue;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = part.start; i < part.start + part.count; i++) {
      minX = Math.min(minX, uv[i * 2]!);
      maxX = Math.max(maxX, uv[i * 2]!);
      minY = Math.min(minY, uv[i * 2 + 1]!);
      maxY = Math.max(maxY, uv[i * 2 + 1]!);
    }
    const visible = prints.some(({ corners }) => {
      const xs = corners.map((c) => c.x);
      const ys = corners.map((c) => c.y);
      return Math.max(...xs) > minX && Math.min(...xs) < maxX && Math.max(...ys) > minY && Math.min(...ys) < maxY;
    });
    if (!visible) continue;
    // `dx`/`dy` guardam o canto da parte até ela ter lugar.
    cells.push({ pieceId: part.pieceId, x: 0, y: 0, width: maxX - minX + 2 * ART_BLEED_MM, height: maxY - minY + 2 * ART_BLEED_MM, dx: minX, dy: minY });
  }
  if (cells.length === 0) return null;

  // Em prateleiras, da mais alta para a mais baixa; das larguras possíveis, a da folha mais quadrada.
  cells.sort((a, b) => b.height - a.height);
  const shelves = (limit: number) => {
    let x = ART_GAP_MM;
    let y = ART_GAP_MM;
    let shelf = 0;
    let width = 0;
    const at = cells.map((c) => {
      if (x > ART_GAP_MM && x + c.width + ART_GAP_MM > limit + 1e-6) {
        x = ART_GAP_MM;
        y += shelf + ART_GAP_MM;
        shelf = 0;
      }
      const place = { x, y };
      x += c.width + ART_GAP_MM;
      width = Math.max(width, x);
      shelf = Math.max(shelf, c.height);
      return place;
    });
    return { at, width, height: y + shelf + ART_GAP_MM };
  };
  let limit = ART_GAP_MM;
  const best = cells
    .map((c) => shelves((limit += c.width + ART_GAP_MM)))
    .reduce((a, b) => (Math.max(b.width, b.height) < Math.max(a.width, a.height) ? b : a));
  return {
    width: best.width,
    height: best.height,
    cells: cells.map((c, i) => {
      const { x, y } = best.at[i]!;
      return { ...c, x, y, dx: x + ART_BLEED_MM - c.dx, dy: y + ART_BLEED_MM - c.dy };
    }),
  };
}

/** Lugar de cada vértice na folha, em mm (2 por vértice); `ART_NONE` nas partes sem estampa. */
export function artUv(uv: ArrayLike<number>, art: GarmentArt, layout: ArtLayout | null): Float32Array {
  const out = new Float32Array(uv.length).fill(ART_NONE);
  const parts = new Map(art.parts.map((p) => [p.pieceId, p]));
  for (const cell of layout?.cells ?? []) {
    const part = parts.get(cell.pieceId)!;
    for (let i = part.start; i < part.start + part.count; i++) {
      out[i * 2] = uv[i * 2]! + cell.dx;
      out[i * 2 + 1] = uv[i * 2 + 1]! + cell.dy;
    }
  }
  return out;
}

/**
 * Pontos por mm da folha: o que cabe no lado máximo, sem passar do que as imagens têm a mostrar (arte
 * pequena não gasta a memória de uma folha cheia). `images`: largura e altura de cada arte, em pontos.
 */
export function artScale(layout: ArtLayout, prints: readonly ArtPrint[], images: readonly ({ width: number; height: number } | null)[], maxSide: number): number {
  let sharpest = 0;
  prints.forEach(({ corners: [c0, c1, , c3] }, i) => {
    const image = images[i];
    if (!image) return;
    sharpest = Math.max(sharpest, image.width / Math.hypot(c1.x - c0.x, c1.y - c0.y), image.height / Math.hypot(c3.x - c0.x, c3.y - c0.y));
  });
  return Math.min(maxSide / layout.width, maxSide / layout.height, MAX_PX_PER_MM, sharpest > 0 ? sharpest * OVERSAMPLE : MAX_PX_PER_MM);
}

/**
 * A matriz (a, b, c, d, e, f do canvas) que leva o quadrado de lado 1 da imagem, com o alto em y = 0,
 * ao lugar da arte na folha, em pontos. Espelho e rotação já estão nos cantos.
 */
export function printTransform({ corners: [c0, c1, , c3] }: Pick<ArtPrint, "corners">, cell: Pick<ArtCell, "dx" | "dy">, scale: number): [number, number, number, number, number, number] {
  return [(c1.x - c0.x) * scale, (c1.y - c0.y) * scale, (c3.x - c0.x) * scale, (c3.y - c0.y) * scale, (c0.x + cell.dx) * scale, (c0.y + cell.dy) * scale];
}
