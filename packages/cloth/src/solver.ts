/**
 * Contrato mínimo do resolvedor de restrições de um subpasso (Onda 0 da
 * pesquisa da Prova, `docs/13-medida-do-solver.md`). A simulação monta as
 * restrições (esticamento, flexão, limite de esticamento e costuras) e o
 * resolvedor decide em que ordem e com que aceleração passa por elas.
 *
 * `xpbd` é a referência: a mesma ordem de sempre, número a número. As outras
 * são experimentos medidos pelo benchmark (`npm run bench -w @alinhavo/cloth`)
 * e conferidos contra ela em `solver.test.ts`; nenhuma entra na Prova sem a
 * decisão escrita no doc.
 */

/** Resolvedores disponíveis. */
export type SolverId = "xpbd" | "xpbd-ordenado" | "xpbd-chebyshev" | "xpbd-lambda";

export const SOLVER_IDS: readonly SolverId[] = ["xpbd", "xpbd-ordenado", "xpbd-chebyshev", "xpbd-lambda"];

/** As restrições de um subpasso, como a simulação as resolve uma a uma. */
export type ConstraintPasses = {
  /** x, y, z de cada vértice, em mm (alterado no lugar). */
  readonly x: Float64Array;
  readonly stretchCount: number;
  readonly curveCount: number;
  /** Esticamento da aresta k (h² = passo ao quadrado, para a complacência). */
  stretch(k: number, h2: number): void;
  /** Flexão de curvatura k. */
  curve(k: number, h2: number): void;
  /** Esticamento e flexão com o multiplicador λ acumulado desde `resetMultipliers` (o XPBD do artigo). */
  stretchXpbd(k: number, h2: number): void;
  curveXpbd(k: number, h2: number): void;
  /** Zera os multiplicadores (no começo do subpasso). */
  resetMultipliers(): void;
  /** Limite de esticamento da aresta k (as mesmas arestas do esticamento). */
  limit(k: number): void;
  /** Todas as arestas, todas as dobras e todos os limites, na ordem de k: o mesmo que chamar um a um, mais rápido. */
  stretchAll(h2: number): void;
  curveAll(h2: number): void;
  limitAll(): void;
  /** Todas as costuras. */
  seams(): void;
};

/** Um resolvedor: passa `iterations` vezes pelas restrições de um subpasso. */
export type Solver = {
  readonly id: SolverId;
  project(c: ConstraintPasses, h2: number, iterations: number): void;
};

/** O que o resolvedor pode olhar uma vez, ao montar: as arestas de esticamento e a posição inicial. */
export type SolverSetup = { stretchEdges: ArrayLike<number>; x: Float64Array; rho?: number };

/**
 * Raio espectral estimado da iteração, para o Chebyshev (Wang, 2015). Mais
 * alto acelera mais e arrisca instabilidade: com 0,9 a calça do benchmark
 * caiu até o chão; o valor é o escolhido no doc da medida.
 */
export const CHEBYSHEV_RHO = 0.6;

export function createSolver(id: SolverId, setup: SolverSetup): Solver {
  if (id === "xpbd") return { id, project: projectReference };
  if (id === "xpbd-ordenado") return orderedSolver(setup);
  if (id === "xpbd-lambda") return { id, project: projectWithMultipliers };
  return chebyshevSolver(setup);
}

/** A referência: esticamento, flexão, limite e costuras, nessa ordem, em cada iteração. */
function projectReference(c: ConstraintPasses, h2: number, iterations: number) {
  for (let it = 0; it < iterations; it++) sweep(c, h2);
}

function sweep(c: ConstraintPasses, h2: number) {
  c.stretchAll(h2);
  c.curveAll(h2);
  // O limite de esticamento vem antes das costuras: elas têm a palavra
  // final, e a costura não abre (o esticamento a mais fica local, junto dela).
  c.limitAll();
  c.seams();
}

/**
 * O XPBD como no artigo (Macklin, Müller e Chentanez, 2016): o multiplicador
 * λ de cada restrição complacente se acumula nas iterações do subpasso. Na
 * referência ele recomeça a cada iteração, e então cada iteração a mais
 * endurece o tecido (com iterações infinitas, a complacência some): o tecido
 * muda com o número de iterações. Aqui a complacência vale com qualquer
 * número delas, e mais iterações só chegam mais perto da mesma resposta.
 */
function projectWithMultipliers(c: ConstraintPasses, h2: number, iterations: number) {
  c.resetMultipliers();
  for (let it = 0; it < iterations; it++) {
    for (let k = 0; k < c.stretchCount; k++) c.stretchXpbd(k, h2);
    for (let k = 0; k < c.curveCount; k++) c.curveXpbd(k, h2);
    for (let k = 0; k < c.stretchCount; k++) c.limit(k);
    c.seams();
  }
}

/**
 * Gauss-Seidel em ordem de altura: o esticamento e o limite de esticamento
 * das arestas de cima para baixo (pelo meio da aresta na posição inicial), e
 * de baixo para cima na iteração seguinte (Gauss-Seidel simétrico). A ideia:
 * numa roupa pendurada no quadril, a correção do alto desceria a perna numa
 * passada. Medido no benchmark, quase não muda (ver o doc).
 */
function orderedSolver({ stretchEdges, x }: SolverSetup): Solver {
  const count = stretchEdges.length / 2;
  const height = (k: number) => x[stretchEdges[k * 2]! * 3 + 1]! + x[stretchEdges[k * 2 + 1]! * 3 + 1]!;
  const order = Uint32Array.from({ length: count }, (_, k) => k).sort((a, b) => height(b) - height(a));
  return {
    id: "xpbd-ordenado",
    project(c, h2, iterations) {
      for (let it = 0; it < iterations; it++) {
        const down = it % 2 === 0;
        for (let m = 0; m < count; m++) c.stretch(order[down ? m : count - 1 - m]!, h2);
        for (let k = 0; k < c.curveCount; k++) c.curve(k, h2);
        for (let m = 0; m < count; m++) c.limit(order[down ? m : count - 1 - m]!);
        c.seams();
      }
    },
  };
}

/**
 * Aceleração de Chebyshev sobre as passadas de referência (Wang, "A
 * Chebyshev semi-iterative approach for accelerating projective and
 * position-based dynamics", 2015): x⁽ᵏ⁺¹⁾ = ω(x̂ − x⁽ᵏ⁻¹⁾) + x⁽ᵏ⁻¹⁾, com ω
 * crescendo de 1 até 2 ÷ (1 + √(1 − ρ²)). A primeira iteração é a de
 * referência; o limite de esticamento e as costuras são refeitos no fim, para
 * o passo extrapolado não abrir costura.
 */
function chebyshevSolver({ x, rho = CHEBYSHEV_RHO }: SolverSetup): Solver {
  const before = new Float64Array(x.length); // x⁽ᵏ⁻¹⁾
  const current = new Float64Array(x.length); // x⁽ᵏ⁾
  const rho2 = rho * rho;
  return {
    id: "xpbd-chebyshev",
    project(c, h2, iterations) {
      const p = c.x;
      let omega = 1;
      for (let it = 0; it < iterations; it++) {
        current.set(p);
        sweep(c, h2);
        omega = it === 0 ? 1 : it === 1 ? 2 / (2 - rho2) : 4 / (4 - rho2 * omega);
        if (it > 0) for (let i = 0; i < p.length; i++) p[i] = omega * (p[i]! - before[i]!) + before[i]!;
        before.set(current);
      }
      if (iterations > 1) {
        for (let k = 0; k < c.stretchCount; k++) c.limit(k);
        c.seams();
      }
    },
  };
}
