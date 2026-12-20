import { incircle, orient2d } from "robust-predicates";
import type { Point } from "@alinhavo/geometry";

/**
 * Triangulação de Delaunay com a borda forçada, em contas exatas: a reserva
 * de `mesh.ts` para as peças que o par Delaunator + Constrainautor recusa.
 *
 * Por que eles recusam: o Delaunator decide "dentro do círculo" em ponto
 * flutuante comum e, nos lados retos e compridos do molde, às vezes devolve um
 * triângulo de área zero ou virado. O Constrainautor, que confia na
 * triangulação que recebe, então se perde (recusa, ou gira sem fim).
 *
 * Aqui nada depende de arredondamento: corta as orelhas do polígono da borda,
 * põe os pontos internos um a um e troca diagonais até ser Delaunay, sempre
 * pelo sinal exato de `robust-predicates`. A borda nunca precisa ser forçada,
 * porque o polígono é o ponto de partida. Os pontos são os recebidos, sem
 * mexer nem acrescentar (as costuras casam pela posição de cada um na borda).
 *
 * É mais lenta que o Delaunator (procura o triângulo de cada ponto por
 * varredura), mas o trabalho tem fim conhecido.
 */

/** A borda não é um polígono simples: cruza, encosta em si mesma ou repete ponto. */
export class OutlineError extends Error {}

/**
 * Triângulos (índices em `points`, área positiva) do polígono formado pelos
 * vértices 0..nb-1, passando por todos os outros pontos, que precisam estar
 * dentro dele. `extra`: arestas internas que têm de aparecer.
 */
export function triangulateExact(points: readonly Point[], nb: number, extra: readonly [number, number][] = []): number[] {
  const n = points.length;
  // Sinal exato da área do triângulo (positivo = mesmo sentido de signedArea > 0).
  const side = (a: number, b: number, c: number) => {
    const [p, q, r] = [points[a]!, points[b]!, points[c]!];
    return -orient2d(p.x, p.y, q.x, q.y, r.x, r.y);
  };

  // A malha: para cada aresta dirigida u→v, o terceiro vértice do triângulo (u, v, w).
  const third = new Map<number, number>();
  const key = (u: number, v: number) => u * n + v;
  const add = (a: number, b: number, c: number) => {
    third.set(key(a, b), c);
    third.set(key(b, c), a);
    third.set(key(c, a), b);
  };
  const remove = (a: number, b: number, c: number) => {
    third.delete(key(a, b));
    third.delete(key(b, c));
    third.delete(key(c, a));
  };
  /** Arestas que não podem ser trocadas (além da borda, que só tem triângulo de um lado). */
  const locked = new Set<number>();

  /** Troca a diagonal u–v (dos triângulos u,v,w e v,u,x) por w–x. */
  const flip = (u: number, v: number, w: number, x: number) => {
    remove(u, v, w);
    remove(v, u, x);
    add(w, u, x);
    add(x, v, w);
  };

  /** Lawson: troca diagonais a partir destas arestas até todas serem Delaunay. */
  const legalize = (stack: [number, number][]) => {
    while (stack.length > 0) {
      const [u, v] = stack.pop()!;
      if (locked.has(key(u, v))) continue;
      const w = third.get(key(u, v));
      const x = third.get(key(v, u));
      if (w === undefined || x === undefined) continue;
      const [a, b, c, d] = [points[u]!, points[v]!, points[w]!, points[x]!];
      // Com contas exatas, quem falha no teste do círculo está num quadrilátero convexo:
      // a troca é sempre válida, e cada uma melhora a malha, então isto termina.
      if (!(incircle(a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y) > 0)) continue;
      flip(u, v, w, x);
      stack.push([w, u], [u, x], [x, v], [v, w]);
    }
  };

  for (const [a, b, c] of clipEars(points, nb, side)) add(a, b, c);
  legalize([...third.keys()].map((k) => [Math.floor(k / n), k % n] as [number, number]));

  for (let p = nb; p < n; p++) insert(p);
  for (const [a, b] of extra) force(a, b);

  const out: number[] = [];
  for (const [k, w] of third) {
    const u = Math.floor(k / n);
    const v = k % n;
    if (u < v && u < w) out.push(u, v, w);
  }
  return out;

  function insert(p: number) {
    for (const [k, c] of third) {
      const a = Math.floor(k / n);
      const b = k % n;
      if (a > b || a > c) continue; // cada triângulo uma vez
      const ab = side(a, b, p);
      const bc = side(b, c, p);
      const ca = side(c, a, p);
      if (ab < 0 || bc < 0 || ca < 0) continue;
      const zeros = (ab === 0 ? 1 : 0) + (bc === 0 ? 1 : 0) + (ca === 0 ? 1 : 0);
      if (zeros > 1) throw new OutlineError("Dois pontos da malha no mesmo lugar.");
      if (zeros === 0) {
        remove(a, b, c);
        add(a, b, p);
        add(b, c, p);
        add(c, a, p);
        legalize([
          [a, b],
          [b, c],
          [c, a],
        ]);
        return;
      }
      // Em cima de uma aresta: os dois triângulos dela viram quatro.
      const [u, v, w] = ab === 0 ? [a, b, c] : bc === 0 ? [b, c, a] : [c, a, b];
      const x = third.get(key(u, v)) === undefined ? undefined : third.get(key(v, u));
      if (x === undefined) throw new OutlineError("Ponto interno em cima da borda.");
      remove(u, v, w);
      remove(v, u, x);
      add(w, u, p);
      add(v, w, p);
      add(u, x, p);
      add(x, v, p);
      legalize([
        [w, u],
        [v, w],
        [u, x],
        [x, v],
      ]);
      return;
    }
    throw new OutlineError("Ponto interno fora da borda.");
  }

  /** Faz a aresta a–b existir, trocando as diagonais que ela cruza (Sloan), e a trava. */
  function force(a: number, b: number) {
    const crosses = (u: number, v: number) =>
      u !== a && u !== b && v !== a && v !== b && side(a, b, u) * side(a, b, v) < 0 && side(u, v, a) * side(u, v, b) < 0;
    const queue: [number, number][] = [];
    for (const k of third.keys()) {
      const u = Math.floor(k / n);
      const v = k % n;
      if (u < v && crosses(u, v)) queue.push([u, v]);
    }
    const touched: [number, number][] = [];
    // Cada volta da fila desfaz ao menos um cruzamento; o limite é só uma rede de segurança.
    let budget = (queue.length + 1) ** 2 * 4;
    while (queue.length > 0) {
      if (budget-- <= 0) throw new Error("A aresta interna da malha não pôde ser forçada.");
      const [u, v] = queue.shift()!;
      const w = third.get(key(u, v))!;
      const x = third.get(key(v, u))!;
      // Só dá para trocar a diagonal de um quadrilátero convexo; senão, volta para o fim da fila.
      if (locked.has(key(u, v)) || !(side(w, u, x) > 0 && side(x, v, w) > 0)) {
        queue.push([u, v]);
        continue;
      }
      flip(u, v, w, x);
      if (crosses(w, x)) queue.push([w, x]);
      else touched.push([w, x]);
    }
    if (!third.has(key(a, b)) && !third.has(key(b, a))) throw new Error("A aresta interna da malha não pôde ser forçada.");
    locked.add(key(a, b)).add(key(b, a));
    legalize(touched);
  }
}

/** Corta o polígono 0..nb-1 em triângulos de área positiva, orelha por orelha. */
function clipEars(points: readonly Point[], nb: number, side: (a: number, b: number, c: number) => number): [number, number, number][] {
  const ring = Array.from({ length: nb }, (_, i) => i);
  let area = 0;
  for (let i = 0; i < nb; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % nb]!;
    area += a.x * b.y - b.x * a.y;
  }
  if (area < 0) ring.reverse();

  const out: [number, number, number][] = [];
  let at = 0;
  let misses = 0;
  while (ring.length > 3) {
    const m = ring.length;
    if (misses >= m) throw new OutlineError("A borda cruza ou encosta em si mesma.");
    const i = at % m;
    const [a, b, c] = [ring[(i + m - 1) % m]!, ring[i]!, ring[(i + 1) % m]!];
    // Orelha: canto para fora, sem outro ponto da borda dentro nem em cima do triângulo
    // (um ponto em cima do lado novo deixaria um triângulo de área zero para depois).
    const ear =
      side(a, b, c) > 0 &&
      ring.every((p) => p === a || p === b || p === c || side(a, b, p) < 0 || side(b, c, p) < 0 || side(c, a, p) < 0);
    if (!ear) {
      at = i + 1;
      misses++;
      continue;
    }
    out.push([a, b, c]);
    ring.splice(i, 1);
    // Segue adiante em vez de insistir no mesmo canto: evita um leque de lascas.
    at = i + 1;
    misses = 0;
  }
  const [a, b, c] = [ring[0]!, ring[1]!, ring[2]!];
  if (!(side(a, b, c) > 0)) throw new OutlineError("A borda cruza ou encosta em si mesma.");
  out.push([a, b, c]);
  return out;
}
