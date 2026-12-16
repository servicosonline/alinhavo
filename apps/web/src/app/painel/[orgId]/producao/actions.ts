"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { readDay } from "@/lib/collection";
import { dbErrorMessage } from "@/lib/db-error";
import { isUuid } from "@/lib/ids";
import { isProductionStage, readGradeForm } from "@/lib/production";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

const EXPIRED = "Sua sessão expirou ou o pedido é inválido.";
const NO_PERMISSION = "Só donos, admins, modelistas e estilistas mexem nas ordens de produção, no plano Confecção.";

async function ctx(orgId: unknown) {
  if (!getSupabaseConfig() || !isUuid(orgId)) return null;
  if (!(await getCurrentUser())) return null;
  return { supabase: await createClient(), orgId };
}

function revalidate(orgId: string, productId?: string | null, orderId?: string) {
  revalidatePath(`/painel/${orgId}/producao`);
  if (orderId) revalidatePath(`/painel/${orgId}/producao/${orderId}`);
  if (productId) revalidatePath(`/painel/${orgId}/produtos/${productId}`);
}

/** Nova OP: produto, cor, grade, entrega e risco. O número vem do banco. */
export async function createOrder(orgId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId);
  if (!c) return { error: EXPIRED };
  const productId = String(formData.get("productId") ?? "");
  if (!isUuid(productId)) return { error: "Escolha o produto." };
  const sizes = String(formData.get("sizes") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 40);
  const grade = readGradeForm(formData, sizes);
  if ("error" in grade) return { error: grade.error };
  const colorwayRaw = String(formData.get("colorwayId") ?? "");
  const markerRaw = String(formData.get("markerId") ?? "");
  const dueOn = readDay(formData.get("dueOn"));
  if (dueOn === undefined) return { error: "Data de entrega inválida." };
  const notes = String(formData.get("notes") ?? "").trim().slice(0, 600) || null;
  const { data, error } = await c.supabase
    .from("production_orders")
    .insert({
      org_id: orgId,
      product_id: productId,
      colorway_id: isUuid(colorwayRaw) ? colorwayRaw : null,
      marker_id: isUuid(markerRaw) ? markerRaw : null,
      quantities: grade.quantities,
      due_on: dueOn,
      notes,
    })
    .select("id, number")
    .maybeSingle();
  if (error || !data) {
    return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível criar a OP." }) };
  }
  revalidate(orgId, productId);
  if (formData.get("open") === "1") redirect(`/painel/${orgId}/producao/${data.id}`);
  return { ok: `OP nº ${data.number} criada: ${grade.total} peças, em Corte.` };
}

/** Troca a etapa (o quadro arrasta, a OP tem os botões). */
export async function moveOrderStage(orgId: string, orderId: string, stage: string): Promise<{ error?: string }> {
  const c = await ctx(orgId);
  if (!c || !isUuid(orderId) || !isProductionStage(stage)) return { error: EXPIRED };
  const { data, error } = await c.supabase
    .from("production_orders")
    .update({ stage })
    .eq("id", orderId)
    .eq("org_id", orgId)
    .select("product_id");
  if (error || !data?.length) {
    return { error: error ? dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível mudar a etapa." }) : NO_PERMISSION };
  }
  revalidate(orgId, data[0]!.product_id, orderId);
  return {};
}

/** Botão de etapa na página da OP. */
export async function setOrderStage(formData: FormData) {
  const orgId = String(formData.get("orgId") ?? "");
  const orderId = String(formData.get("orderId") ?? "");
  await moveOrderStage(orgId, orderId, String(formData.get("stage") ?? ""));
}

/** Entrega e observação da OP. */
export async function updateOrder(orgId: string, orderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId);
  if (!c || !isUuid(orderId)) return { error: EXPIRED };
  const dueOn = readDay(formData.get("dueOn"));
  if (dueOn === undefined) return { error: "Data de entrega inválida." };
  const notes = String(formData.get("notes") ?? "").trim().slice(0, 600) || null;
  const { data, error } = await c.supabase
    .from("production_orders")
    .update({ due_on: dueOn, notes })
    .eq("id", orderId)
    .eq("org_id", orgId)
    .select("product_id");
  if (error || !data?.length) {
    return { error: error ? dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível salvar a OP." }) : NO_PERMISSION };
  }
  revalidate(orgId, data[0]!.product_id, orderId);
  return { ok: "OP salva." };
}

/** Apagar a OP (as remessas ficam, sem a OP). */
export async function deleteOrder(formData: FormData) {
  const orgId = String(formData.get("orgId") ?? "");
  const orderId = String(formData.get("orderId") ?? "");
  const c = await ctx(orgId);
  if (!c || !isUuid(orderId)) return;
  const { data } = await c.supabase.from("production_orders").delete().eq("id", orderId).eq("org_id", orgId).select("product_id");
  revalidate(orgId, data?.[0]?.product_id);
  redirect(`/painel/${orgId}/producao`);
}
