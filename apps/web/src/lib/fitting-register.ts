/**
 * Registrar a prova (Fase 21.3): a rodada, as fotos e os ajustes numa chamada só (`register_fitting`). Separado
 * da Server Action para ser testado; o login é conferido lá, e a permissão de verdade é a do banco.
 */
import { dbErrorMessage } from "./db-error";
import { readFittingRequest } from "./fitting-requests";
import { FITTING_CRITERIA, FITTING_MAX_PHOTOS, isFittingPhotoPath } from "./fittings";
import { isUuid } from "./ids";
import { noAccessText } from "./member-access";
import type { createClient } from "./supabase/server";
import type { FittingResult } from "./supabase/database.types";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type RegisterFittingState = {
  ok?: string;
  error?: string;
  /** As fotos que ficaram na prova. */
  photos?: string[];
  /** A prova não foi gravada e os arquivos enviados já foram apagados. */
  removed?: boolean;
};

const TEXTS = { noPermission: noAccessText("colecao"), fallback: "Não foi possível registrar a prova. Tente de novo." };
const RESULTS: FittingResult[] = ["aprovada", "ajustar", "descartar"];
const INVALID = "Recarregue a página e tente de novo.";

const field = (formData: FormData, name: string, max: number) => {
  const s = String(formData.get(name) ?? "").trim();
  return s.length > max ? null : s;
};

export async function registerFittingWith(supabase: Supabase, orgId: string, productId: string, formData: FormData): Promise<RegisterFittingState> {
  const photos = formData.getAll("photos").map(String);
  if (photos.length > FITTING_MAX_PHOTOS || !photos.every((p) => isFittingPhotoPath(p, orgId, productId))) {
    return { error: `Até ${FITTING_MAX_PHOTOS} fotos, enviadas pela tela de provas.` };
  }
  // Recusa de antes do banco não apaga nada: num reenvio, a prova pode já existir com estes arquivos.
  const id = formData.get("id");
  if (typeof id !== "string" || !isUuid(id)) return { error: INVALID };
  const result = formData.get("result");
  if (!RESULTS.includes(result as FittingResult)) return { error: "Escolha o resultado da prova: aprovada, ajustar ou descartar." };
  const size = field(formData, "size", 20);
  const note = field(formData, "note", 1000);
  if (size === null) return { error: "Tamanho provado com até 20 caracteres." };
  if (note === null) return { error: "A observação geral tem até 1000 caracteres." };
  const criteria: Record<string, string | null> = {};
  for (const { key, column } of FITTING_CRITERIA) {
    const v = field(formData, key, 300);
    if (v === null) return { error: "Cada nota de critério tem até 300 caracteres." };
    criteria[column] = v || null;
  }
  const patternId = String(formData.get("pattern_id") ?? "") || null;
  const version = String(formData.get("version") ?? "") ? Number(formData.get("version")) : null;
  if ((patternId && !isUuid(patternId)) || (version !== null && !(Number.isInteger(version) && version >= 1))) return { error: INVALID };
  const washed = formData.get("washed");
  const request = readFittingRequest(formData, { photos, discarded: result === "descartar" });
  if ("error" in request) return { error: request.error };

  const { data, error } = await supabase.rpc("register_fitting", {
    p_id: id,
    p_product_id: productId,
    p_result: result as FittingResult,
    p_size: size || null,
    p_note: note || null,
    p_criteria: criteria,
    p_photos: photos,
    p_pattern_id: patternId,
    p_pattern_version: version,
    p_pilot_washed: washed === "sim" ? true : washed === "nao" ? false : null,
    p_items: request.items,
    p_checks: request.checks,
  });

  let saved = data;
  if (error) {
    // A resposta pode ter falhado com a prova já gravada: só apaga arquivo se o banco respondeu e ela não está lá.
    const found = await supabase.from("product_fittings").select("*").eq("id", id).eq("org_id", orgId).eq("product_id", productId).maybeSingle();
    saved = found.data ?? null;
    if (!saved) {
      const message = dbErrorMessage(error, TEXTS);
      if (found.error || !error.code || photos.length === 0) return { error: message };
      const { error: removeError } = await supabase.storage.from("provas").remove(photos);
      return { error: message, removed: !removeError };
    }
  }
  if (!saved) return { error: TEXTS.fallback };

  const count = request.items.length;
  const items =
    count === 0
      ? ""
      : ` ${count === 1 ? "1 ajuste foi anotado" : `${count} ajustes foram anotados`}${
          patternId ? " para o molde." : ". Eles aparecem no molde quando você ligar um a este produto."
        }`;
  const checked = request.checks.length;
  const checks = checked === 0 ? "" : ` ${checked === 1 ? "1 ajuste conferido." : `${checked} ajustes conferidos.`}`;
  return { ok: `Prova ${saved.number} registrada.${checks}${items}`, photos: saved.photos };
}
