/**
 * O envio do pedido da Prova 3D (`request_pattern_adjustment`). O servidor refaz a sequência a partir da versão
 * pedida e só grava se ela se aplicar inteira; do desenho de quem pede, nada é gravado. Separado da Server Action
 * para ser testado. Permissão, produto, lacre e o envio repetido são do banco.
 */
import { migratePattern, validatePattern } from "@alinhavo/geometry";
import { dbErrorMessage } from "../db-error";
import { isUuid } from "../ids";
import { noAccessText } from "../member-access";
import type { createClient } from "../supabase/server";
import { readAdjustments, replayAdjustments, REQUEST_NOTE_MAX, type LabeledAdjustment } from "./adjustment-request";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** O que a tela manda. O `id` nasce nela e é o mesmo em toda tentativa do mesmo pedido. */
export type AdjustmentRequestInput = { id: string; adjustments: unknown; size: string; note: string };
export type AdjustmentRequestResult = { ok: true; count: number } | { ok: false; error: string };

const INVALID = "O pedido veio num formato inválido. Recarregue a página e tente de novo.";
const TEXTS = { noPermission: noAccessText("colecao"), fallback: "Não foi possível enviar o pedido. Tente de novo." };

export async function requestAdjustmentWith(
  supabase: Supabase,
  orgId: string,
  patternId: string,
  version: number,
  input: AdjustmentRequestInput,
): Promise<AdjustmentRequestResult> {
  if (!isUuid(orgId) || !isUuid(patternId) || !Number.isInteger(version) || version < 1 || !input || typeof input !== "object") {
    return { ok: false, error: INVALID };
  }
  const list = readAdjustments(input.adjustments);
  const { id, size, note } = input;
  if (!list || typeof id !== "string" || !isUuid(id) || typeof size !== "string" || typeof note !== "string") return { ok: false, error: INVALID };
  if (note.trim().length > REQUEST_NOTE_MAX) return { ok: false, error: `O recado tem até ${REQUEST_NOTE_MAX} caracteres.` };

  const { data, error } = await supabase
    .from("pattern_versions")
    .select("document")
    .eq("org_id", orgId)
    .eq("pattern_id", patternId)
    .eq("number", version)
    .maybeSingle();
  if (error) return { ok: false, error: TEXTS.fallback };
  const doc = migratePattern(data?.document);
  if (!doc || validatePattern(doc).length > 0) return { ok: false, error: `A versão ${version} deste molde não pôde ser lida. Nada foi enviado.` };
  const replayed = replayAdjustments(doc, list);
  if (!replayed) {
    return { ok: false, error: `Os ajustes não se aplicam à versão ${version} do molde. Desfaça, recarregue a página e ajuste de novo. Nada foi enviado.` };
  }

  const send = (adjustments: LabeledAdjustment[]) =>
    supabase.rpc("request_pattern_adjustment", {
      p_id: id,
      p_pattern_id: patternId,
      p_pattern_version: version,
      p_adjustments: adjustments,
      p_size: size.trim() || null,
      p_note: note.trim() || null,
    });
  let sent = await send(replayed.adjustments);
  // O site pode entrar no ar antes da migração: o banco de antes recusa o campo `action`, sem gravar nada.
  if (sent.error?.code === "22023" && sent.error.message.includes("formato inválido")) {
    sent = await send(replayed.adjustments.map((a) => ({ ...a, action: undefined })));
  }
  if (sent.error || !sent.data) return { ok: false, error: dbErrorMessage(sent.error, TEXTS) };
  return { ok: true, count: list.length };
}
