/**
 * Ordem dos tamanhos de uma grade. A grade fica no banco em jsonb, e o Postgres guarda as
 * chaves pelo comprimento e depois pela letra ("G", "M", "P"): quem lê precisa devolver a
 * ordem da confecção. Sem dependências: usado pelo app e pelos PDFs.
 */

/** Tamanhos em letra, do menor para o maior. */
const LETTER_ORDER = ["RN", "PP", "P", "M", "G", "GG", "XG", "XGG", "EG", "EGG", "EXG", "G1", "G2", "G3", "G4", "G5", "G6"];

function rank(size: string): [number, number] {
  const s = size.trim().toUpperCase();
  const letter = LETTER_ORDER.indexOf(s);
  if (letter >= 0) return [0, letter];
  // Numeração (2, 4, 36, 38…) e infantil em meses ("6M"): pelo número.
  const n = /^(\d+(?:[.,]\d+)?)/.exec(s);
  if (n) return [1, Number(n[1]!.replace(",", "."))];
  return [2, 0];
}

/**
 * Os tamanhos na ordem da grade: letras (PP, P, M, G, GG…), depois números em ordem
 * crescente; o que não reconhece (ex.: "Único") fica no fim, na ordem em que veio.
 */
export function sortSizes(sizes: Iterable<string>): string[] {
  return [...sizes]
    .map((s, i) => ({ s, i, r: rank(s) }))
    .sort((a, b) => a.r[0] - b.r[0] || a.r[1] - b.r[1] || a.i - b.i)
    .map((x) => x.s);
}

/** A mesma grade, com as chaves na ordem dos tamanhos. */
export function sortSizeCounts<T>(counts: Record<string, T>): Record<string, T> {
  const out: Record<string, T> = {};
  for (const k of sortSizes(Object.keys(counts))) out[k] = counts[k]!;
  return out;
}
