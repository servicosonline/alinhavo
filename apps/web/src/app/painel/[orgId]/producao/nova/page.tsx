import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Loading, NotConfigured, PageHeader } from "@/components/page-shell";
import { PlanLock } from "@/components/plan-lock";
import { ui } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { MARKER_ROLE_COLUMN, markerStaleness } from "@/lib/encaixe/marker-role";
import { freeRolls, ROLL_COLUMNS } from "@/lib/fabric-rolls";
import { readPatternDocument } from "@/lib/garment-chart-server";
import { isUuid } from "@/lib/ids";
import { noAccessText } from "@/lib/member-access";
import type { OrderMarker, OrderRolls } from "@/lib/new-order";
import { canManageProduction, canNest, canSeeValues, getMember, getOrgPlan } from "@/lib/org-access";
import { loadPatternSizes } from "@/lib/pattern-sizes";
import type { PieceCost } from "@/lib/piece-cost";
import { planAllows } from "@/lib/plans";
import { productPackMarker, productPieceCost, type CostPackData } from "@/lib/product-piece-cost";
import { orderProductOptions, readSizeCounts } from "@/lib/production";
import { readAll } from "@/lib/read-all";
import { repeatDraft } from "@/lib/repeat-order";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { NewOrderScreen, type NewOrderProduct } from "./new-order-form";

type Props = PageProps<"/painel/[orgId]/producao/nova">;

const PRODUCT_COLUMNS =
  "id, name, reference, status, pattern_id, fabric_id, sealed_at, sourcing_mode, pilot_consumption_m, waste_pct, operational_sequence" as const;

export default function NovaOpPage({ params, searchParams }: Props) {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Abrindo a nova OP…" />}>
      <NovaOp params={params} searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * Nova OP numa tela só (Fase 20.4). O servidor lê tudo de um produto (`?produto=`, ou o da OP em `?repetir=`), e a tela
 * faz as contas no navegador: mudar a grade não volta aqui. O molde fica no servidor; só o custo pronto vai.
 */
async function NovaOp({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { orgId } = await params;
  if (!isUuid(orgId)) notFound();
  const { produto, repetir } = await searchParams;
  const here = `/painel/${orgId}/producao/nova`;
  const query = typeof repetir === "string" ? `?repetir=${encodeURIComponent(repetir)}` : typeof produto === "string" ? `?produto=${encodeURIComponent(produto)}` : "";
  const user = await requireUser(`${here}${query}`);
  const supabase = await createClient();
  const [orgRes, member, plan, productsRes, patternRes, repeatRes] = await Promise.all([
    supabase.from("orgs").select("id").eq("id", orgId).maybeSingle(),
    getMember(supabase, orgId, user.id),
    getOrgPlan(supabase, orgId),
    supabase.from("products").select("id, name, reference").eq("org_id", orgId).order("name"),
    supabase.from("patterns").select("id, current_version, block_of").eq("org_id", orgId).is("archived_at", null),
    typeof repetir === "string" && isUuid(repetir)
      ? supabase
          .from("production_orders")
          .select("id, number, product_id, colorway_id, colorway_name, marker_id, quantities")
          .eq("org_id", orgId)
          .eq("id", repetir)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (!orgRes.data) notFound();
  const repeated = repeatRes.data;
  const header = (
    <PageHeader
      trail={[{ href: `/painel/${orgId}/producao`, label: "Produção" }]}
      title={repeated ? `Repetir a OP nº ${repeated.number}` : "Nova OP"}
      description="Produto, cor, grade e entrega. O enfesto, o tecido e o custo aparecem enquanto você preenche."
    />
  );
  if (!canManageProduction(member, plan)) {
    return (
      <div className="space-y-8">
        {header}
        {planAllows(plan, "producao") ? <p className={ui.muted}>{noAccessText("producao")}</p> : <PlanLock feature="producao" />}
      </div>
    );
  }
  const failed = (
    <div className="space-y-8">
      {header}
      <p className={ui.error} role="alert">
        Não foi possível carregar os dados da nova OP. Atualize a página para tentar de novo.
      </p>
    </div>
  );
  if (productsRes.error || patternRes.error || repeatRes.error) return failed;
  const products = productsRes.data;
  if (products.length === 0) {
    return (
      <div className="space-y-8">
        {header}
        <p className={ui.muted}>
          Nenhum produto para produzir ainda. Crie o primeiro em{" "}
          <Link href={`/painel/${orgId}/colecoes`} className={ui.link}>
            Coleções
          </Link>
          .
        </p>
      </div>
    );
  }

  const asked = repeated?.product_id ?? (typeof produto === "string" ? produto : products.length === 1 ? products[0]!.id : null);
  const productId = products.find((p) => p.id === asked)?.id ?? null;
  const notice =
    repetir !== undefined && !repeated
      ? "A OP que você quis repetir não foi encontrada. Escolha o produto e preencha a nova."
      : asked && !productId
        ? "O produto do endereço não foi encontrado. Escolha outro."
        : null;

  let product: NewOrderProduct | null = null;
  if (productId) {
    const patterns = patternRes.data;
    // Sem "Ver valores" nenhum valor é lido e o custo não é calculado (Fase 18.5).
    const seeValues = canSeeValues(member);
    const [pRes, colorwayRes, markerRes, trimRes, packRes, orderRes, productValueRes, trimValueRes, orgValueRes] = await Promise.all([
      supabase.from("products").select(PRODUCT_COLUMNS).eq("org_id", orgId).eq("id", productId).maybeSingle(),
      supabase.from("product_colorways").select("id, product_id, name, quantities").eq("org_id", orgId).eq("product_id", productId).order("position").order("created_at"),
      supabase
        .from("markers")
        .select(
          `id, product_id, number, demand, width_mm, used_width_mm, length_mm, efficiency, pattern_id, pattern_version, block_pattern_id, block_version, ${MARKER_ROLE_COLUMN}`,
        )
        .eq("org_id", orgId)
        .eq("product_id", productId),
      supabase.from("product_trims").select("id, quantity").eq("org_id", orgId).eq("product_id", productId),
      // Da última ficha, só o que o custo e a grade usam (o resto é pesado).
      supabase.rpc("tech_pack_summaries", { p_org_id: orgId, p_product_ids: [productId] }),
      supabase.from("production_orders").select("number, stage, marker_id").eq("org_id", orgId).eq("product_id", productId),
      seeValues ? supabase.rpc("product_values", { p_org_id: orgId, p_ids: [productId] }) : null,
      seeValues ? supabase.rpc("trim_values", { p_org_id: orgId, p_product_id: productId }) : null,
      seeValues ? supabase.rpc("org_values", { p_org_id: orgId }) : null,
    ]);
    const p = pRes.data;
    if (!p || colorwayRes.error || markerRes.error) return failed;
    const pattern = patterns.find((m) => m.id === p.pattern_id) ?? null;
    const [fabricRes, fabricValueRes, patternSizes, patternDoc, rolls] = await Promise.all([
      p.fabric_id
        ? supabase.from("fabrics").select("id, name, width_mm").eq("org_id", orgId).eq("id", p.fabric_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      seeValues && p.fabric_id ? supabase.rpc("fabric_values", { p_org_id: orgId, p_ids: [p.fabric_id] }) : null,
      pattern ? loadPatternSizes(supabase, orgId, [pattern.id], patterns) : null,
      pattern ? readPatternDocument(supabase, pattern) : { doc: null, failed: false },
      readRolls(supabase, orgId, p.fabric_id),
    ]);
    const fabric = fabricRes.data && { ...fabricRes.data, price_cents: fabricValueRes?.data?.[0]?.price_cents ?? null };
    const pack = packRes.data?.[0] ?? null;
    const packData = (pack?.data ?? null) as unknown as CostPackData | null;
    const productValues = productValueRes?.data?.[0];
    const trimPrices = new Map((trimValueRes?.data ?? []).map((t) => [t.id, t.unit_price_cents]));
    const failedValues = [productValueRes, trimValueRes, orgValueRes, fabricValueRes].some((r) => r?.error);
    const markerRows = markerRes.data;
    const option = orderProductOptions([p], colorwayRes.data, markerRows, () => ({
      sizes: (pattern && patternSizes?.sizes.get(pattern.id)) || null,
      unread: Boolean(pattern && patternSizes?.unread.has(pattern.id)),
    }))[0]!;
    // Sem os tamanhos do molde, valem os da última ficha, antes dos das cores e do risco.
    const packSizes = packData?.pattern?.sizes;
    const sizes = option.patternSizes ?? (packSizes?.length ? packSizes : option.sizes);
    const cost: PieceCost | null =
      !seeValues || failedValues || fabricRes.error || patternDoc.failed || trimRes.error || packRes.error || orderRes.error
        ? null
        : productPieceCost({
            product: { ...p, sewing_cents: productValues?.sewing_cents ?? null, laundry_cents: productValues?.laundry_cents ?? null },
            fabric,
            doc: patternDoc.doc,
            packMarker: productPackMarker(pattern, fabric, markerRows, orderRes.data ?? []),
            lastPack: pack ? { number: pack.number, data: packData } : null,
            trims: (trimRes.data ?? []).map((t) => ({ quantity: t.quantity, unit_price_cents: trimPrices.get(t.id) ?? null })),
            minuteCostCents: orgValueRes?.data?.[0]?.minute_cost_cents ?? null,
          });
    const markers: OrderMarker[] = option.markers.map(({ id }) => {
      const m = markerRows.find((x) => x.id === id)!;
      return {
        id: m.id,
        number: m.number,
        fabric_role: m.fabric_role,
        pattern_version: m.pattern_version,
        width_mm: m.width_mm,
        used_width_mm: m.used_width_mm,
        lengthMm: Number(m.length_mm),
        demand: readSizeCounts(m.demand),
        stale: markerStaleness(m, pattern, patterns.find((x) => x.id === m.block_pattern_id) ?? null),
      };
    });
    const repeatMarker = repeated ? (markerRows.find((m) => m.id === repeated.marker_id) ?? null) : null;
    product = {
      option: { ...option, sizes },
      markers,
      rolls,
      fabric: fabric ? { id: fabric.id, name: fabric.name, priceCents: fabric.price_cents } : null,
      cost,
      valuesHidden: !seeValues,
      canNest: canNest(member, plan),
      hasPattern: pattern !== null && pattern.current_version > 0,
      repeat: repeated
        ? repeatDraft({ order: repeated, product: option, marker: repeatMarker, pattern, block: patterns.find((m) => m.id === repeatMarker?.block_pattern_id) ?? null })
        : null,
    };
  }

  return (
    <div className="space-y-8">
      {header}
      {notice && (
        <p className={ui.error} role="status" data-new-order-notice>
          {notice}
        </p>
      )}
      <NewOrderScreen
        orgId={orgId}
        products={products.map((p) => ({ id: p.id, label: p.reference ? `${p.reference} · ${p.name}` : p.name }))}
        product={product}
        startKey={`${productId ?? ""}:${repeated?.id ?? ""}`}
      />
    </div>
  );
}

/** Os rolos livres do tecido. Falha nos rolos ou nas reservas é falha: rolo reservado nunca aparece como livre. */
async function readRolls(supabase: Awaited<ReturnType<typeof createClient>>, orgId: string, fabricId: string | null): Promise<OrderRolls> {
  if (!fabricId) return { kind: "sem-tecido" };
  const [rolls, reservations] = await Promise.all([
    readAll(() => supabase.from("fabric_rolls").select(ROLL_COLUMNS, { count: "exact" }).eq("org_id", orgId).eq("fabric_id", fabricId)),
    readAll(() => supabase.from("fabric_roll_reservations").select("id, roll_id", { count: "exact" }).eq("org_id", orgId).is("confirmed_at", null)),
  ]);
  if (rolls.error || reservations.error) return { kind: "erro" };
  const free = freeRolls(rolls.data, new Set(reservations.data.map((r) => r.roll_id)));
  return {
    kind: "ok",
    registered: rolls.data.length,
    free: free.map((r) => ({ id: r.id, lot_code: r.lot_code, width_mm: r.width_mm, meters: Number(r.meters), color: r.color })),
  };
}
