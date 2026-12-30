/**
 * Conferir um ajuste no diário, sem registrar prova (`check_fitting_item`), e o aviso dos ajustes em aberto antes
 * do lacre (Fase 21.4). Separado das Server Actions para ser testado; a permissão de verdade é a do banco.
 */
import { dbErrorMessage } from "./db-error";
import { readFittingItem } from "./fitting-requests";
import { isUuid } from "./ids";
import { noAccessText } from "./member-access";
import type { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type CheckFittingState = { ok?: string; error?: string; /** Um ajuste novo foi pedido ao molde. */ asked?: boolean };

const TEXTS = { noPermission: noAccessText("colecao"), fallback: "Não foi possível conferir o ajuste. Tente de novo." };
const INVALID = "Recarregue a página e tente de novo.";

/** O ajuste novo do "Ainda não" (`adjustment`, em JSON), como o cartão da tela o manda, com o valor em cm. */
function readAdjustment(value: unknown) {
  let raw: unknown;
  try {
    raw = JSON.parse(String(value ?? ""));
  } catch {
    return { error: INVALID };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: INVALID };
  const { region, side, action, cm, note } = raw as Record<string, unknown>;
  return readFittingItem({ region, side, action, cm, note }, []);
}

/**
 * `item`, `result` e, no "Ainda não", `adjustment` e `request_id`. O id do envio nasce na tela e é o mesmo em
 * toda tentativa, então mandar de novo não pede duas vezes.
 */
export async function checkFittingItemWith(supabase: Supabase, formData: FormData): Promise<CheckFittingState> {
  const item = formData.get("item");
  const result = formData.get("result");
  if (typeof item !== "string" || !isUuid(item) || (result !== "resolveu" && result !== "ainda_nao")) return { error: INVALID };
  let again = {};
  if (result === "ainda_nao") {
    const requestId = formData.get("request_id");
    if (typeof requestId !== "string" || !isUuid(requestId)) return { error: INVALID };
    const read = readAdjustment(formData.get("adjustment"));
    if ("error" in read) return { error: read.error };
    again = { p_new_item: read.item, p_request_id: requestId };
  }
  const { error } = await supabase.rpc("check_fitting_item", { p_item_id: item, p_result: result, ...again });
  if (error) return { error: dbErrorMessage(error, TEXTS) };
  return result === "resolveu"
    ? { ok: "Marcado como resolvido." }
    : { ok: "O ajuste foi pedido de novo para o molde.", asked: true };
}

/**
 * O lacre encerra os ajustes em aberto: só passa com a confirmação marcada (`confirm_open`) e com todos eles
 * vistos na tela (`open_item`). `null` = pode lacrar.
 */
export function sealOpenError(openIds: readonly string[], formData: FormData): string | null {
  if (openIds.length === 0) return null;
  const seen = new Set(formData.getAll("open_item").map(String));
  if (formData.get("confirm_open") === "sim" && openIds.every((id) => seen.has(id))) return null;
  const n = openIds.length;
  return `${n === 1 ? "Há 1 ajuste em aberto" : `Há ${n} ajustes em aberto`}: confira a lista e marque que o lacre encerra ${n === 1 ? "esse ajuste" : "esses ajustes"}.`;
}
