/** A versão atual do molde, lida do banco: a mesma leitura para as telas e para o conector de IA. */
import { migratePattern, validatePattern, type PatternDocument } from "@alinhavo/geometry";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./supabase/database.types";

/** Lida e validada (null sem versão ou ilegível); `failed` = a leitura falhou. */
export async function readPatternDocument(
  supabase: SupabaseClient<Database>,
  pattern: { id: string; current_version: number },
): Promise<{ doc: PatternDocument | null; failed: boolean }> {
  if (pattern.current_version < 1) return { doc: null, failed: false };
  const { data, error } = await supabase
    .from("pattern_versions")
    .select("document")
    .eq("pattern_id", pattern.id)
    .eq("number", pattern.current_version)
    .maybeSingle();
  if (error) return { doc: null, failed: true };
  const doc = migratePattern(data?.document);
  return { doc: doc && validatePattern(doc).length === 0 ? doc : null, failed: false };
}
