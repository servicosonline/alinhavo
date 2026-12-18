"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { dbErrorMessage } from "@/lib/db-error";
import { FITTING_CRITERIA, FITTING_MAX_PHOTOS, FITTING_MAX_ROUNDS, isFittingPhotoPath } from "@/lib/fittings";
import { isUuid } from "@/lib/ids";
import { isVirtualFittingPhotoPath, isVirtualFittingVideoPath } from "@/lib/prova/virtual-fitting";
import type { FittingResult } from "@/lib/supabase/database.types";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { generateTechPack } from "./actions";

// Permissão de verdade: RLS e as funções seal_product/unseal_product (owner, admin, modelista e estilista).

const TEXTS = {
  noPermission: "Só donos, admins, modelistas e estilistas registram provas e lacram a piloto.",
  noPermissionDelete: "Só donos, admins, modelistas e estilistas apagam provas virtuais.",
  fallback: "Não foi possível concluir. Tente de novo.",
};
const RESULTS: FittingResult[] = ["aprovada", "ajustar", "descartar"];

async function ctx(orgId: unknown, productId: unknown) {
  if (!getSupabaseConfig() || !isUuid(orgId) || !isUuid(productId)) return null;
  if (!(await getCurrentUser())) return null;
  return { supabase: await createClient(), orgId, productId, path: `/painel/${orgId}/produtos/${productId}` };
}

const field = (formData: FormData, name: string, max: number) => {
  const s = String(formData.get(name) ?? "").trim();
  return s.length > max ? null : s;
};

/** Registra a próxima rodada de prova (1 a 3) do produto, com as fotos já enviadas ao bucket `provas`. */
export async function registerFitting(orgId: string, productId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId, productId);
  if (!c) return { error: "Sua sessão expirou ou o pedido é inválido." };

  const result = formData.get("result");
  if (!RESULTS.includes(result as FittingResult)) return { error: "Escolha o resultado da prova: aprovada, ajustar ou descartar." };
  const size = field(formData, "size", 20);
  const note = field(formData, "note", 1000);
  if (size === null) return { error: "Tamanho provado com até 20 caracteres." };
  if (note === null) return { error: "A observação geral tem até 1000 caracteres." };
  const notes: Record<string, string | null> = {};
  for (const { key, column } of FITTING_CRITERIA) {
    const v = field(formData, key, 300);
    if (v === null) return { error: "Cada nota de critério tem até 300 caracteres." };
    notes[column] = v || null;
  }

  const photos = formData.getAll("photos").map(String);
  if (photos.length > FITTING_MAX_PHOTOS || !photos.every((p) => isFittingPhotoPath(p, orgId, productId))) {
    return { error: `Até ${FITTING_MAX_PHOTOS} fotos, enviadas pela tela de provas.` };
  }

  const { data: last } = await c.supabase
    .from("product_fittings")
    .select("number")
    .eq("product_id", productId)
    .eq("org_id", orgId)
    .order("number", { ascending: false })
    .limit(1)
    .maybeSingle();
  const number = (last?.number ?? 0) + 1;
  if (number > FITTING_MAX_ROUNDS) return { error: "A terceira prova é o limite: descarte ou lacre a piloto." };
  if (photos.some((p) => !isFittingPhotoPath(p, orgId, productId, number))) return { error: "As fotos devem estar na pasta desta rodada." };

  const { error } = await c.supabase.from("product_fittings").insert({
    org_id: orgId,
    product_id: productId,
    number,
    result: result as FittingResult,
    size: size || null,
    note: note || null,
    photos,
    ...notes,
  });
  if (error) return { error: dbErrorMessage(error, TEXTS) };
  revalidatePath(c.path);
  return { ok: `Prova ${number} registrada.` };
}

/**
 * Apaga uma prova virtual (Fase 10.5): as capturas (bucket `provas-virtuais`) e o vídeo 360°
 * (`provas-virtuais-video`) saem **antes** da linha,
 * como o vídeo da aprovação, para não sobrar arquivo sem rodada. Sem permissão, a RLS não apaga nada
 * (nem o arquivo nem a linha) e a tela recebe o aviso. Não mexe nas provas físicas nem no lacre.
 */
export async function deleteVirtualFitting(orgId: string, productId: string, fittingId: string): Promise<FormState> {
  const c = await ctx(orgId, productId);
  if (!c || !isUuid(fittingId)) return { error: "Sua sessão expirou ou o pedido é inválido." };

  const { data: fitting, error: readError } = await c.supabase
    .from("product_virtual_fittings")
    .select("id, number, photos, video_path")
    .eq("id", fittingId)
    .eq("org_id", orgId)
    .eq("product_id", productId)
    .maybeSingle();
  if (readError) return { error: dbErrorMessage(readError, TEXTS) };
  if (!fitting) return { error: "Esta prova virtual já foi apagada." };

  const photos = fitting.photos.filter((p) => isVirtualFittingPhotoPath(p, orgId, productId));
  if (photos.length > 0) {
    const { error } = await c.supabase.storage.from("provas-virtuais").remove(photos);
    if (error) return { error: "Não foi possível apagar as capturas. Tente de novo." };
  }
  // O vídeo 360° (Fase 10.5) também sai antes da linha.
  if (fitting.video_path && isVirtualFittingVideoPath(fitting.video_path, orgId, productId, fitting.id)) {
    const { error } = await c.supabase.storage.from("provas-virtuais-video").remove([fitting.video_path]);
    if (error) return { error: "Não foi possível apagar o vídeo. Tente de novo." };
  }

  const { data: deleted, error } = await c.supabase
    .from("product_virtual_fittings")
    .delete()
    .eq("id", fittingId)
    .eq("org_id", orgId)
    .select("id");
  if (error) return { error: dbErrorMessage(error, TEXTS) };
  if (!deleted || deleted.length === 0) return { error: TEXTS.noPermissionDelete };
  revalidatePath(c.path);
  return { ok: `Prova virtual ${fitting.number} apagada.` };
}

/** Lacra a piloto: gera a ficha definitiva (se houver molde válido) e chama seal_product. */
export async function sealProduct(orgId: string, productId: string): Promise<FormState> {
  const c = await ctx(orgId, productId);
  if (!c) return { error: "Sua sessão expirou ou o pedido é inválido." };
  await generateTechPack(orgId, productId);
  const { data: pack } = await c.supabase
    .from("tech_packs")
    .select("id")
    .eq("product_id", productId)
    .eq("org_id", orgId)
    .order("number", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data, error } = await c.supabase.rpc("seal_product", { p_product_id: productId, p_tech_pack_id: pack?.id ?? null });
  if (error) return { error: dbErrorMessage(error, TEXTS) };
  revalidatePath(c.path);
  return { ok: `Piloto lacrada (revisão ${data}).` };
}

/** Destrava a piloto; o motivo é obrigatório e fica no histórico. */
export async function unsealProduct(orgId: string, productId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId, productId);
  if (!c) return { error: "Sua sessão expirou ou o pedido é inválido." };
  const reason = field(formData, "reason", 500);
  if (!reason || reason.length < 3) return { error: "Informe o motivo do destrave (de 3 a 500 caracteres)." };
  const { data, error } = await c.supabase.rpc("unseal_product", { p_product_id: productId, p_reason: reason });
  if (error) return { error: dbErrorMessage(error, TEXTS) };
  revalidatePath(c.path);
  return { ok: `Piloto destravada (revisão ${data}).` };
}
