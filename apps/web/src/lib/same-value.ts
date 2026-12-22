/**
 * Comparar pelo conteúdo o que volta do servidor: cada atualização da página
 * devolve os mesmos dados em objetos novos, e quem depende da identidade deles
 * (a Prova, que monta a roupa inteira de novo) recomeçaria à toa.
 */

/** Mesmo conteúdo, em qualquer ordem de campos; campo `undefined` é campo ausente. A ordem das listas importa. */
export function sameValue(a: unknown, b: unknown): boolean {
  return Object.is(a, b) || canonical(a) === canonical(b);
}

function canonical(value: unknown): string | undefined {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))) : v,
  );
}

/** O último valor recebido (`seen`) e o que vale (`kept`: o objeto antigo enquanto o conteúdo for o mesmo). */
export type Kept<T> = { seen: T; kept: T };

/**
 * O estado depois de receber `next`. Devolve o próprio `state` quando o objeto
 * já foi visto: assim o conteúdo só é comparado uma vez por objeto novo, e não
 * a cada desenho da tela.
 */
export function keepSame<T>(state: Kept<T>, next: T): Kept<T> {
  if (Object.is(state.seen, next)) return state;
  return { seen: next, kept: sameValue(state.kept, next) ? state.kept : next };
}
