import type { GarmentFinish, Point } from "@alinhavo/geometry";
import type { PieceMesh } from "./mesh";

/**
 * Estampas impressas no tecido (Fase 17.1). Ao contrário dos outros acabamentos (`garmentDecals`), a
 * estampa não tem volume: a tela a pinta na cor do tecido. Daqui sai só o que a tela precisa para isso:
 * onde cada parte está na malha e cada arte no tecido plano, no mesmo mm do `garmentUv`.
 */
export type ArtPart = {
  pieceId: string;
  /** Vértices da parte na malha (início e quantidade). */
  start: number;
  count: number;
  /** Direção do fio nas coordenadas da peça (`onCloth`). */
  grain: Point;
};

export type ArtPrint = {
  pieceId: string;
  finishId: string;
  /** Imagem em data URL. */
  image: string;
  /** Cantos da imagem no tecido (x = trama, y = fio, em mm): alto à esquerda, alto à direita, baixo à direita, baixo à esquerda. */
  corners: [Point, Point, Point, Point];
};

/** Todas as partes da roupa (também as sem estampa) e as estampas, na ordem em que são impressas. */
export type GarmentArt = { parts: ArtPart[]; prints: ArtPrint[] };

/** Um ponto da peça no tecido plano, na mesma conta de `garmentUv`. */
export function onCloth(grain: Point, p: Point): Point {
  return { x: -p.x * grain.y + p.y * grain.x, y: p.x * grain.x + p.y * grain.y };
}

/** `meshes` e `pieceOffset`: a malha que vai para a tela. Estampa de peça que não está na Prova fica de fora. */
export function garmentArt(finishes: readonly GarmentFinish[], meshes: readonly PieceMesh[], pieceOffset: ReadonlyMap<string, number>): GarmentArt {
  const parts = meshes.map((mesh): ArtPart => {
    const start = pieceOffset.get(mesh.pieceId);
    if (start === undefined) throw new Error(`A parte ${mesh.pieceId} não está na simulação.`);
    return { pieceId: mesh.pieceId, start, count: mesh.positions.length / 2, grain: mesh.grain };
  });
  return { parts, prints: artPrints(finishes, parts) };
}

/** As estampas no tecido plano, para as partes que já estão na malha: mover a arte não pede outra malha. */
export function artPrints(finishes: readonly GarmentFinish[], parts: readonly ArtPart[]): ArtPrint[] {
  const byId = new Map(parts.map((p) => [p.pieceId, p]));
  const prints: ArtPrint[] = [];
  for (const f of finishes) {
    const part = byId.get(f.piece);
    if (!part || f.shape.kind !== "estampa" || !f.image) continue;
    const corners = f.shape.corners.map((c) => onCloth(part.grain, c)) as ArtPrint["corners"];
    prints.push({ pieceId: f.piece, finishId: f.finishId, image: f.image, corners });
  }
  return prints;
}
