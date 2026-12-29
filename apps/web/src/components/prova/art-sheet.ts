import * as THREE from "three";
import type { ArtPrint } from "@alinhavo/cloth";
import { artScale, printTransform, type ArtLayout } from "@/lib/prova/art-sheet";

/** Imagens guardadas por palco (a mesma arte se repete no par, na grade e no Acabado). */
const CACHE_MAX = 32;

export class ArtImages {
  private images = new Map<string, Promise<HTMLImageElement | null>>();

  /** A imagem pronta para desenhar; null se não abrir (a roupa sai sem ela). */
  load(src: string): Promise<HTMLImageElement | null> {
    let image = this.images.get(src);
    if (!image) {
      const el = new Image();
      el.src = src;
      image = el.decode().then(
        () => el,
        () => null,
      );
      this.images.set(src, image);
      if (this.images.size > CACHE_MAX) this.images.delete(this.images.keys().next().value!);
    }
    return image;
  }
}

/** A folha pintada e o tamanho dela no tecido, em mm. */
export type ArtSheet = { texture: THREE.CanvasTexture; size: THREE.Vector2 };

/**
 * Pinta a folha de arte (`artLayout`), na ordem da lista: a última fica por cima. A linha 0 do canvas é
 * o y = 0 da folha (`flipY` desligado), então vértices e imagens usam a mesma conta. A cor fica em sRGB
 * com o alfa multiplicado, e quem converte é o shader (`patchArtShader`): assim o ponto transparente,
 * que no canvas é preto, não escurece a borda da arte ao ser interpolado.
 */
export async function paintArtSheet(layout: ArtLayout, prints: readonly ArtPrint[], images: ArtImages, maxSide: number, anisotropy: number): Promise<ArtSheet | null> {
  const loaded = await Promise.all(prints.map((p) => images.load(p.image)));
  if (loaded.every((i) => !i)) return null;
  const scale = artScale(layout, prints, loaded.map((i) => i && { width: i.naturalWidth, height: i.naturalHeight }), maxSide);
  const canvas = document.createElement("canvas");
  canvas.width = Math.min(maxSide, Math.ceil(layout.width * scale));
  canvas.height = Math.min(maxSide, Math.ceil(layout.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingQuality = "high";
  const cells = new Map(layout.cells.map((c) => [c.pieceId, c]));
  prints.forEach((print, i) => {
    const cell = cells.get(print.pieceId);
    const image = loaded[i];
    if (!cell || !image) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(cell.x * scale, cell.y * scale, cell.width * scale, cell.height * scale);
    ctx.clip();
    ctx.transform(...printTransform(print, cell, scale));
    ctx.drawImage(image, 0, 0, 1, 1);
    ctx.restore();
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.premultiplyAlpha = true;
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = anisotropy;
  return { texture, size: new THREE.Vector2(canvas.width / scale, canvas.height / scale) };
}
