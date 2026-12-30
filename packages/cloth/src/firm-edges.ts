import type { PieceMesh } from "./mesh";

/**
 * Bordas acabadas (o app as usa no Acabado da Prova): numa peça pronta, o cós não deixa a cintura
 * esticar e a barra dobrada e costurada dobra menos que o tecido solto. O cós é um limite de
 * esticamento na faixa dele; a barra, mais rigidez à flexão na faixa da dobra. São duas coisas
 * separadas: a barra não limita o esticamento (a de malha precisa ceder).
 */
export type FirmEdge = {
  piece: string;
  segment: number;
  /** Quanto a borda pode esticar no comprimento (0,02 = 2%). Só aperta o limite do tecido, nunca afrouxa. */
  maxStretch?: number;
  /** Quantas vezes a faixa da dobra é mais rígida à flexão: 2 = duas camadas soltas, 8 = coladas. */
  bend?: number;
  /** Largura da faixa firme a partir da borda, em mm: a dobra da barra, ou o cós. Sem ela, o limite vale só na própria borda. */
  widthMm?: number;
};

/** Complacência do cós (entretelado e costurado), no máximo: a do jeans na trama. O tecido mais firme que isso fica como é. */
export const FIRM_STRETCH = 4e-7;

const edgeKey = (a: number, b: number) => (a < b ? a * 0x100000 + b : b * 0x100000 + a);

/**
 * O limite de esticamento das arestas da borda e da faixa firme, por chave de aresta da malha
 * (`firmEdgeKey`). Uma fileira só não segura uma calça de tecido que estica: com o limite de 2% nela, a
 * cintura do jeans com elastano ainda abria 12%.
 */
export function firmStretchLimits(mesh: PieceMesh, edges: readonly FirmEdge[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const e of edges) {
    if (e.piece !== mesh.pieceId || e.maxStretch === undefined) continue;
    for (const [a, b] of borderPairs(mesh, e.segment)) {
      const key = edgeKey(a, b);
      out.set(key, Math.min(out.get(key) ?? Infinity, Math.max(0, e.maxStretch)));
    }
    const width = e.widthMm ?? 0;
    if (!(width > 0)) continue;
    const pairs = borderPairs(mesh, e.segment);
    const p = mesh.positions;
    const near = Array.from({ length: p.length / 2 }, (_, v) =>
      pairs.some(([a, b]) => distanceToEdge(p[v * 2]!, p[v * 2 + 1]!, p[a * 2]!, p[a * 2 + 1]!, p[b * 2]!, p[b * 2 + 1]!) <= width),
    );
    for (let k = 0; k < mesh.edges.length; k += 2) {
      const a = mesh.edges[k]!;
      const b = mesh.edges[k + 1]!;
      if (!near[a] || !near[b]) continue;
      const key = edgeKey(a, b);
      out.set(key, Math.min(out.get(key) ?? Infinity, Math.max(0, e.maxStretch)));
    }
  }
  return out;
}

export const firmEdgeKey = edgeKey;

/**
 * Quantas vezes endurecer a flexão de cada estêncil (4 vértices da malha: a aresta e os dois
 * opostos), pela fração da área dele que cai na faixa dobrada: o efeito segue a largura da barra, não
 * o tamanho dos triângulos.
 */
export function firmBendFactor(mesh: PieceMesh, edges: readonly FirmEdge[]): ((i: number, j: number, o1: number, o2: number) => number) | null {
  const p = mesh.positions;
  const bands = edges
    .filter((e) => e.piece === mesh.pieceId && (e.bend ?? 1) > 1 && (e.widthMm ?? 0) > 0)
    .map((e) => ({ bend: e.bend!, width: e.widthMm!, pairs: borderPairs(mesh, e.segment) }))
    .filter((b) => b.pairs.length > 0);
  if (bands.length === 0) return null;
  const inside = (x: number, y: number, band: (typeof bands)[number]) =>
    band.pairs.some(([a, b]) => distanceToEdge(x, y, p[a * 2]!, p[a * 2 + 1]!, p[b * 2]!, p[b * 2 + 1]!) <= band.width);
  return (i, j, o1, o2) => {
    let sum = 0;
    let samples = 0;
    for (const o of [o1, o2]) {
      for (const [wi, wj, wo] of SAMPLES) {
        const x = wi * p[i * 2]! + wj * p[j * 2]! + wo * p[o * 2]!;
        const y = wi * p[i * 2 + 1]! + wj * p[j * 2 + 1]! + wo * p[o * 2 + 1]!;
        let bend = 1;
        for (const band of bands) if (inside(x, y, band)) bend = Math.max(bend, band.bend);
        sum += bend;
        samples++;
      }
    }
    return sum / samples;
  };
}

/** Centros dos 16 triângulos iguais em que um triângulo se divide (pesos dos três vértices). */
const SAMPLES: [number, number, number][] = [];
for (let a = 0; a < 4; a++) {
  for (let b = 0; a + b < 4; b++) {
    SAMPLES.push([(a + 1 / 3) / 4, (b + 1 / 3) / 4, 1 - (a + b + 2 / 3) / 4]);
    if (a + b < 3) SAMPLES.push([(a + 2 / 3) / 4, (b + 2 / 3) / 4, 1 - (a + b + 4 / 3) / 4]);
  }
}

/** Pares de vértices seguidos da borda num segmento, até o primeiro ponto do segmento seguinte. */
export function borderPairs(mesh: PieceMesh, segment: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < mesh.boundaryCount; i++) if (mesh.boundarySegment[i] === segment) out.push([i, (i + 1) % mesh.boundaryCount]);
  return out;
}

function distanceToEdge(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}
