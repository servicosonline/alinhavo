"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { dbErrorMessage } from "@/lib/db-error";
import { isUuid } from "@/lib/ids";
import { getOrigin } from "@/lib/origin";
import { APPROVAL_DAYS, approvalErrorMessage, approvalLink, readWash, type ApprovalSettings } from "@/lib/prova/approval";
import { readClothState } from "@/lib/prova/cloth-state";
import { base64Bytes, dataUrlBase64, MAX_CAPTURE_BYTES, MAX_CAPTURES, type Capture } from "@/lib/prova/captures";
import { APPROVAL_VIDEO_BUCKET } from "@/lib/prova/approval-video";
import { isFabricPhoto, photoCm, type FabricPhoto } from "@/lib/prova/fabric-options";
import {
  cleanSavedBodyName,
  readSavedBodies,
  readSavedConditions,
  readSavedEstimated,
  readSavedMeasurements,
  type SavedBodiesResult,
  type SavedBody,
  type SavedBodyPayload,
} from "@/lib/prova/saved-bodies";
import {
  isVirtualFittingVideoPath,
  readVirtualSetup,
  VIRTUAL_FITTING_BUCKET,
  VIRTUAL_FITTING_MAX_PHOTOS,
  VIRTUAL_FITTING_VIDEO_BUCKET,
  virtualFittingPhotoPath,
  type VirtualFittingSetup,
} from "@/lib/prova/virtual-fitting";
import { requestAdjustmentWith, type AdjustmentRequestInput, type AdjustmentRequestResult } from "@/lib/prova/adjustment-request-send";
import { FITTING_CRITERIA, type FittingCriterionKey } from "@/lib/fittings";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { noAccessText } from "@/lib/member-access";

export type ApprovalResult = { ok: true; approvalId: string; link: string; expiresAt: string } | { ok: false; error: string };

const ANGLES = new Set(["atual", "frente", "costas", "lado"]);
const SHORT = (v: unknown) => typeof v === "string" && v.length > 0 && v.length <= 40;

/**
 * Cria a aprovação com as capturas da Prova e devolve o link público. Confere
 * o login de novo; a permissão (quem edita moldes) e a versão ficam no banco.
 */
export async function requestApproval(
  orgId: string,
  patternId: string,
  version: number,
  settings: ApprovalSettings,
  captures: Capture[],
  days: number,
): Promise<ApprovalResult> {
  if (!getSupabaseConfig()) return { ok: false, error: "O Supabase ainda não foi configurado neste ambiente." };
  if (
    !isUuid(orgId) ||
    !isUuid(patternId) ||
    !Number.isInteger(version) ||
    version < 1 ||
    !(APPROVAL_DAYS as readonly number[]).includes(days) ||
    !settings ||
    typeof settings !== "object" ||
    ![settings.size, settings.fabric, settings.pose].every(SHORT) ||
    !Array.isArray(captures) ||
    captures.length < 1 ||
    captures.length > MAX_CAPTURES
  ) {
    return { ok: false, error: "Pedido inválido." };
  }
  const images: { angle: string; data: string }[] = [];
  for (const c of captures) {
    const b64 = c && typeof c.dataUrl === "string" ? dataUrlBase64(c.dataUrl) : null;
    if (!b64 || !ANGLES.has(c.angle) || base64Bytes(b64) > MAX_CAPTURE_BYTES) {
      return { ok: false, error: "Uma das imagens não pôde ser enviada. Capture de novo." };
    }
    images.push({ angle: c.angle, data: b64 });
  }

  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sua sessão expirou. Entre de novo." };

  const cloth = readClothState(settings.cloth);
  const wash = readWash(settings.wash);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_approval", {
    p_pattern_id: patternId,
    p_version: version,
    p_settings: { size: settings.size, fabric: settings.fabric, pose: settings.pose, ...(cloth ? { cloth } : {}), ...(wash ? { wash } : {}) },
    p_images: images,
    p_days: days,
  });
  const row = data?.[0];
  if (error || !row) return { ok: false, error: approvalErrorMessage(error ?? {}) };

  revalidatePath(`/painel/${orgId}/moldes/${patternId}`);
  return { ok: true, approvalId: row.id, link: approvalLink(await getOrigin(), row.token), expiresAt: row.expires_at };
}

/** Revoga um link (apaga a aprovação). A RLS só deixa quem edita moldes. */
/** A lista das aprovações aparece na página do molde e na do produto ligado: as duas mudam. */
function revalidateApprovals(orgId: string, patternId: string) {
  revalidatePath(`/painel/${orgId}/moldes/${patternId}`);
  revalidatePath(`/painel/${orgId}/produtos/[productId]`, "page");
}

/**
 * Encerra o link (Fase 14.3): a aprovação, as imagens, o vídeo e a resposta
 * ficam; o link passa a dizer que foi encerrado. Quem confere é o banco.
 */
export async function closeApproval(formData: FormData) {
  const orgId = formData.get("orgId");
  const patternId = formData.get("patternId");
  const approvalId = formData.get("approvalId");
  if (!getSupabaseConfig() || !isUuid(orgId) || !isUuid(patternId) || !isUuid(approvalId)) return;
  if (!(await getCurrentUser())) return;
  const supabase = await createClient();
  await supabase.rpc("close_approval", { p_approval_id: approvalId });
  revalidateApprovals(orgId, patternId);
}

/** Apaga a aprovação de vez (menu ⋯, com confirmação): imagens, vídeo e resposta somem. */
export async function revokeApproval(formData: FormData) {
  const orgId = formData.get("orgId");
  const patternId = formData.get("patternId");
  const approvalId = formData.get("approvalId");
  if (!getSupabaseConfig() || !isUuid(orgId) || !isUuid(patternId) || !isUuid(approvalId)) return;
  if (!(await getCurrentUser())) return;
  const supabase = await createClient();
  // O vídeo sai antes: a política do Storage confere a aprovação dona do arquivo.
  const { data: approval } = await supabase.from("approvals").select("video_path").eq("id", approvalId).eq("org_id", orgId).maybeSingle();
  if (approval?.video_path) await supabase.storage.from(APPROVAL_VIDEO_BUCKET).remove([approval.video_path]);
  await supabase.from("approvals").delete().eq("id", approvalId).eq("org_id", orgId);
  revalidateApprovals(orgId, patternId);
}

/**
 * Foto de um tecido cadastrado, para a Prova (a lista da página vem sem as
 * fotos, que são pesadas). Pela RLS: só membros da organização leem.
 */
export async function fabricPhoto(orgId: string, fabricId: string): Promise<FabricPhoto | null> {
  if (!getSupabaseConfig() || !isUuid(orgId) || !isUuid(fabricId)) return null;
  if (!(await getCurrentUser())) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("fabrics").select("texture, texture_cm").eq("id", fabricId).eq("org_id", orgId).maybeSingle();
  if (!data || !isFabricPhoto(data.texture)) return null;
  return { dataUrl: data.texture, cm: photoCm(data.texture_cm === null ? undefined : Number(data.texture_cm)) };
}

const BODY_TEXTS = { noPermission: noAccessText("moldes"), fallback: "Não conseguimos salvar o manequim agora. Tente de novo." };

async function savedBodiesOf(supabase: Awaited<ReturnType<typeof createClient>>, orgId: string): Promise<SavedBody[]> {
  const { data } = await supabase.from("body_presets").select("id, name, measurements, conditions, estimated, updated_at").eq("org_id", orgId);
  return readSavedBodies(data ?? []);
}

/**
 * Salva o corpo da Prova com um nome. Com um nome que já existe, atualiza esse
 * manequim. O servidor relê medidas e condições pelos limites do corpo; a
 * permissão (quem edita moldes) e o limite por organização ficam no banco.
 */
export async function saveBodyPreset(orgId: string, rawName: string, payload: SavedBodyPayload): Promise<SavedBodiesResult> {
  if (!getSupabaseConfig()) return { ok: false, error: "O Supabase ainda não foi configurado neste ambiente." };
  const name = cleanSavedBodyName(rawName);
  if (!name.ok) return { ok: false, error: name.error };
  const measurements = readSavedMeasurements(payload?.measurements);
  if (!isUuid(orgId) || Object.keys(measurements).length === 0) return { ok: false, error: "Pedido inválido." };
  const conditions = readSavedConditions(payload?.conditions);
  const estimated = readSavedEstimated(payload?.estimated);
  if (!(await getCurrentUser())) return { ok: false, error: "Sua sessão expirou. Entre de novo." };

  const supabase = await createClient();
  const { data: existing } = await supabase.from("body_presets").select("id").eq("org_id", orgId).eq("name", name.value).maybeSingle();
  const res = existing
    ? await supabase.from("body_presets").update({ measurements, conditions, estimated }).eq("id", existing.id).eq("org_id", orgId).select("id")
    : await supabase.from("body_presets").insert({ org_id: orgId, name: name.value, measurements, conditions, estimated }).select("id");
  const id = res.data?.[0]?.id;
  if (res.error || !id) {
    if (res.error) console.error("[prova] manequim não salvo:", res.error.code);
    // Atualização barrada pela RLS não dá erro: volta sem linha.
    return { ok: false, error: res.error ? (res.error.code === "23505" ? "Já existe um manequim com esse nome." : dbErrorMessage(res.error, BODY_TEXTS)) : BODY_TEXTS.noPermission };
  }
  return { ok: true, list: await savedBodiesOf(supabase, orgId), savedId: id };
}

/** Apaga um manequim salvo (pela RLS: só quem edita moldes). */
export async function deleteBodyPreset(orgId: string, id: string): Promise<SavedBodiesResult> {
  if (!getSupabaseConfig()) return { ok: false, error: "O Supabase ainda não foi configurado neste ambiente." };
  if (!isUuid(orgId) || !isUuid(id)) return { ok: false, error: "Pedido inválido." };
  if (!(await getCurrentUser())) return { ok: false, error: "Sua sessão expirou. Entre de novo." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("body_presets").delete().eq("id", id).eq("org_id", orgId).select("id");
  if (error || !data?.length) {
    if (error) console.error("[prova] manequim não apagado:", error.code);
    return { ok: false, error: error ? dbErrorMessage(error, BODY_TEXTS) : BODY_TEXTS.noPermission };
  }
  return { ok: true, list: await savedBodiesOf(supabase, orgId) };
}

export type VirtualFittingInput = {
  size: string;
  setup: VirtualFittingSetup;
  /** Notas por critério, pela chave de FITTING_CRITERIA (grain, hang, line, balance, ease, donning). */
  notes: Partial<Record<FittingCriterionKey, string>>;
  note: string;
  captures: Capture[];
};
export type VirtualFittingResult =
  | { ok: true; number: number; productHref: string; fittingId: string; productId: string }
  | { ok: false; error: string };

const VIRTUAL_TEXTS = {
  noPermission: noAccessText("colecao"),
  fallback: "Não foi possível registrar a prova virtual. Tente de novo.",
};

/**
 * Registra a rodada da Prova como prova virtual no diário do produto ligado ao
 * molde: as capturas vão para o bucket `provas-virtuais` (com a sessão de quem
 * registra; a RLS confere) e a linha para `product_virtual_fittings`. O produto
 * sai do molde, nunca da tela. Não conta no limite de 3 provas e não lacra.
 */
export async function registerVirtualFitting(
  orgId: string,
  patternId: string,
  version: number,
  input: VirtualFittingInput,
): Promise<VirtualFittingResult> {
  if (!getSupabaseConfig()) return { ok: false, error: "O Supabase ainda não foi configurado neste ambiente." };
  if (!isUuid(orgId) || !isUuid(patternId) || !Number.isInteger(version) || version < 1 || !input || typeof input !== "object") {
    return { ok: false, error: "Pedido inválido." };
  }
  const size = typeof input.size === "string" ? input.size.trim() : "";
  if (size.length > 20) return { ok: false, error: "Pedido inválido." };
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > 1000) return { ok: false, error: "A observação geral tem até 1000 caracteres." };
  const notes: Record<string, string | null> = {};
  for (const { key, column } of FITTING_CRITERIA) {
    const raw = input.notes?.[key];
    const v = typeof raw === "string" ? raw.trim() : "";
    if (v.length > 300) return { ok: false, error: "Cada nota de critério tem até 300 caracteres." };
    notes[column] = v || null;
  }
  const captures = Array.isArray(input.captures) ? input.captures : [];
  if (captures.length < 1 || captures.length > VIRTUAL_FITTING_MAX_PHOTOS) {
    return { ok: false, error: "Capture pelo menos uma imagem da Prova antes de registrar." };
  }
  const images: { png: boolean; bytes: Buffer }[] = [];
  for (const c of captures) {
    const b64 = c && typeof c.dataUrl === "string" ? dataUrlBase64(c.dataUrl) : null;
    if (!b64 || base64Bytes(b64) > MAX_CAPTURE_BYTES) return { ok: false, error: "Uma das imagens não pôde ser enviada. Capture de novo." };
    images.push({ png: c.dataUrl.startsWith("data:image/png"), bytes: Buffer.from(b64, "base64") });
  }

  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sua sessão expirou. Entre de novo." };
  const supabase = await createClient();
  const { data: product } = await supabase.from("products").select("id").eq("org_id", orgId).eq("pattern_id", patternId).maybeSingle();
  if (!product) return { ok: false, error: "Este molde não está ligado a nenhum produto." };

  const paths: string[] = [];
  for (const img of images) {
    const path = virtualFittingPhotoPath(orgId, product.id, crypto.randomUUID(), img.png);
    const up = await supabase.storage
      .from(VIRTUAL_FITTING_BUCKET)
      .upload(path, img.bytes, { contentType: img.png ? "image/png" : "image/jpeg", upsert: false });
    if (up.error) {
      if (paths.length) await supabase.storage.from(VIRTUAL_FITTING_BUCKET).remove(paths);
      return { ok: false, error: "Não foi possível guardar as imagens. Confira se você pode editar produtos." };
    }
    paths.push(path);
  }

  const { data, error } = await supabase
    .from("product_virtual_fittings")
    .insert({
      org_id: orgId,
      product_id: product.id,
      pattern_id: patternId,
      pattern_version: version,
      size: size || null,
      setup: readVirtualSetup(input.setup),
      note: note || null,
      photos: paths,
      ...notes,
    })
    .select("id, number")
    .single();
  if (error || !data) {
    await supabase.storage.from(VIRTUAL_FITTING_BUCKET).remove(paths);
    return { ok: false, error: error ? dbErrorMessage(error, VIRTUAL_TEXTS) : VIRTUAL_TEXTS.fallback };
  }
  const productHref = `/painel/${orgId}/produtos/${product.id}`;
  revalidatePath(productHref);
  return { ok: true, number: data.number, productHref: `${productHref}?aba=provas`, fittingId: data.id, productId: product.id };
}

/**
 * Liga o vídeo 360° (já enviado pelo navegador ao bucket `provas-virtuais-video`) à rodada
 * registrada (Fase 10.5). Confere o login de novo; permissão, caminho, arquivo e "uma vez só"
 * ficam em attach_virtual_fitting_video. Se não ligar, o arquivo enviado sai do bucket.
 * Devolve null quando ligou, ou a mensagem para a tela.
 */
export async function attachVirtualFittingVideo(orgId: string, productId: string, fittingId: string, path: string): Promise<string | null> {
  if (!getSupabaseConfig()) return "o Supabase não está configurado.";
  if (!isUuid(orgId) || !isUuid(productId) || !isUuid(fittingId) || typeof path !== "string" || !isVirtualFittingVideoPath(path, orgId, productId, fittingId)) {
    return "pedido inválido.";
  }
  if (!(await getCurrentUser())) return "sua sessão expirou.";
  const supabase = await createClient();
  const { error } = await supabase.rpc("attach_virtual_fitting_video", { p_fitting_id: fittingId, p_path: path });
  if (error) {
    await supabase.storage.from(VIRTUAL_FITTING_VIDEO_BUCKET).remove([path]);
    return "não foi possível ligar o vídeo à prova virtual.";
  }
  revalidatePath(`/painel/${orgId}/produtos/${productId}`);
  return null;
}

/**
 * Pede à modelista os ajustes vistos na Prova (Fase 21.5), sem gravar versão: `requestAdjustmentWith` refaz a
 * sequência a partir da versão pedida, e o banco confere o acesso Coleções, o produto e o lacre.
 */
export async function requestPatternAdjustment(
  orgId: string,
  patternId: string,
  version: number,
  input: AdjustmentRequestInput,
): Promise<AdjustmentRequestResult> {
  if (!getSupabaseConfig()) return { ok: false, error: "O Supabase ainda não foi configurado neste ambiente." };
  if (!(await getCurrentUser())) return { ok: false, error: "Sua sessão expirou. Entre de novo para pedir." };
  const result = await requestAdjustmentWith(await createClient(), orgId, patternId, version, input);
  if (result.ok) {
    revalidatePath(`/painel/${orgId}/moldes`);
    revalidatePath(`/painel/${orgId}/moldes/${patternId}`);
    revalidatePath(`/painel/${orgId}/produtos/[productId]`, "page");
  }
  return result;
}
