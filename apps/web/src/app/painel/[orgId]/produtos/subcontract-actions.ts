"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { todayInBrazil } from "@/lib/collection";
import { dbErrorMessage } from "@/lib/db-error";
import { isUuid } from "@/lib/ids";
import { readReturnForm } from "@/lib/lot-return";
import { parseMoneyToCents } from "@/lib/money";
import { getSupabaseConfig } from "@/lib/supabase/config";
import type { Json, SubcontractLotStatus } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { noAccessText } from "@/lib/member-access";
import { canManageLots, canSeeValues, getMember, getOrgPlan } from "@/lib/org-access";

const NO_PERMISSION = noAccessText("producao");
const VALID_STATUSES: SubcontractLotStatus[] = ["enviado", "parcial", "concluido", "cancelado"];

async function ctx(orgId: unknown, productId: unknown) {
  if (!getSupabaseConfig() || !isUuid(orgId) || !isUuid(productId)) return null;
  const user = await getCurrentUser();
  if (!user) return null;
  return { supabase: await createClient(), userId: user.id, orgId, productId, path: `/painel/${orgId}/produtos/${productId}` };
}

export async function createSubcontractLot(
  orgId: string,
  productId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const c = await ctx(orgId, productId);
  if (!c) return { error: "Sua sessão expirou ou o pedido é inválido." };
  // Facção cadastrada (o banco copia o nome e a % da 2ª) ou uma nova pelo nome (o banco cadastra).
  const contractorIdRaw = String(formData.get("contractorId") ?? "").trim();
  const contractorId = isUuid(contractorIdRaw) ? contractorIdRaw : null;
  const contractorName = contractorId ? "—" : String(formData.get("contractorName") ?? "").trim();
  if (!contractorId && (contractorName.length < 1 || contractorName.length > 120)) {
    return { error: "Escolha a facção ou informe o nome da facção nova (até 120 caracteres)." };
  }
  const contractorContact = String(formData.get("contractorContact") ?? "").trim().slice(0, 120) || null;
  const colorwayName = String(formData.get("colorwayName") ?? "").trim().slice(0, 80) || null;
  // A OP de onde a remessa sai (Fase 11.8): o banco confere o produto e passa a OP para facção.
  const orderIdRaw = String(formData.get("orderId") ?? "").trim();
  const orderId = isUuid(orderIdRaw) ? orderIdRaw : null;
  const dueOnRaw = String(formData.get("dueOn") ?? "").trim();
  const dueOn = /^\d{4}-\d{2}-\d{2}$/.test(dueOnRaw) ? dueOnRaw : null;
  const rateCents = parseMoneyToCents(formData.get("rate"));
  if (rateCents === undefined) return { error: "Valor por peça inválido. Use, por exemplo, 8,50." };
  const seamNotes = String(formData.get("seamNotes") ?? "").trim().slice(0, 600) || null;

  const sentQuantities: Record<string, number> = {};
  let totalSent = 0;
  for (const [key, val] of formData.entries()) {
    if (!key.startsWith("qty_")) continue;
    const size = key.slice(4).trim();
    if (!size) continue;
    const n = Math.trunc(Number(String(val).trim()) || 0);
    if (n < 0 || n > 100000) return { error: `Quantidade inválida para o tamanho ${size}.` };
    sentQuantities[size] = n;
    totalSent += n;
  }
  if (totalSent <= 0) return { error: "Informe ao menos 1 peça enviada na grade da remessa." };

  const { data: lastRow } = await c.supabase
    .from("product_subcontract_lots")
    .select("number")
    .eq("product_id", productId)
    .eq("org_id", orgId)
    .order("number", { ascending: false })
    .limit(1)
    .maybeSingle();
  const nextNumber = (lastRow?.number ?? 0) + 1;

  // Sem "Ver valores" (ou sem o campo no formulário) a remessa nasce a combinar, nunca com R$ 0,00 (Fase 18.5).
  const member = await getMember(c.supabase, orgId, c.userId);
  if (!member) return { error: "Não foi possível conferir o seu acesso. Tente de novo." };
  const priced = canSeeValues(member) && formData.has("rate");

  const { data: inserted, error } = await c.supabase.from("product_subcontract_lots").insert({
    org_id: orgId,
    product_id: productId,
    number: nextNumber,
    contractor_id: contractorId,
    contractor_name: contractorName,
    contractor_contact: contractorContact,
    colorway_name: colorwayName,
    due_on: dueOn,
    rate_cents: priced ? (rateCents ?? 0) : null,
    sent_quantities: sentQuantities as unknown as Json,
    seam_notes: seamNotes,
    order_id: orderId,
  }).select("contractor_name").maybeSingle();
  if (error) {
    return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível registrar o romaneio de facção." }) };
  }
  revalidatePath(c.path);
  revalidatePath(`/painel/${orgId}/faccoes`);
  if (orderId) {
    revalidatePath(`/painel/${orgId}/producao`);
    revalidatePath(`/painel/${orgId}/producao/${orderId}`);
  }
  return { ok: `Romaneio de facção nº ${nextNumber} registrado (${totalSent} peças para ${inserted?.contractor_name ?? contractorName}).` };
}

/** Informar o valor por peça de uma remessa que ficou "a combinar" (Fase 18.5). */
export async function setSubcontractRate(orgId: string, productId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId, productId);
  if (!c) return { error: "Sua sessão expirou ou o pedido é inválido." };
  const lotId = String(formData.get("lotId") ?? "").trim();
  if (!isUuid(lotId)) return { error: "Romaneio inválido." };
  const rateCents = parseMoneyToCents(formData.get("rate"));
  if (!rateCents || rateCents <= 0) return { error: "Informe o valor por peça, por exemplo 8,50." };
  const [member, plan] = await Promise.all([getMember(c.supabase, orgId, c.userId), getOrgPlan(c.supabase, orgId)]);
  if (!canManageLots(member, plan)) return { error: NO_PERMISSION };
  if (!canSeeValues(member)) return { error: noAccessText("valores") };
  const { data, error } = await c.supabase
    .from("product_subcontract_lots")
    .update({ rate_cents: rateCents })
    .eq("id", lotId)
    .eq("org_id", orgId)
    .eq("product_id", productId)
    .select("id");
  if (error) return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível salvar o valor." }) };
  // A RLS não dá erro quando recusa a mudança: sem linha de volta, nada foi gravado.
  if (!data || data.length === 0) return { error: NO_PERMISSION };
  revalidatePath(c.path);
  revalidatePath(`/painel/${orgId}/faccoes`, "layout");
  revalidatePath(`/painel/${orgId}/producao`, "layout");
  return { ok: "Valor salvo." };
}

export async function updateSubcontractReturn(
  orgId: string,
  productId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const c = await ctx(orgId, productId);
  if (!c) return { error: "Sua sessão expirou ou o pedido é inválido." };
  const lotId = String(formData.get("lotId") ?? "").trim();
  if (!isUuid(lotId)) return { error: "Romaneio inválido." };
  const statusRaw = String(formData.get("status") ?? "concluido").trim() as SubcontractLotStatus;
  if (!VALID_STATUSES.includes(statusRaw)) return { error: "Situação do romaneio inválida." };

  // Por tamanho (Fase 13.8), o banco soma os totais; no romaneio de antes vão só os totais.
  const ret = readReturnForm(formData);
  if ("error" in ret) return { error: ret.error };
  const returnedOnRaw = String(formData.get("returnedOn") ?? "").trim();
  const returnedOn = /^\d{4}-\d{2}-\d{2}$/.test(returnedOnRaw)
    ? returnedOnRaw
    : statusRaw === "concluido" || statusRaw === "parcial"
      ? todayInBrazil()
      : null;
  const returnNotes = String(formData.get("returnNotes") ?? "").trim().slice(0, 600) || null;

  const { error } = await c.supabase
    .from("product_subcontract_lots")
    .update({
      status: statusRaw,
      returned_on: returnedOn,
      ...(ret.bySize
        ? { returned_by_size: ret.bySize }
        : { returned_first_qty: ret.totals.first, returned_second_qty: ret.totals.second, lost_qty: ret.totals.lost }),
      return_notes: returnNotes,
    })
    .eq("id", lotId)
    .eq("org_id", orgId)
    .eq("product_id", productId);
  if (error) {
    return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível salvar a conferência de retorno." }) };
  }
  revalidatePath(c.path);
  revalidatePath(`/painel/${orgId}/faccoes`);
  revalidatePath(`/painel/${orgId}/producao`, "layout");
  return { ok: "Conferência de retorno da facção atualizada." };
}

export async function deleteSubcontractLot(formData: FormData) {
  const c = await ctx(formData.get("orgId"), formData.get("productId"));
  const lotId = formData.get("lotId");
  if (!c || !isUuid(lotId)) return;
  await c.supabase.from("product_subcontract_lots").delete().eq("id", lotId).eq("org_id", c.orgId);
  revalidatePath(c.path);
}
