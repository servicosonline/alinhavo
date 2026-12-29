"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { readResolveForm } from "@/lib/billing/invoices";
import { todayInBrazil } from "@/lib/collection";
import { dbErrorMessage } from "@/lib/db-error";
import { createClient } from "@/lib/supabase/server";

const TEXTS = { noPermission: "Só o superadmin dono cuida das notas.", fallback: "Não foi possível salvar agora. Tente de novo." };

/** Anota o número da nota (ou o motivo de não ter): a cobrança sai da lista. Quem confere o dono é o banco. */
export async function resolveInvoice(invoiceId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getCurrentUser())) return { error: "Entre de novo para continuar." };
  const read = readResolveForm(formData, todayInBrazil());
  if (!read.ok) return { error: read.error };
  const supabase = await createClient();
  const { error } = await supabase.rpc("platform_resolve_invoice", {
    p_id: invoiceId,
    p_series: read.value.series,
    p_number: read.value.number,
    p_issued_on: read.value.issuedOn,
    p_skip_reason: read.value.skipReason,
  });
  if (error) return { error: dbErrorMessage(error, TEXTS) };
  revalidatePath("/painel/admin/notas");
  return { ok: "Anotado." };
}

export async function reopenInvoice(invoiceId: string): Promise<FormState> {
  if (!(await getCurrentUser())) return { error: "Entre de novo para continuar." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("platform_reopen_invoice", { p_id: invoiceId });
  if (error) return { error: dbErrorMessage(error, TEXTS) };
  revalidatePath("/painel/admin/notas");
  return { ok: "A cobrança voltou para a lista." };
}
