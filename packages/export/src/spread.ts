/**
 * A conta das folhas do enfesto, uma só para o encaixe (Fase 11.5) e para a Ordem de Corte (Fase 11.8).
 * Sem dependências (roda no navegador sem carregar o pdf-lib): `@alinhavo/export/spread`.
 */

/** Ponta de enfesto por folha (30 mm = 3 cm: 1,5 cm de cada lado da mesa). */
export const SPREAD_END_ALLOWANCE_MM = 30;

/** Folhas para cortar ao menos `targets` de cada tamanho com o risco de `demand` peças por folha. */
export function pliesForTargets(
  demand: Readonly<Record<string, number>>,
  targets: Readonly<Record<string, number>>,
): { plies: number; impossible: string[] } {
  let plies = 0;
  const impossible: string[] = [];
  for (const [size, want] of Object.entries(targets)) {
    if (!(want > 0)) continue;
    const per = demand[size] ?? 0;
    if (per <= 0) {
      impossible.push(size);
      continue;
    }
    plies = Math.max(plies, Math.ceil(want / per));
  }
  return { plies, impossible };
}

/** Comprimento de uma folha na mesa: o risco mais as pontas (mm). */
export function sheetLengthMm(markerLengthMm: number): number {
  return markerLengthMm + SPREAD_END_ALLOWANCE_MM;
}

/** Metros do enfesto: folhas × (risco + pontas), em metros com 2 casas. */
export function spreadMeters(plies: number, markerLengthMm: number): number {
  return Math.round(((Math.max(0, plies) * sheetLengthMm(markerLengthMm)) / 1000) * 100) / 100;
}

/** Peso em kg (2 casas) de `meters` de tecido com largura (mm) e gramatura; null sem elas. */
export function spreadKg(meters: number, widthMm: number | null | undefined, weightGsm: number | null | undefined): number | null {
  if (!(weightGsm != null && weightGsm > 0) || !(widthMm != null && widthMm > 0) || !(meters > 0)) return null;
  return Math.round(((meters * (widthMm / 1000) * weightGsm) / 1000) * 100) / 100;
}

/**
 * Folhas de uma ordem com várias cores: cada folha é de uma cor só, então as folhas saem por cor
 * (`pliesForTargets` de cada uma) e somam. Devolve também as peças a mais por tamanho e os tamanhos
 * pedidos que o risco não tem.
 */
export function pliesByColor(
  demand: Readonly<Record<string, number>>,
  colors: readonly Readonly<Record<string, number>>[],
): { plies: number; overcut: Record<string, number>; missingSizes: string[] } {
  let plies = 0;
  const overcut: Record<string, number> = {};
  const missing = new Set<string>();
  for (const quantities of colors) {
    const targets: Record<string, number> = {};
    for (const [s, q] of Object.entries(quantities)) if (q > 0) targets[s] = q;
    const r = pliesForTargets(demand, targets);
    plies += r.plies;
    r.impossible.forEach((s) => missing.add(s));
    for (const [s, per] of Object.entries(demand)) {
      const extra = r.plies * per - (targets[s] ?? 0);
      if (extra > 0) overcut[s] = (overcut[s] ?? 0) + extra;
    }
  }
  return { plies, overcut, missingSizes: [...missing] };
}
