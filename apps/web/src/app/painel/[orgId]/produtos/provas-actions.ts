"use server";

import { readPilotMeasurements } from "@alinhavo/export/tech-pack";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { dbErrorMessage } from "@/lib/db-error";
import { checkFittingItemWith, sealOpenError, type CheckFittingState } from "@/lib/fitting-check";
import { registerFittingWith, type RegisterFittingState } from "@/lib/fitting-register";
import { readGarmentChart } from "@/lib/garment-chart-server";
import { isUuid } from "@/lib/ids";
import { isVirtualFittingPhotoPath, isVirtualFittingVideoPath } from "@/lib/prova/virtual-fitting";
import { OVERRIDE_REASON_MAX, OVERRIDE_REASON_MIN } from "@/lib/override-reason";
import { deviationText, sealCheck, sealDeviations } from "@/lib/seal-check";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { generateTechPack } from "./actions";
import { noAccessText } from "@/lib/member-access";

// Permissão de verdade: RLS e as funções seal_product/unseal_product (owner, admin, modelista e estilista).

const TEXTS = {
  noPermission: noAccessText("colecao"),
  noPermissionDelete: noAccessText("colecao"),
  fallback: "Não foi possível concluir. Tente de novo.",
};

async function ctx(orgId: unknown, productId: unknown) {
  if (!getSupabaseConfig() || !isUuid(orgId) || !isUuid(productId)) return null;
  if (!(await getCurrentUser())) return null;
  return { supabase: await createClient(), orgId, productId, path: `/painel/${orgId}/produtos/${productId}` };
}

const field = (formData: FormData, name: string, max: number) => {
  const s = String(formData.get(name) ?? "").trim();
  return s.length > max ? null : s;
};

/**
 * Registra a próxima rodada de prova (1 a 3), com as fotos já enviadas ao bucket `provas` e os ajustes para o
 * molde (Fase 21.3). A prova e os ajustes entram juntos pela `register_fitting`, que manda um aviso só.
 */
export async function registerFitting(orgId: string, productId: string, formData: FormData): Promise<RegisterFittingState> {
  const c = await ctx(orgId, productId);
  if (!c) return { error: "Sua sessão expirou ou o pedido é inválido." };
  const state = await registerFittingWith(c.supabase, orgId, productId, formData);
  // Também no erro: o mais comum é outra pessoa ter registrado a rodada, e a tela precisa saber.
  revalidatePath(c.path);
  if (state.ok) revalidatePath(`/painel/${orgId}/moldes`, "layout");
  return state;
}

/** Confere um ajuste feito, direto no diário, sem registrar prova (Fase 21.4). */
export async function checkFittingItem(orgId: string, productId: string, formData: FormData): Promise<CheckFittingState> {
  const c = await ctx(orgId, productId);
  if (!c) return { error: "Sua sessão expirou ou o pedido é inválido." };
  const state = await checkFittingItemWith(c.supabase, formData);
  // Também no erro: o mais comum é outra pessoa já ter respondido, e a tela precisa saber.
  revalidatePath(c.path);
  if (state.asked) revalidatePath(`/painel/${orgId}/moldes`, "layout");
  return state;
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

/**
 * Lacra a piloto e depois gera a ficha, que o `generateTechPack` liga ao lacre (Fase 13.3). Nessa ordem a
 * ficha já nasce com o lacre: com risco e grade, sai Definitiva. A comparação da piloto com o molde é refeita
 * aqui; medida fora da tolerância só lacra com o motivo, que o banco guarda em `process_overrides`.
 * Se a ficha falhar, o lacre vale: volta `ok` e `error` juntos, e a tela oferece gerar de novo.
 */
export async function sealProduct(orgId: string, productId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId, productId);
  if (!c) return { error: "Sua sessão expirou ou o pedido é inválido." };
  const reason = field(formData, "reason", OVERRIDE_REASON_MAX);
  if (reason === null) return { error: `O motivo tem até ${OVERRIDE_REASON_MAX} caracteres.` };

  const { data: product, error: productError } = await c.supabase
    .from("products")
    .select("pattern_id, fabric_id, pilot_measurements")
    .eq("id", productId)
    .eq("org_id", orgId)
    .maybeSingle();
  if (productError || !product) return { error: "Não foi possível ler o produto. Tente de novo." };
  const [patternRes, fabricRes] = await Promise.all([
    product.pattern_id
      ? c.supabase.from("patterns").select("id, current_version").eq("id", product.pattern_id).eq("org_id", orgId).maybeSingle()
      : { data: null, error: null },
    product.fabric_id
      ? c.supabase.from("fabrics").select("shrinkage_warp_pct, shrinkage_weft_pct").eq("id", product.fabric_id).eq("org_id", orgId).maybeSingle()
      : { data: null, error: null },
  ]);
  const pattern = patternRes.data && patternRes.data.current_version > 0 ? patternRes.data : null;
  const pilot = readPilotMeasurements(product.pilot_measurements);
  const read = pilot && pattern ? await readGarmentChart(c.supabase, orgId, pattern, fabricRes.data, product.pilot_measurements) : null;
  if (patternRes.error || fabricRes.error || read?.failed) return { error: "Não foi possível conferir as medidas da piloto. Tente de novo." };

  const check = sealCheck(read?.chart ?? null, pilot);
  if (check.out.length > 0 && reason.length < OVERRIDE_REASON_MIN) {
    // A tela pode estar aberta de antes: atualiza para mostrar as medidas e o campo do motivo.
    revalidatePath(c.path);
    return { error: `Fora da tolerância: ${check.out.map(deviationText).join("; ")}. Escreva o motivo para lacrar mesmo assim.` };
  }
  // O lacre encerra os ajustes em aberto: quem lacra precisa ter visto a lista de agora (Fase 21.4).
  const open = await c.supabase.from("fitting_request_items").select("id").eq("org_id", orgId).eq("product_id", productId).eq("status", "aberto");
  if (open.error) return { error: "Não foi possível conferir os ajustes em aberto. Tente de novo." };
  const openError = sealOpenError((open.data ?? []).map((i) => i.id), formData);
  if (openError) {
    revalidatePath(c.path);
    return { error: openError };
  }
  const { data, error } = await c.supabase.rpc("seal_product", {
    p_product_id: productId,
    p_deviations: sealDeviations(check, pilot),
    p_reason: check.out.length > 0 ? reason : null,
  });
  if (error) return { error: dbErrorMessage(error, TEXTS) };
  revalidatePath(c.path);
  if (open.data?.length) revalidatePath(`/painel/${orgId}/moldes`, "layout");

  const sealed = `Piloto lacrada (revisão ${data}).`;
  if (!pattern) return { ok: `${sealed} Sem molde com versão salva, não há ficha para gerar.` };
  let pack: FormState;
  try {
    pack = await generateTechPack(orgId, productId);
  } catch {
    pack = undefined;
  }
  return pack?.ok ? { ok: `${sealed} ${pack.ok}` } : { ok: sealed, error: pack?.error ?? "Tente gerar de novo." };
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
