import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Loading, NotConfigured, PageHeader } from "@/components/page-shell";
import { PlanLock } from "@/components/plan-lock";
import { ScrollOnHash } from "@/components/scroll-on-hash";
import { ui } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { formatDay, todayInBrazil } from "@/lib/collection";
import { CONTRACTOR_LOT_COLUMNS, lotFromRow, lotState } from "@/lib/contractors";
import { MARKER_ROLE_COLUMN } from "@/lib/encaixe/marker-role";
import { isUuid } from "@/lib/ids";
import { canManageProduction, getMember, getOrgPlan } from "@/lib/org-access";
import { planAllows } from "@/lib/plans";
import {
  daysInStage,
  gradeText,
  isOpenStage,
  isOrderLate,
  isPilotMissing,
  laundryDaysLate,
  orderDaysLate,
  orderHasLaundry,
  orderProductOptions,
  PRODUCTION_STAGE_LABEL,
  productHasLaundry,
  readSizeCounts,
  stageTimes,
  sumCounts,
  type ProductionStage,
} from "@/lib/production";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { NewOrderForm } from "./order-forms";
import { OrdersView, type OrderCard } from "./orders-view";

export default function ProducaoPage({ params }: PageProps<"/painel/[orgId]/producao">) {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Carregando a produção…" />}>
      <Producao params={params} />
    </Suspense>
  );
}

async function Producao({ params }: { params: PageProps<"/painel/[orgId]/producao">["params"] }) {
  const { orgId } = await params;
  if (!isUuid(orgId)) notFound();
  const user = await requireUser(`/painel/${orgId}/producao`);
  const supabase = await createClient();
  const [orgRes, member, plan, orderRes, eventRes, lotRes, productRes, colorwayRes, markerRes] = await Promise.all([
    supabase.from("orgs").select("name").eq("id", orgId).maybeSingle(),
    getMember(supabase, orgId, user.id),
    getOrgPlan(supabase, orgId),
    supabase
      .from("production_orders")
      .select("id, number, product_id, colorway_name, quantities, due_on, stage, laundry_name, laundry_due_on")
      .eq("org_id", orgId)
      .order("number", { ascending: false }),
    supabase.from("production_order_events").select("order_id, stage, entered_at").eq("org_id", orgId),
    supabase.from("product_subcontract_lots").select(`${CONTRACTOR_LOT_COLUMNS}, order_id`).eq("org_id", orgId).not("order_id", "is", null),
    supabase.from("products").select("id, name, reference, status, sealed_at, sourcing_mode, laundry_briefing, laundry_cents").eq("org_id", orgId).order("name"),
    supabase.from("product_colorways").select("id, product_id, name, quantities").eq("org_id", orgId).order("position").order("created_at"),
    supabase.from("markers").select(`id, product_id, number, demand, ${MARKER_ROLE_COLUMN}`).eq("org_id", orgId),
  ]);
  if (!orgRes.data) notFound();
  const today = todayInBrazil();
  const products = productRes.data ?? [];
  const productLabel = new Map(products.map((p) => [p.id, p.reference ? `${p.reference} · ${p.name}` : p.name]));
  const noPilot = new Set(products.filter(isPilotMissing).map((p) => p.id));
  const washed = new Set(products.filter(productHasLaundry).map((p) => p.id));
  const events = (eventRes.data ?? []).map((e) => ({ orderId: e.order_id, stage: e.stage as ProductionStage, enteredAt: e.entered_at }));
  const lastEntry = new Map<string, string>();
  for (const e of events) if (!lastEntry.has(e.orderId) || lastEntry.get(e.orderId)! < e.enteredAt) lastEntry.set(e.orderId, e.enteredAt);
  const eventsByOrder = Map.groupBy(events, (e) => e.orderId);
  const heldByOrder = new Map<string, number>();
  for (const l of lotRes.data ?? []) {
    if (!l.order_id) continue;
    heldByOrder.set(l.order_id, (heldByOrder.get(l.order_id) ?? 0) + lotState(lotFromRow(l), today).pendingQty);
  }
  const cards: OrderCard[] = (orderRes.data ?? []).map((o) => {
    const q = readSizeCounts(o.quantities);
    return {
      id: o.id,
      column: o.stage,
      number: o.number,
      href: `/painel/${orgId}/producao/${o.id}`,
      product: productLabel.get(o.product_id) ?? "Produto",
      colorway: o.colorway_name,
      grade: gradeText(q),
      total: sumCounts(q),
      dueLabel: o.due_on ? formatDay(o.due_on) : null,
      daysLate: orderDaysLate({ stage: o.stage, dueOn: o.due_on }, today),
      withContractors: heldByOrder.get(o.id) ?? 0,
      daysInStage: daysInStage(lastEntry.get(o.id) ?? null),
      noPilot: isOpenStage(o.stage) && noPilot.has(o.product_id),
      hasLaundry: orderHasLaundry(washed.has(o.product_id), o.stage, eventsByOrder.get(o.id) ?? []),
      laundryLabel:
        o.stage === "lavanderia"
          ? [o.laundry_name, o.laundry_due_on && `volta ${formatDay(o.laundry_due_on)}`].filter(Boolean).join(" · ") || null
          : null,
      laundryDaysLate: laundryDaysLate({ stage: o.stage, laundryDueOn: o.laundry_due_on }, today),
    };
  });
  const canEdit = canManageProduction(member, plan);
  const times = stageTimes(events).filter((t) => t.doneCount > 0);
  const open = cards.filter((c) => c.column !== "pronto" && c.column !== "cancelada");

  return (
    <div className="space-y-8">
      <PageHeader
        title="Produção"
        description="As ordens de produção por etapa: do corte ao pronto, com o que está nas facções e o que atrasou."
      />
      {!planAllows(plan, "producao") && <PlanLock feature="producao" />}

      {cards.length > 0 && (
        <dl className="grid gap-3 sm:grid-cols-3" data-production-totals>
          <div className="rounded-2xl border border-tinta/10 bg-white px-5 py-4">
            <dt className={ui.eyebrow}>OPs em andamento</dt>
            <dd className="mt-1 font-display text-2xl font-semibold">{open.length}</dd>
          </div>
          <div className="rounded-2xl border border-tinta/10 bg-white px-5 py-4">
            <dt className={ui.eyebrow}>Peças em produção</dt>
            <dd className="mt-1 font-display text-2xl font-semibold">{open.reduce((s, c) => s + c.total, 0)}</dd>
          </div>
          <div className="rounded-2xl border border-tinta/10 bg-white px-5 py-4">
            <dt className={ui.eyebrow}>OPs atrasadas</dt>
            <dd className={`mt-1 font-display text-2xl font-semibold ${cards.some(isOrderLate) ? "text-linha" : ""}`}>
              {cards.filter(isOrderLate).length}
            </dd>
          </div>
        </dl>
      )}

      {cards.length === 0 ? (
        <p className={ui.muted}>Nenhuma OP ainda. Crie a primeira aqui embaixo ou pela aba Produção do produto.</p>
      ) : (
        <OrdersView orgId={orgId} orders={cards} canEdit={canEdit} />
      )}

      {times.length > 0 && (
        <section className="space-y-2" aria-labelledby="tempo-etapa">
          <h2 id="tempo-etapa" className={ui.eyebrow}>
            Tempo médio por etapa
          </h2>
          <ul className="flex flex-wrap gap-2 text-sm" data-stage-times>
            {times.map((t) => (
              <li key={t.stage} className="rounded-xl border border-tinta/10 bg-white px-3 py-2">
                {PRODUCTION_STAGE_LABEL[t.stage]}: <strong>{String(t.avgDays).replace(".", ",")} dia{t.avgDays === 1 ? "" : "s"}</strong>
                <span className="text-tinta-suave"> ({t.doneCount} OP{t.doneCount === 1 ? "" : "s"})</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {canEdit && products.length > 0 && (
        <section className={ui.card} aria-label="Nova OP">
          <ScrollOnHash id="nova-op" />
          <h2 id="nova-op" className={`${ui.eyebrow} mb-4 scroll-mt-24`}>Nova ordem de produção</h2>
          <NewOrderForm orgId={orgId} products={orderProductOptions(products, colorwayRes.data ?? [], markerRes.data ?? [])} openAfter />
        </section>
      )}
    </div>
  );
}
