"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { todayInBrazil } from "@/lib/collection";
import { parsePercent } from "@/lib/contractors";
import { dbErrorMessage } from "@/lib/db-error";
import { parseDocument } from "@/lib/document";
import { isUuid } from "@/lib/ids";
import { parseMoneyToCents } from "@/lib/money";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

const EXPIRED = "Sua sessão expirou ou o pedido é inválido.";
const NO_PERMISSION = "Só donos, admins, modelistas e estilistas cadastram facções.";
const NO_PAY_PERMISSION = "Só o dono e os admins registram pagamentos às facções.";

async function ctx(orgId: unknown) {
  if (!getSupabaseConfig() || !isUuid(orgId)) return null;
  if (!(await getCurrentUser())) return null;
  return { supabase: await createClient(), orgId };
}

function revalidate(orgId: string, contractorId?: string) {
  revalidatePath(`/painel/${orgId}/faccoes`);
  if (contractorId) revalidatePath(`/painel/${orgId}/faccoes/${contractorId}`);
}

/** Lê o formulário da facção (criar e editar). */
function readContractor(formData: FormData):
  | { error: string }
  | { fields: { name: string; contact: string | null; document: string | null; second_quality_pct: number; notes: string | null } } {
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 1 || name.length > 120) return { error: "Informe o nome da facção (até 120 caracteres)." };
  const contact = String(formData.get("contact") ?? "").trim().slice(0, 120) || null;
  const doc = parseDocument(String(formData.get("document") ?? ""));
  if (!doc.ok) return { error: doc.error };
  const pct = parsePercent(formData.get("secondQualityPct"));
  if (pct === undefined) return { error: "A % da 2ª escolha vai de 0 a 100." };
  const notes = String(formData.get("notes") ?? "").trim().slice(0, 600) || null;
  return { fields: { name, contact, document: doc.value?.digits ?? null, second_quality_pct: pct, notes } };
}

const duplicateName = (code: string | undefined) => code === "23505";

export async function createContractor(orgId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId);
  if (!c) return { error: EXPIRED };
  const read = readContractor(formData);
  if ("error" in read) return { error: read.error };
  const { error } = await c.supabase.from("contractors").insert({ org_id: orgId, ...read.fields });
  if (error) {
    if (duplicateName(error.code)) return { error: `Já existe uma facção chamada "${read.fields.name}".` };
    return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível cadastrar a facção." }) };
  }
  revalidate(orgId);
  return { ok: `Facção "${read.fields.name}" cadastrada.` };
}

export async function updateContractor(orgId: string, contractorId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId);
  if (!c || !isUuid(contractorId)) return { error: EXPIRED };
  const read = readContractor(formData);
  if ("error" in read) return { error: read.error };
  const { data, error } = await c.supabase.from("contractors").update(read.fields).eq("id", contractorId).eq("org_id", orgId).select("id");
  if (error) {
    if (duplicateName(error.code)) return { error: `Já existe uma facção chamada "${read.fields.name}".` };
    return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível salvar a facção." }) };
  }
  if (!data || data.length === 0) return { error: NO_PERMISSION.replace("cadastram", "editam") };
  revalidate(orgId, contractorId);
  return { ok: "Facção salva. A % da 2ª escolha nova vale para as próximas remessas; as que já saíram ficam com a combinada." };
}

export async function setContractorActive(formData: FormData) {
  const c = await ctx(formData.get("orgId"));
  const contractorId = formData.get("contractorId");
  if (!c || !isUuid(contractorId)) return;
  const active = formData.get("active") === "true";
  await c.supabase.from("contractors").update({ active }).eq("id", contractorId).eq("org_id", c.orgId);
  revalidate(c.orgId, contractorId);
}

export async function registerPayment(orgId: string, contractorId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId);
  if (!c || !isUuid(contractorId)) return { error: EXPIRED };
  const amount = parseMoneyToCents(formData.get("amount"));
  if (amount === undefined || amount === null || amount <= 0) return { error: "Informe o valor pago, por exemplo 350,00." };
  const paidRaw = String(formData.get("paidOn") ?? "").trim();
  const paidOn = /^\d{4}-\d{2}-\d{2}$/.test(paidRaw) ? paidRaw : undefined;
  const lotRaw = String(formData.get("lotId") ?? "").trim();
  const lotId = isUuid(lotRaw) ? lotRaw : null;
  const note = String(formData.get("note") ?? "").trim().slice(0, 600) || null;
  const { error } = await c.supabase
    .from("contractor_payments")
    .insert({ org_id: orgId, contractor_id: contractorId, amount_cents: amount, lot_id: lotId, note, ...(paidOn ? { paid_on: paidOn } : {}) });
  if (error) return { error: dbErrorMessage(error, { noPermission: NO_PAY_PERMISSION, fallback: "Não foi possível registrar o pagamento." }) };
  revalidate(orgId, contractorId);
  return { ok: "Pagamento registrado. O saldo da facção já desconta." };
}

export async function deletePayment(formData: FormData) {
  const c = await ctx(formData.get("orgId"));
  const paymentId = formData.get("paymentId");
  const contractorId = formData.get("contractorId");
  if (!c || !isUuid(paymentId)) return;
  await c.supabase.from("contractor_payments").delete().eq("id", paymentId).eq("org_id", c.orgId);
  revalidate(c.orgId, isUuid(contractorId) ? contractorId : undefined);
}

/** Cria (ou troca) o link da facção; o anterior deixa de valer. */
export async function createContractorLink(orgId: string, contractorId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId);
  if (!c || !isUuid(contractorId)) return { error: EXPIRED };
  const rawDays = String(formData.get("days") ?? "").trim();
  const days = rawDays ? Number(rawDays) : null;
  if (days !== null && (!Number.isInteger(days) || days < 1 || days > 365)) return { error: "Validade inválida." };
  const { error } = await c.supabase.rpc("create_contractor_link", { p_contractor_id: contractorId, p_days: days });
  if (error) return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível criar o link." }) };
  revalidate(orgId, contractorId);
  return { ok: "Link pronto. Mande para a facção." };
}

/** Cancela o link da facção (ela deixa de ver as remessas). */
export async function revokeContractorLink(formData: FormData) {
  const orgId = String(formData.get("orgId") ?? "");
  const contractorId = String(formData.get("contractorId") ?? "");
  const linkId = String(formData.get("linkId") ?? "");
  const c = await ctx(orgId);
  if (!c || !isUuid(linkId)) return;
  await c.supabase.rpc("revoke_contractor_link", { p_id: linkId });
  revalidate(orgId, isUuid(contractorId) ? contractorId : undefined);
}

/**
 * Conferir o retorno que a facção declarou: a confecção grava o que contou (vem com o declarado).
 * Fecha a remessa quando tudo voltou (1ª + 2ª + extravio = enviado); senão fica parcial.
 */
export async function checkLotReturn(orgId: string, contractorId: string, lotId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId);
  if (!c || !isUuid(lotId) || !isUuid(contractorId)) return { error: EXPIRED };
  const read = (k: string) => {
    const v = String(formData.get(k) ?? "").trim();
    const n = v ? Number(v) : 0;
    return Number.isInteger(n) && n >= 0 && n <= 1_000_000 ? n : null;
  };
  const first = read("first");
  const second = read("second");
  const lost = read("lost");
  if (first === null || second === null || lost === null) return { error: "Use números inteiros em 1ª, 2ª e extravio." };
  const { data: lot } = await c.supabase
    .from("product_subcontract_lots")
    .select("product_id, sent_quantities, returned_on")
    .eq("id", lotId)
    .eq("org_id", orgId)
    .eq("contractor_id", contractorId)
    .maybeSingle();
  if (!lot) return { error: EXPIRED };
  const sent = Object.values((lot.sent_quantities ?? {}) as Record<string, unknown>).reduce<number>((s, v) => s + Math.max(0, Math.trunc(Number(v) || 0)), 0);
  if (first + second + lost > sent) return { error: `O retorno (${first + second + lost}) passa das ${sent} peças enviadas.` };
  const done = first + second + lost === sent;
  const { error } = await c.supabase
    .from("product_subcontract_lots")
    .update({
      returned_first_qty: first,
      returned_second_qty: second,
      lost_qty: lost,
      status: done ? "concluido" : "parcial",
      returned_on: lot.returned_on ?? todayInBrazil(),
    })
    .eq("id", lotId)
    .eq("org_id", orgId);
  if (error) return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível conferir o retorno." }) };
  revalidate(orgId, contractorId);
  revalidatePath(`/painel/${orgId}/produtos/${lot.product_id}`);
  revalidatePath(`/painel/${orgId}/producao`, "layout");
  return { ok: done ? "Conferido. A remessa foi encerrada e o saldo já mudou." : "Conferido. A remessa segue parcial." };
}
