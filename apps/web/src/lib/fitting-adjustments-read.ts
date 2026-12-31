import "server-only";
import type { OpenAdjustments } from "@/lib/fitting-adjustments";
import { groupFittingItems } from "@/lib/fitting-requests";
import { readAdjustments } from "@/lib/prova/adjustment-request";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const FAILED: OpenAdjustments = { items: [], failed: true };
const PHOTO_URL_SECONDS = 3600;

/** O molde e, separado em dois blocos, o outro; null = a leitura falhou. */
async function blockIds(supabase: Supabase, orgId: string, patternId: string): Promise<string[] | null> {
  const { data, error } = await supabase.from("patterns").select("id, block_of").eq("org_id", orgId).or(`id.eq.${patternId},block_of.eq.${patternId}`);
  return error ? null : [...new Set((data ?? []).flatMap((p) => (p.block_of ? [p.id, p.block_of] : [p.id])))];
}

/**
 * O produto que recebe o pedido feito por este molde: o dele ou, sem ele, o do outro bloco (como
 * `request_pattern_adjustment`). null = sem produto; "falhou" = não deu para ler, o que nunca vira "sem produto".
 */
export async function loadRequestProduct(supabase: Supabase, orgId: string, patternId: string): Promise<{ sealed: boolean } | null | "falhou"> {
  const ids = await blockIds(supabase, orgId, patternId);
  if (!ids) return "falhou";
  if (ids.length === 0) return null;
  const { data, error } = await supabase.from("products").select("pattern_id, sealed_at").eq("org_id", orgId).in("pattern_id", ids);
  if (error) return "falhou";
  const product = data.find((p) => p.pattern_id === patternId) ?? data[0];
  return product ? { sealed: product.sealed_at !== null } : null;
}

/**
 * Os ajustes da prova em aberto que este molde pode resolver: os do produto ligado a ele ou, com o molde em
 * dois blocos, ao outro bloco (arquivado também, como no banco). Tudo pela RLS.
 */
export async function loadOpenAdjustments(supabase: Supabase, orgId: string, patternId: string): Promise<OpenAdjustments> {
  const patternIds = await blockIds(supabase, orgId, patternId);
  if (!patternIds) return FAILED;
  if (patternIds.length === 0) return { items: [], failed: false };

  const products = await supabase.from("products").select("id").eq("org_id", orgId).in("pattern_id", patternIds);
  if (products.error) return FAILED;
  const productIds = (products.data ?? []).map((p) => p.id);
  if (productIds.length === 0) return { items: [], failed: false };

  const open = await supabase.from("fitting_request_items").select("*").eq("org_id", orgId).eq("status", "aberto").in("product_id", productIds);
  if (open.error) return FAILED;
  const rows = open.data ?? [];
  if (rows.length === 0) return { items: [], failed: false };

  const requests = await supabase
    .from("fitting_requests")
    .select("*")
    .eq("org_id", orgId)
    .in("id", [...new Set(rows.map((r) => r.request_id))]);
  if (requests.error) return FAILED;

  const fittingIds = (requests.data ?? []).flatMap((r) => (r.fitting_id ? [r.fitting_id] : []));
  const photos = [...new Set(rows.flatMap((r) => (r.photo ? [r.photo] : [])))];
  const [fittings, team, signed] = await Promise.all([
    fittingIds.length ? supabase.from("product_fittings").select("id, number").eq("org_id", orgId).in("id", fittingIds) : null,
    supabase.rpc("org_team", { p_org_id: orgId }),
    photos.length ? supabase.storage.from("provas").createSignedUrls(photos, PHOTO_URL_SECONDS) : null,
  ]);

  const rounds = new Map((fittings?.data ?? []).map((f) => [f.id, f.number]));
  const names = new Map(
    (team.data ?? []).map((m) => [m.user_id, [m.first_name, m.last_name].filter(Boolean).join(" ").trim() || m.email.split("@")[0]!]),
  );
  const urls = new Map((signed?.data ?? []).flatMap((s) => (s.path && s.signedUrl ? [[s.path, s.signedUrl] as const] : [])));

  return {
    failed: false,
    items: groupFittingItems(requests.data ?? [], rows).open.flatMap(({ request, items }) => {
      const adjustments = readAdjustments(request.adjustments);
      return items.map((i) => {
        const url = i.photo ? urls.get(i.photo) : undefined;
        return {
          id: i.id,
          region: i.region,
          side: i.side,
          label: i.label,
          action: i.action,
          mm: i.mm,
          measure: i.measure,
          note: i.note,
          photo: url ? { url, x: i.photo_x, y: i.photo_y } : null,
          requestedBy: (request.created_by && names.get(request.created_by)) || "Alguém da equipe",
          requestedAt: request.created_at,
          origin: request.origin,
          round: request.fitting_id ? (rounds.get(request.fitting_id) ?? null) : null,
          size: request.size,
          patternId: request.pattern_id,
          patternVersion: request.pattern_version,
          pilotWashed: request.pilot_washed,
          requestNote: request.note,
          request: adjustments && { id: request.id, patternId: request.pattern_id, patternVersion: request.pattern_version, adjustments },
        };
      });
    }),
  };
}
