"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { dbErrorMessage } from "@/lib/db-error";
import type { OpenAdjustments } from "@/lib/fitting-adjustments";
import { loadOpenAdjustments } from "@/lib/fitting-adjustments-read";
import { isUuid } from "@/lib/ids";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

/** A lista de novo, para quando outra pessoa respondeu um ajuste antes. */
export async function listOpenAdjustments(orgId: string, patternId: string): Promise<OpenAdjustments> {
  if (!getSupabaseConfig() || !isUuid(orgId) || !isUuid(patternId) || !(await getCurrentUser())) return { items: [], failed: true };
  return loadOpenAdjustments(await createClient(), orgId, patternId);
}

/** "Não vou fazer": quem confere o papel e avisa quem pediu é o banco (`decline_fitting_item`). */
export async function declineFittingItem(orgId: string, itemId: string, reason: string): Promise<{ error?: string }> {
  if (!getSupabaseConfig()) return { error: "O Supabase ainda não foi configurado neste ambiente." };
  if (!isUuid(orgId) || !isUuid(itemId) || typeof reason !== "string") return { error: "Pedido inválido." };
  if (!(await getCurrentUser())) return { error: "Sua sessão expirou. Entre de novo para responder." };
  const text = reason.trim();
  if (text.length < 3 || text.length > 500) return { error: "Escreva o motivo (de 3 a 500 caracteres)." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("decline_fitting_item", { p_item_id: itemId, p_reason: text });
  if (error || !data) {
    return {
      error: dbErrorMessage(error, {
        noPermission: "Você não tem permissão para responder este ajuste.",
        fallback: "Não foi possível responder. Tente de novo.",
      }),
    };
  }
  revalidatePath(`/painel/${orgId}/moldes`);
  revalidatePath(`/painel/${orgId}/produtos/${data.product_id}`);
  return {};
}
