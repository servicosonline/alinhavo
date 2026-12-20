"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/ui";
import { linkErrorMessage } from "@/lib/contractor-link";
import { isUuid } from "@/lib/ids";
import { readReturnForm } from "@/lib/lot-return";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

/*
 * O link da facção, sem conta (como o /aprovar). Quem decide se vale (link ativo, facção ativa,
 * remessa dela, quantidades) são as funções do banco; aqui só se lê o formulário.
 */

const UNAVAILABLE = "Este link não vale mais. Peça um novo para a confecção.";

function readInt(raw: FormDataEntryValue | null): number | null {
  const v = String(raw ?? "").trim();
  if (!v) return 0;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 1_000_000 ? n : null;
}

export async function confirmReceipt(token: string, lotId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!getSupabaseConfig()) return { error: "O serviço está indisponível agora." };
  if (!isUuid(token) || !isUuid(lotId)) return { error: UNAVAILABLE };
  const quantities: Record<string, number> = {};
  for (const [key, val] of formData.entries()) {
    if (!key.startsWith("qty_")) continue;
    const n = readInt(val);
    if (n === null) return { error: `A quantidade do ${key.slice(4)} precisa ser um número inteiro.` };
    quantities[key.slice(4)] = n;
  }
  const notes = String(formData.get("notes") ?? "").slice(0, 600);
  const supabase = await createClient();
  const { error } = await supabase.rpc("contractor_confirm_receipt", { p_token: token, p_lot_id: lotId, p_quantities: quantities, p_notes: notes || null });
  if (error) return { error: linkErrorMessage(error) };
  revalidatePath(`/faccao/${token}`);
  return { ok: "Recebimento confirmado. A confecção já foi avisada." };
}

export async function reportReturn(token: string, lotId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!getSupabaseConfig()) return { error: "O serviço está indisponível agora." };
  if (!isUuid(token) || !isUuid(lotId)) return { error: UNAVAILABLE };
  // Por tamanho (Fase 13.8) ou, no romaneio que já tinha só os totais, os totais.
  const ret = readReturnForm(formData);
  if ("error" in ret) return { error: ret.error };
  const notes = String(formData.get("notes") ?? "").slice(0, 600);
  const supabase = await createClient();
  const { error } = await supabase.rpc("contractor_report_return", {
    p_token: token,
    p_lot_id: lotId,
    ...(ret.bySize ? { p_sizes: ret.bySize } : { p_first: ret.totals.first, p_second: ret.totals.second, p_lost: ret.totals.lost }),
    p_notes: notes || null,
  });
  if (error) return { error: linkErrorMessage(error) };
  revalidatePath(`/faccao/${token}`);
  return { ok: "Retorno informado. Ele vale depois que a confecção conferir." };
}
