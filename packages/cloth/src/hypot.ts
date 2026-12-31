/**
 * `Math.hypot` com 2 e 3 números, escrito aqui. O do V8 (Chrome, Edge, Node)
 * guarda os argumentos numa lista a cada chamada, e a simulação chama isto
 * dezenas de milhões de vezes por movimento. A conta é a mesma dele (divide
 * pelo maior e soma com a correção de Kahan), então o resultado sai igual até
 * o último bit; `sqrt(x² + y² + z²)` daria outro número. Nos navegadores com
 * outra conta (Safari, Firefox), a diferença fica no último algarismo.
 */
export function hypot3(x: number, y: number, z: number): number {
  const a = Math.abs(x);
  const b = Math.abs(y);
  const c = Math.abs(z);
  // Math.max em vez de comparar: aqui o maior muda a cada chamada, e o processador erraria o desvio.
  const max = Math.max(a, b, c);
  if (max === 0) return 0;
  if (max === Infinity) return Infinity;
  let r = a / max;
  const first = r * r;
  r = b / max;
  const second = r * r;
  const two = first + second;
  const lost = two - first - second;
  r = c / max;
  return Math.sqrt(two + (r * r - lost)) * max;
}

/** O mesmo com 2 números (não é `hypot3(x, y, 0)`: a correção da soma entraria de outro jeito). */
export function hypot2(x: number, y: number): number {
  const a = Math.abs(x);
  const b = Math.abs(y);
  const max = Math.max(a, b);
  if (max === 0) return 0;
  if (max === Infinity) return Infinity;
  const r = a / max;
  const s = b / max;
  return Math.sqrt(r * r + s * s) * max;
}
