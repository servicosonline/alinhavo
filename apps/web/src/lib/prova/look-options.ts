import { migratePattern, validatePattern } from "@alinhavo/geometry";
import type { ProvaFabricOption } from "./fabric-options";
import type { LookOption } from "./look";
import type { FabricId } from "./protocol";

/** Quantos moldes da organização o look oferece (os mais recentes): cada um vai inteiro para a página. */
export const LOOK_OPTIONS_MAX = 12;

/**
 * Roupas do look na Prova do painel: os outros moldes da organização, cada um
 * na versão atual, na ordem de `patterns`. Versão que não lê ou não valida
 * fica de fora (o look não pode quebrar a Prova). `versions` vem do banco
 * (pela RLS); só conta a versão atual de cada molde.
 */
export function lookOptionsFrom(
  patterns: readonly { id: string; name: string; current_version: number; group?: string; fabric?: FabricId }[],
  versions: readonly { pattern_id: string; number: number; document: unknown }[],
): LookOption[] {
  const out: LookOption[] = [];
  for (const p of patterns) {
    const v = versions.find((x) => x.pattern_id === p.id && x.number === p.current_version);
    if (!v) continue;
    const doc = migratePattern(v.document);
    if (!doc || validatePattern(doc).length > 0) continue;
    out.push({ id: p.id, name: p.name, doc, ...(p.group ? { group: p.group } : {}), ...(p.fabric ? { fabric: p.fabric } : {}) });
  }
  return out;
}

/** Até quantos moldes da mesma coleção o look traz (além dos recentes). */
export const LOOK_COLLECTION_MAX = 24;

/**
 * Moldes do look: primeiro os da mesma coleção do produto em prova (Fase 10.4: a banca monta o look da
 * coleção), marcados com o nome dela; depois os mais recentes da organização, sem repetir. O total é
 * `LOOK_OPTIONS_MAX` ou o tanto da coleção, se for maior: o limite nunca tira um molde da coleção.
 */
export function lookPatterns<P extends { id: string }>(
  collection: { name: string; patterns: readonly P[] } | null,
  recent: readonly P[],
): (P & { group?: string })[] {
  const own = (collection?.patterns ?? []).slice(0, LOOK_COLLECTION_MAX).map((p) => ({ ...p, group: collection!.name }));
  const seen = new Set(own.map((p) => p.id));
  const rest = recent.filter((p) => !seen.has(p.id));
  return [...own, ...rest].slice(0, Math.max(LOOK_OPTIONS_MAX, own.length));
}

/**
 * Filtro do PostgREST para buscar só a versão atual de cada molde, numa
 * consulta: `or=(and(pattern_id.eq.X,number.eq.N),…)`. Os ids são uuid
 * (conferidos antes), então não há o que escapar.
 */
export function currentVersionsFilter(patterns: readonly { id: string; current_version: number }[]): string {
  return patterns.map((p) => `and(pattern_id.eq.${p.id},number.eq.${Math.trunc(p.current_version)})`).join(",");
}

/**
 * Tecido de cada molde do look: o do produto ligado a ele (um produto por molde), pelo preset que o tecido
 * cadastrado usa na Prova. Molde sem produto, produto sem tecido ou tecido que não veio fica de fora (a roupa
 * entra com o tecido do molde em prova, como antes). O look usa só o preset, não o ajuste do cadastro.
 */
export function lookFabrics(
  products: readonly { pattern_id: string | null; fabric_id: string | null }[],
  fabrics: readonly Pick<ProvaFabricOption, "id" | "preset">[],
): Map<string, FabricId> {
  const preset = new Map(fabrics.map((f) => [f.id, f.preset]));
  const out = new Map<string, FabricId>();
  for (const p of products) {
    const f = p.pattern_id && p.fabric_id ? preset.get(p.fabric_id) : undefined;
    if (p.pattern_id && f) out.set(p.pattern_id, f);
  }
  return out;
}
