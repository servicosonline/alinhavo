import type { Point } from "@alinhavo/geometry";
import { phaseGap } from "./scan";

/**
 * Casamento de listra e xadrez (Fase 12.17). O molde diz quais pontos se
 * encontram na costura (piques em par); cada par vira um vínculo entre duas
 * peças cortadas da mesma roupa. As duas precisam cair na mesma fase do
 * rapport e no mesmo giro: costuradas, a estampa continua de uma na outra.
 *
 * Só a diferença entre as peças é travada, não o lugar no tecido: a roupa
 * inteira pode começar em qualquer ponto da listra.
 */

/** Rapport do tecido, mm: a repetição no fio (listra horizontal na roupa) e na trama (listra vertical). 0 = sem. */
export type FabricRepeat = { warpMm: number; weftMm: number };

/** Ponto de uma peça do encaixe, nas coordenadas do contorno dela (as do molde). */
export type MatchPoint = { pieceId: string; x: number; y: number };

export type MatchLink = {
  a: MatchPoint;
  b: MatchPoint;
  /** Quantas roupas têm este vínculo (a demanda do tamanho). */
  garments: number;
  /** Para a tela: "Frente × Costas, quadril (M)". */
  label: string;
};

/** Quanto dois pontos casados podem se desencontrar, mm (só o arredondamento das posições). */
export const MATCH_TOLERANCE_MM = 0.3;

export const hasRepeat = (r: FabricRepeat | undefined): r is FabricRepeat => r !== undefined && (r.warpMm > 0 || r.weftMm > 0);

type Cut = { id: string; quantity: number; yields?: 1 | 2 };

export const copyKey = (pieceId: string, copy: number) => `${pieceId}#${copy}`;

export type MatchEdge = {
  a: string;
  b: string;
  link: MatchLink;
  /**
   * true: o encaixe cumpre. false: as duas peças já estão ligadas por outro
   * caminho, então este ponto cai onde o molde deixar (na trama, a volta do
   * corpo quase nunca é múltipla do rapport, e só uma das laterais casa).
   */
  binding: boolean;
};

/** Os vínculos cópia a cópia. Os primeiros da lista têm preferência quando nem todos podem ser cumpridos. */
export function matchEdges(links: readonly MatchLink[], pieces: readonly Cut[]): MatchEdge[] {
  const byId = new Map(pieces.map((p) => [p.id, p]));
  const parent = new Map<string, string>();
  const root = (k: string): string => {
    let r = k;
    while (parent.get(r) !== undefined) r = parent.get(r)!;
    return r;
  };
  const out: MatchEdge[] = [];
  for (const link of links) {
    const pa = byId.get(link.a.pieceId);
    const pb = byId.get(link.b.pieceId);
    if (!pa || !pb) continue;
    for (let g = 0; g < link.garments; g++) {
      const ca = Math.floor(g / (pa.yields ?? 1));
      const cb = Math.floor(g / (pb.yields ?? 1));
      if (ca >= pa.quantity || cb >= pb.quantity) continue;
      const a = copyKey(pa.id, ca);
      const b = copyKey(pb.id, cb);
      const ra = root(a);
      const rb = root(b);
      if (ra !== rb) parent.set(rb, ra);
      out.push({ a, b, link, binding: ra !== rb });
    }
  }
  return out;
}

export type MatchMember = { group: number; x: number; y: number };

/**
 * O deslocamento de cada cópia dentro da roupa (mm, com a peça no giro 0):
 * as translações da roupa são `T + (x, y)` a menos de múltiplos do rapport.
 * No giro de 180° o sinal se inverte. Cópia sem vínculo fica de fora.
 */
export function matchMembers(edges: readonly MatchEdge[], at: (point: MatchPoint) => Point): Map<string, MatchMember> {
  const next = new Map<string, { to: string; dx: number; dy: number }[]>();
  const add = (from: string, to: string, dx: number, dy: number) => {
    const list = next.get(from);
    if (list) list.push({ to, dx, dy });
    else next.set(from, [{ to, dx, dy }]);
  };
  for (const e of edges) {
    if (!e.binding) continue;
    const pa = at(e.link.a);
    const pb = at(e.link.b);
    add(e.a, e.b, pa.x - pb.x, pa.y - pb.y);
    add(e.b, e.a, pb.x - pa.x, pb.y - pa.y);
  }
  const out = new Map<string, MatchMember>();
  let group = 0;
  for (const start of next.keys()) {
    if (out.has(start)) continue;
    out.set(start, { group, x: 0, y: 0 });
    const stack = [start];
    while (stack.length) {
      const k = stack.pop()!;
      const me = out.get(k)!;
      for (const n of next.get(k)!) {
        if (out.has(n.to)) continue;
        out.set(n.to, { group, x: me.x + n.dx, y: me.y + n.dy });
        stack.push(n.to);
      }
    }
    group++;
  }
  return out;
}

/** Desencontro de dois pontos do tecido em cada sentido do rapport, mm (0 no sentido sem rapport). */
export function repeatGap(a: Point, b: Point, repeat: FabricRepeat): { warp: number; weft: number } {
  return {
    warp: repeat.warpMm > 0 ? Math.abs(phaseGap(a.x - b.x, repeat.warpMm)) : 0,
    weft: repeat.weftMm > 0 ? Math.abs(phaseGap(a.y - b.y, repeat.weftMm)) : 0,
  };
}
