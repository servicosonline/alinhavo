import type { Path64, Paths64 } from "clipper2-ts";

/**
 * Posições livres numa reta: com a fase do rapport travada (listra, xadrez)
 * ou com a dobra da peça presa na dobra do tubo, a peça só pode ficar em
 * retas do tecido, e os vértices da região livre quase nunca caem nelas.
 * Tudo em inteiros, na escala interna do motor.
 */

/** `x`: a reta é vertical (x fixo, anda em y); `y`: horizontal (y fixo, anda em x). */
export type ScanAxis = "x" | "y";

export type Span = { from: number; to: number };

/** Resto sempre positivo. */
export const mod = (v: number, m: number) => ((v % m) + m) % m;

/** Distância com sinal até o múltiplo de `m` mais perto, de −m/2 a m/2. */
export const phaseGap = (v: number, m: number) => {
  const r = mod(v, m);
  return r > m / 2 ? r - m : r;
};

/**
 * Uma fase do rapport: `at + k·m`. `m` não precisa ser inteiro (um rapport
 * de 6,35 mm somado cem vezes não pode fugir); só a posição é arredondada.
 */
export type Phase = { m: number; at: number };

/** A primeira posição inteira da fase em `from` ou depois. */
export function nextInPhase(from: number, p: Phase): number {
  const k = Math.floor((from - p.at) / p.m);
  for (let i = k; ; i++) {
    const x = Math.round(p.at + i * p.m);
    if (x >= from) return x + 0;
  }
}

/** A última posição inteira da fase em `to` ou antes. */
export function lastInPhase(to: number, p: Phase): number {
  const k = Math.ceil((to - p.at) / p.m);
  for (let i = k; ; i--) {
    const x = Math.round(p.at + i * p.m);
    if (x <= to) return x + 0;
  }
}

/** Trechos da reta dentro do polígono; a reta é avaliada um nada para cá (`below`) ou para lá do valor. */
function crossings(path: Path64, at: number, axis: ScanAxis, below: boolean): number[] {
  const cuts: number[] = [];
  for (let i = 0; i < path.length; i++) {
    const p = path[i]!;
    const q = path[(i + 1) % path.length]!;
    const [pa, pf] = axis === "x" ? [p.x, p.y] : [p.y, p.x];
    const [qa, qf] = axis === "x" ? [q.x, q.y] : [q.y, q.x];
    if (below ? pa >= at === qa >= at : pa > at === qa > at) continue;
    cuts.push(pf + ((at - pa) / (qa - pa)) * (qf - pf));
  }
  return cuts.sort((a, b) => a - b);
}

/**
 * Trechos ABERTOS da reta dentro do polígono. A borda não conta: é onde duas
 * peças se encostam. Com um vértice em cima da reta, só é dentro o que é
 * dentro dos dois lados dela.
 */
function insideSpans(path: Path64, at: number, axis: ScanAxis): Span[] {
  const pairs = (cuts: number[]) => {
    const out: Span[] = [];
    for (let i = 0; i + 1 < cuts.length; i += 2) if (cuts[i + 1]! > cuts[i]!) out.push({ from: cuts[i]!, to: cuts[i + 1]! });
    return out;
  };
  const above = pairs(crossings(path, at, axis, false));
  if (!path.some((p) => (axis === "x" ? p.x : p.y) === at)) return above;
  const out: Span[] = [];
  for (const a of above) {
    for (const b of pairs(crossings(path, at, axis, true))) {
      const from = Math.max(a.from, b.from);
      const to = Math.min(a.to, b.to);
      if (to > from) out.push({ from, to });
    }
  }
  return out;
}

/** Trechos livres (fechados, inteiros, em ordem) da reta entre `from` e `to`, fora de todos os polígonos. */
export function freeSpans(blocked: Paths64, at: number, axis: ScanAxis, from: number, to: number): Span[] {
  const spans = blocked.flatMap((p) => insideSpans(p, at, axis)).sort((a, b) => a.from - b.from);
  const out: Span[] = [];
  let start = from;
  const push = (end: number) => {
    const s = Math.ceil(start - 1e-9) + 0; // sem "−0"
    const e = Math.min(to, end === Infinity ? to : Math.floor(end + 1e-9));
    if (e >= s) out.push({ from: s, to: e });
  };
  for (const s of spans) {
    if (s.to <= start) continue;
    if (s.from >= start) push(s.from);
    start = s.to;
    if (start > to) return out;
  }
  push(Infinity);
  return out;
}
