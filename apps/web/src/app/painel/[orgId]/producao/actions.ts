"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { readDay, todayInBrazil } from "@/lib/collection";
import { CONTRACTOR_LOT_COLUMNS, lotFromRow, missingPieces } from "@/lib/contractors";
import { dbErrorMessage } from "@/lib/db-error";
import { parseRollMeters } from "@/lib/fabric-rolls";
import { isUuid } from "@/lib/ids";
import { OVERRIDE_REASON_MIN } from "@/lib/override-reason";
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
  // Sem a piloto lacrada, o banco exige o motivo e o registra junto com a OP (Fase 13.4). O mesmo pedido passa o
  // produto para Produção, se ainda não estava, e o motivo vale para os dois (Fase 14.7).
  const { data, error } = await c.supabase.rpc("create_production_order", {
    p_org_id: orgId,
    p_product_id: productId,
    p_quantities: grade.quantities,
    p_colorway_id: isUuid(colorwayRaw) ? colorwayRaw : null,
    p_marker_id: isUuid(markerRaw) ? markerRaw : null,
    p_due_on: dueOn,
    p_notes: notes,
    p_reason: String(formData.get("reason") ?? "").trim() || null,
  });
  if (error || !data) {
    return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível criar a OP." }) };
  }
  revalidate(orgId, productId);
  // O banco passou o produto para Produção junto com a OP (Fase 14.7): coleção, quadro e Dossiê mudam.
  revalidatePath(`/painel/${orgId}/colecoes`, "layout");
  if (formData.get("open") === "1") redirect(`/painel/${orgId}/producao/${data.id}`);
  const moved = formData.get("toProduction") === "1" ? " O produto passou para Produção." : "";
  return { ok: `OP nº ${data.number} criada: ${grade.total} peças, em Corte.${moved}` };
}

/**
 * Troca a etapa (o quadro arrasta, a OP tem os botões). Para Pronto com peça faltando nas remessas, não muda nada
 * e devolve a lista em `missing`; a pessoa confirma e a tela chama de novo com `confirmed` (Fase 13.8).
 */
export async function moveOrderStage(orgId: string, orderId: string, stage: string, confirmed = false): Promise<{ error?: string; missing?: string[] }> {
  const c = await ctx(orgId);
  if (!c || !isUuid(orderId) || !isProductionStage(stage)) return { error: EXPIRED };
  if (stage === "pronto" && confirmed !== true) {
    const lots = await c.supabase
      .from("product_subcontract_lots")
      .select(`${CONTRACTOR_LOT_COLUMNS}, number, contractor_name`)
      .eq("org_id", orgId)
      .eq("order_id", orderId)
      .order("number");
    if (lots.error) return { error: "Não foi possível conferir as remessas da OP. Tente de novo." };
    const missing = missingPieces(
      lots.data.map((l) => ({ ...lotFromRow(l), number: l.number, contractorName: l.contractor_name })),
      todayInBrazil(),
    );
    if (missing.length > 0) return { missing };
  }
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

/**
 * Lavanderia da OP (Fase 13.9): nome, saída e retorno previsto. Não muda a etapa (isso é do `moveOrderStage`);
 * a saída vazia o banco preenche quando a OP entra na etapa.
 */
export async function updateOrderLaundry(orgId: string, orderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId);
  if (!c || !isUuid(orderId)) return { error: EXPIRED };
  const name = String(formData.get("laundryName") ?? "").trim();
  if (name.length > 120) return { error: "O nome da lavanderia pode ter até 120 caracteres." };
  const sentOn = readDay(formData.get("laundrySentOn"));
  const dueOn = readDay(formData.get("laundryDueOn"));
  if (sentOn === undefined) return { error: "Data de saída inválida." };
  if (dueOn === undefined) return { error: "Retorno previsto inválido." };
  const { data, error } = await c.supabase
    .from("production_orders")
    .update({ laundry_name: name || null, laundry_sent_on: sentOn, laundry_due_on: dueOn })
    .eq("id", orderId)
    .eq("org_id", orgId)
    .select("product_id");
  if (error || !data?.length) {
    return { error: error ? dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível salvar a lavanderia." }) : NO_PERMISSION };
  }
  revalidate(orgId, data[0]!.product_id, orderId);
  return { ok: "Lavanderia salva." };
}

/** Troca o risco da OP. O banco confere os rolos já reservados (Fase 13.5). */
export async function updateOrderMarker(orgId: string, orderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId);
  const raw = String(formData.get("markerId") ?? "");
  if (!c || !isUuid(orderId) || (raw !== "" && !isUuid(raw))) return { error: EXPIRED };
  const { data, error } = await c.supabase
    .from("production_orders")
    .update({ marker_id: raw || null })
    .eq("id", orderId)
    .eq("org_id", orgId)
    .select("product_id");
  if (error || !data?.length) {
    return { error: error ? dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível trocar o risco." }) : NO_PERMISSION };
  }
  revalidate(orgId, data[0]!.product_id, orderId);
  return { ok: raw ? "Risco da OP trocado." : "OP sem risco." };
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

// ---------------------------------------------------------------------------
// Rolos da OP (Fase 11.11): reservar, soltar e confirmar os metros usados
// ---------------------------------------------------------------------------

/** Rolos mudaram: a OP e as páginas dos tecidos. */
function revalidateRolls(orgId: string, orderId: string) {
  revalidate(orgId, null, orderId);
  revalidatePath(`/painel/${orgId}/tecidos`, "layout");
}

const NO_STOCK = "Só donos, admins, modelistas e estilistas mexem nos rolos da OP, no plano Confecção.";

/** Reserva um rolo livre na OP. */
export async function reserveRoll(orgId: string, orderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId);
  const rollId = String(formData.get("rollId") ?? "");
  if (!c || !isUuid(orderId)) return { error: EXPIRED };
  if (!isUuid(rollId)) return { error: "Escolha o rolo." };
  const { error } = await c.supabase.from("fabric_roll_reservations").insert({ org_id: orgId, roll_id: rollId, order_id: orderId });
  if (error) return { error: dbErrorMessage(error, { noPermission: NO_STOCK, fallback: "Não foi possível reservar o rolo." }) };
  revalidateRolls(orgId, orderId);
  return { ok: "Rolo reservado na OP." };
}

/** Solta a reserva aberta (o rolo volta a ficar livre, sem mexer nos metros). */
export async function releaseRoll(formData: FormData) {
  const orgId = String(formData.get("orgId") ?? "");
  const orderId = String(formData.get("orderId") ?? "");
  const reservationId = String(formData.get("reservationId") ?? "");
  const c = await ctx(orgId);
  if (!c || !isUuid(orderId) || !isUuid(reservationId)) return;
  await c.supabase.from("fabric_roll_reservations").delete().eq("id", reservationId).eq("org_id", orgId).is("confirmed_at", null);
  revalidateRolls(orgId, orderId);
}

/**
 * A baixa: os metros usados de cada rolo reservado, informados pela pessoa (`used-<reserva>`), cada um
 * pela `confirm_roll_usage`. Com `nextStage` (o botão de sair do corte), a OP só muda de etapa depois de
 * todos confirmados. Rolo mais estreito que o risco pede o motivo (`reason-<reserva>`, Fase 13.5); quem
 * exige de verdade é o banco.
 */
export async function confirmRollUsage(orgId: string, orderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId);
  if (!c || !isUuid(orderId)) return { error: EXPIRED };
  const entries = [...formData.entries()]
    .filter(([k]) => k.startsWith("used-"))
    .map(([k, v]) => ({ id: k.slice(5), raw: String(v).trim() }))
    .filter((e) => isUuid(e.id));
  if (entries.length === 0) return { error: "Nenhum rolo reservado para confirmar." };
  const parsed = entries.map((e) => ({ id: e.id, meters: parseRollMeters(e.raw) }));
  if (parsed.some((e) => e.meters == null)) {
    return { error: "Informe os metros usados de cada rolo (mais que zero, até 2 casas). Rolo que não foi usado: solte a reserva." };
  }
  const reasonOf = (id: string) => String(formData.get(`reason-${id}`) ?? "").trim();
  // Antes de confirmar qualquer rolo, para a baixa não parar no meio por falta do motivo.
  if (entries.some((e) => formData.has(`reason-${e.id}`) && reasonOf(e.id).length < OVERRIDE_REASON_MIN)) {
    return { error: "Informe o motivo de cada rolo mais estreito que o risco." };
  }
  let done = 0;
  for (const e of parsed) {
    const { error } = await c.supabase.rpc("confirm_roll_usage", { p_reservation_id: e.id, p_used_m: e.meters!, p_reason: reasonOf(e.id) || null });
    if (error) {
      revalidateRolls(orgId, orderId);
      const msg = dbErrorMessage(error, { noPermission: NO_STOCK, fallback: "Não foi possível confirmar os metros." });
      return { error: done > 0 ? `${done} rolo${done === 1 ? "" : "s"} confirmado${done === 1 ? "" : "s"}; no seguinte: ${msg}` : msg };
    }
    done += 1;
  }
  const next = String(formData.get("nextStage") ?? "");
  if (next && isProductionStage(next)) {
    const moved = await moveOrderStage(orgId, orderId, next);
    if (moved.error || moved.missing) {
      return { error: `Metros confirmados, mas a etapa não mudou: ${moved.error ?? moved.missing!.join(" ")}` };
    }
  }
  revalidateRolls(orgId, orderId);
  const total = Math.round(parsed.reduce((s, e) => s + e.meters!, 0) * 100) / 100;
  return { ok: `Baixa de ${String(total).replace(".", ",")} m no estoque.` };
}
