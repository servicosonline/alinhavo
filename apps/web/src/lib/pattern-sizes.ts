/**
 * Os tamanhos da versão atual dos moldes (Fase 20.3), para a grade da OP e das variantes de cor. Traz só a lista
 * de tamanhos, não o molde inteiro. Molde separado em dois blocos (Fase 12.10) dá as duas grades juntas, o
 * regular antes. Recebe o cliente do banco: vale a RLS de quem está logado.
 */
import { currentVersionsFilter } from "./prova/look-options";
import type { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type SizedPattern = { id: string; current_version: number; block_of: string | null };

export type PatternSizes = {
  /** Molde → tamanhos (sem o que ainda não tem versão). */
  sizes: Map<string, string[]>;
  /** Moldes que têm versão, mas os tamanhos não vieram: a tela avisa, nunca abre outra grade calada. */
  unread: Set<string>;
};

/** Filtros por consulta: cada um tem uns 70 caracteres, e o endereço tem limite. */
const CHUNK = 50;

function readSizes(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const list = raw.filter((s): s is string => typeof s === "string" && s.trim() !== "");
  return list.length > 0 && list.length === raw.length ? [...new Set(list)] : null;
}

/** Junta o que o banco devolveu: a grade de cada molde pedido, com o outro bloco dele. */
export function joinPatternSizes(
  ids: readonly string[],
  patterns: readonly SizedPattern[],
  versions: readonly { pattern_id: string; sizes: unknown }[],
): PatternSizes {
  const own = new Map(versions.map((v) => [v.pattern_id, readSizes(v.sizes)]));
  const out: PatternSizes = { sizes: new Map(), unread: new Set() };
  for (const id of ids) {
    const blocks = blocksOf(id, patterns).filter((p) => p.current_version > 0);
    if (blocks.length === 0) continue;
    const lists = blocks.map((p) => own.get(p.id) ?? null);
    if (lists.some((l) => l === null)) out.unread.add(id);
    else out.sizes.set(id, [...new Set(lists.flatMap((l) => l!))]);
  }
  return out;
}

/** O molde e o outro bloco dele, o regular primeiro. */
function blocksOf(id: string, patterns: readonly SizedPattern[]): SizedPattern[] {
  const me = patterns.find((p) => p.id === id);
  if (!me) return [];
  const regularId = me.block_of ?? me.id;
  const regular = patterns.find((p) => p.id === regularId);
  const plus = patterns.find((p) => p.block_of === regularId);
  return [...new Set([regular, plus, me].filter((p): p is SizedPattern => p !== undefined))];
}

export async function loadPatternSizes(
  supabase: Supabase,
  orgId: string,
  ids: readonly string[],
  patterns: readonly SizedPattern[],
): Promise<PatternSizes> {
  const wanted = [...new Set(ids.flatMap((id) => blocksOf(id, patterns)))].filter((p) => p.current_version > 0);
  const chunks = Array.from({ length: Math.ceil(wanted.length / CHUNK) }, (_, i) => wanted.slice(i * CHUNK, (i + 1) * CHUNK));
  const results = await Promise.all(
    chunks.map((c) => supabase.from("pattern_versions").select("pattern_id, sizes:document->sizes").eq("org_id", orgId).or(currentVersionsFilter(c))),
  );
  return joinPatternSizes(ids, patterns, results.flatMap((r) => r.data ?? []));
}
