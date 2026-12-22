import type { Piece, Seam } from "@alinhavo/geometry";
import type { PieceMesh } from "./mesh";
import { isOpen, openingsOf, seamLinks, type SeamOpening } from "./seam-links";

/**
 * Acabamento das bordas da roupa, só para o desenho (a simulação não usa): por onde fechar as
 * emendas, quais bordas são livres (barra, gola, punho: ganham espessura) e, no tecido plano, a que
 * distância cada ponto está da costura e da dobra da barra.
 *
 * Nada aqui é inventado: a largura da barra é a margem que o molde dá àquela borda (a margem de uma
 * borda livre fica dobrada para dentro). Margem 0 = borda crua, sem marca de dobra.
 */
export type GarmentTrim = {
  /** Emendas: a, b0, b1 por vínculo (índices da simulação) e o peso de b1. */
  links: Uint32Array;
  linkWeight: Float32Array;
  /** Bordas livres, em pares de vértices seguidos no sentido do contorno. */
  free: Uint32Array;
  /** A margem de cada borda livre (por par), em mm: a barra é dobrada e fica mais grossa. */
  freeAllowance: Float32Array;
  /** Bordas costuradas, em pares como `free`: a margem delas tapa a emenda por baixo. */
  sewn: Uint32Array;
  /**
   * Mapa de distâncias (x, y por ponto, em mm; as partes lado a lado): x = até a costura mais perto
   * (negativo para lá dela); y = até a linha da dobra da barra mais perto (negativo entre a borda e a
   * dobra). O sinal só troca na própria borda: para lá de uma borda livre, a distância à costura continua
   * positiva, senão a leitura interpolada passaria por zero e desenharia uma costura onde não há.
   * Limitado a ±TRIM_FAR.
   */
  map: { data: Float32Array; width: number; height: number };
  /** Lugar de cada vértice no mapa (0 a 1); u e v no mesmo sentido do `garmentUv`. */
  uv: Float32Array;
};

/** Distância que quer dizer "longe" no mapa, em mm. */
export const TRIM_FAR = 64;
/**
 * Um ponto do mapa a cada 4 mm: a distância a uma borda é linear, então a leitura interpolada é exata
 * nas retas e erra décimos de mm nas curvas.
 */
export const TRIM_TEXEL_MM = 4;
/** Largura do mapa, em pontos (4 m de tecido; o resto desce de linha). */
const MAP_WIDTH = 1024;
const PAD = 2;

type Edge = { ax: number; ay: number; bx: number; by: number; hem: number };

/** Uma parte na Prova com o que o desenho das bordas precisa saber. */
export type TrimPiece = { mesh: PieceMesh; piece: Pick<Piece, "seamAllowance" | "seamAllowanceByEdge"> };

export function garmentTrim(
  parts: readonly TrimPiece[],
  offsets: ReadonlyMap<string, number>,
  vertexCount: number,
  /** Todas as costuras do molde, também com parte que ficou fora da Prova: essa borda não é barra. */
  seams: readonly Seam[],
  openings?: readonly SeamOpening[],
): GarmentTrim {
  const byId = new Map(parts.map((p) => [p.mesh.pieceId, p.mesh]));
  const inside = seams.filter((s) => byId.has(s.a.piece) && byId.has(s.b.piece));
  const sewn = new Set(seams.flatMap((s) => [`${s.a.piece}#${s.a.segment}`, `${s.b.piece}#${s.b.segment}`]));
  const joined = new Set(inside.flatMap((s) => [`${s.a.piece}#${s.a.segment}`, `${s.b.piece}#${s.b.segment}`]));

  // O zíper aberto está descrito num lado só da costura: aqui, o trecho vale nos dois.
  const opened = [...(openings ?? [])];
  for (const s of inside) {
    const flip = s.direction === "opposite";
    for (const [from, to] of [[s.a, s.b], [s.b, s.a]] as const) {
      for (const o of openingsOf(openings, from.piece, from.segment)) {
        opened.push({ piece: to.piece, segment: to.segment, from: flip ? 1 - o.to : o.from, to: flip ? 1 - o.from : o.to });
      }
    }
  }

  const list = seamLinks(byId, offsets, inside, openings);
  const links = new Uint32Array(list.length * 3);
  const linkWeight = new Float32Array(list.length);
  list.forEach((l, i) => {
    links.set([l.a, l.b0, l.b1], i * 3);
    linkWeight[i] = l.w1;
  });

  const free: number[] = [];
  const freeAllowance: number[] = [];
  const sewnEdges: number[] = [];
  const cells = parts.map(({ mesh, piece }) => {
    const off = offsets.get(mesh.pieceId);
    if (off === undefined) throw new Error(`A parte ${mesh.pieceId} não está na simulação.`);
    const g = mesh.grainCoords;
    const nb = mesh.boundaryCount;
    // u na trama, v no fio, como em `garmentUv`.
    const px = Float64Array.from({ length: nb }, (_, i) => g[i * 2 + 1]!);
    const py = Float64Array.from({ length: nb }, (_, i) => g[i * 2]!);
    const seamEdges: Edge[] = [];
    const hemEdges: Edge[] = [];
    const rawEdges: Edge[] = [];
    for (let i = 0; i < nb; i++) {
      const j = (i + 1) % nb;
      const segment = mesh.boundarySegment[i]!;
      const key = `${mesh.pieceId}#${segment}`;
      const t0 = mesh.boundaryT[i]!;
      const t1 = mesh.boundarySegment[j] === segment ? mesh.boundaryT[j]! : 1;
      const isSewn = sewn.has(key);
      const open = isSewn && isOpen(openingsOf(opened, mesh.pieceId, segment), (t0 + t1) / 2);
      const edge = { ax: px[i]!, ay: py[i]!, bx: px[j]!, by: py[j]!, hem: 0 };
      if (joined.has(key) && !open) {
        seamEdges.push(edge);
        sewnEdges.push(off + i, off + j);
        continue;
      }
      free.push(off + i, off + j);
      const allowance = isSewn ? 0 : (piece.seamAllowanceByEdge?.[segment] ?? piece.seamAllowance);
      freeAllowance.push(allowance);
      (allowance > 0 ? hemEdges : rawEdges).push({ ...edge, hem: allowance });
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < nb; i++) {
      minX = Math.min(minX, px[i]!);
      maxX = Math.max(maxX, px[i]!);
      minY = Math.min(minY, py[i]!);
      maxY = Math.max(maxY, py[i]!);
    }
    return {
      off,
      mesh,
      px,
      py,
      seamEdges,
      hemEdges,
      rawEdges,
      minX,
      minY,
      width: Math.ceil((maxX - minX) / TRIM_TEXEL_MM) + 1 + 2 * PAD,
      height: Math.ceil((maxY - minY) / TRIM_TEXEL_MM) + 1 + 2 * PAD,
      x: 0,
      y: 0,
    };
  });

  // As partes em prateleiras, da mais alta para a mais baixa.
  const width = Math.max(MAP_WIDTH, ...cells.map((c) => c.width));
  let x = 0;
  let y = 0;
  let shelf = 0;
  for (const c of [...cells].sort((a, b) => b.height - a.height)) {
    if (x + c.width > width) {
      x = 0;
      y += shelf;
      shelf = 0;
    }
    c.x = x;
    c.y = y;
    x += c.width;
    shelf = Math.max(shelf, c.height);
  }
  const height = Math.max(1, y + shelf);

  const data = new Float32Array(width * height * 2).fill(TRIM_FAR);
  const uv = new Float32Array(vertexCount * 2);
  for (const c of cells) {
    const g = c.mesh.grainCoords;
    for (let i = 0; i < g.length / 2; i++) {
      uv[(c.off + i) * 2] = (c.x + PAD + (g[i * 2 + 1]! - c.minX) / TRIM_TEXEL_MM + 0.5) / width;
      uv[(c.off + i) * 2 + 1] = (c.y + PAD + (g[i * 2]! - c.minY) / TRIM_TEXEL_MM + 0.5) / height;
    }
    for (let row = 0; row < c.height; row++) {
      const qy = c.minY + (row - PAD) * TRIM_TEXEL_MM;
      for (let col = 0; col < c.width; col++) {
        const qx = c.minX + (col - PAD) * TRIM_TEXEL_MM;
        let seam = Infinity;
        for (const e of c.seamEdges) seam = Math.min(seam, edgeDistance(e, qx, qy));
        let hem = Infinity;
        let fold = Infinity;
        let nearestHem = 0;
        for (const e of c.hemEdges) {
          const d = edgeDistance(e, qx, qy);
          fold = Math.min(fold, d - e.hem);
          if (d < hem) {
            hem = d;
            nearestHem = e.hem;
          }
        }
        if (!insidePolygon(c.px, c.py, qx, qy)) {
          let nearest = Math.min(seam, hem);
          for (const e of c.rawEdges) nearest = Math.min(nearest, edgeDistance(e, qx, qy));
          if (hem <= nearest) fold = -hem - nearestHem;
          if (seam <= nearest) seam = -seam;
        }
        const k = ((c.y + row) * width + c.x + col) * 2;
        data[k] = Math.min(TRIM_FAR, Math.max(-TRIM_FAR, seam));
        data[k + 1] = Math.min(TRIM_FAR, Math.max(-TRIM_FAR, fold));
      }
    }
  }
  return { links, linkWeight, free: Uint32Array.from(free), freeAllowance: Float32Array.from(freeAllowance), sewn: Uint32Array.from(sewnEdges), map: { data, width, height }, uv };
}

function edgeDistance(e: Edge, x: number, y: number): number {
  const dx = e.bx - e.ax;
  const dy = e.by - e.ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - e.ax) * dx + (y - e.ay) * dy) / len2)) : 0;
  return Math.hypot(e.ax + dx * t - x, e.ay + dy * t - y);
}

function insidePolygon(px: Float64Array, py: Float64Array, x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = px.length - 1; i < px.length; j = i++) {
    if (py[i]! > y !== py[j]! > y && x < ((px[j]! - px[i]!) * (y - py[i]!)) / (py[j]! - py[i]!) + px[i]!) inside = !inside;
  }
  return inside;
}
