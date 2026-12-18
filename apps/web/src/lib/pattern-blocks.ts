import "server-only";
import { migratePattern, validatePattern, type PatternDocument } from "@alinhavo/geometry";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Fase 12.10: o outro bloco de um molde separado em dois (regular e plus).
 * O plus aponta para o regular (`block_of`); daqui se acha o par dos dois lados.
 * Lê pela RLS (quem vê o molde vê os dois).
 */

export type OtherBlock = { id: string; name: string; current_version: number; block_label: "regular" | "plus" };

export async function otherBlock(supabase: Supabase, orgId: string, patternId: string): Promise<OtherBlock | null> {
  const { data: me } = await supabase.from("patterns").select("block_of, block_label").eq("id", patternId).eq("org_id", orgId).maybeSingle();
  if (!me?.block_label) return null;
  const q = supabase.from("patterns").select("id, name, current_version, block_label").eq("org_id", orgId).is("archived_at", null);
  const { data } = me.block_of ? await q.eq("id", me.block_of).maybeSingle() : await q.eq("block_of", patternId).maybeSingle();
  if (!data?.block_label) return null;
  return { id: data.id, name: data.name, current_version: data.current_version, block_label: data.block_label };
}

/** O outro bloco com o documento da versão atual (sem versão ou ilegível: null). */
export async function otherBlockDocument(
  supabase: Supabase,
  orgId: string,
  patternId: string,
): Promise<(OtherBlock & { doc: PatternDocument }) | null> {
  const block = await otherBlock(supabase, orgId, patternId);
  if (!block || block.current_version < 1) return null;
  const { data } = await supabase.from("pattern_versions").select("document").eq("pattern_id", block.id).eq("number", block.current_version).maybeSingle();
  const doc = migratePattern(data?.document);
  if (!doc || validatePattern(doc).length > 0) return null;
  return { ...block, doc };
}
