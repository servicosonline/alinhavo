import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { EmptyState, Loading, NotConfigured, PageHeader } from "@/components/page-shell";
import { PlanLock } from "@/components/plan-lock";
import { ui } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { formatDay, todayInBrazil } from "@/lib/collection";
import { CONTRACTOR_LOT_COLUMNS, lotFromRow, lotState } from "@/lib/contractors";
import { isUuid } from "@/lib/ids";
import { canManageProduction, getMember, getOrgPlan } from "@/lib/org-access";
import { planAllows } from "@/lib/plans";
import { readAll } from "@/lib/read-all";
import {
  daysInStage,
  gradeText,
  isOpenStage,
  isOrderLate,
  isPilotMissing,
  laundryDaysLate,
  orderDaysLate,
  orderHasLaundry,
  PRODUCTION_STAGE_LABEL,
  readSizeCounts,
  stageTimes,
  sumCounts,
  type ProductionStage,
} from "@/lib/production";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { OrdersView, type OrderCard } from "./orders-view";

export default function ProducaoPage({ params, searchParams }: PageProps<"/painel/[orgId]/producao">) {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Carregando a produção…" />}>
      <Producao params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Producao({ params, searchParams }: Pick<PageProps<"/painel/[orgId]/producao">, "params" | "searchParams">) {
  const { orgId } = await params;
  if (!isUuid(orgId)) notFound();
  // O endereço da 20.3; a nova OP agora tem página própria (Fase 20.4).
  const repeatId = (await searchParams).repetir;
  if (typeof repeatId === "string" && isUuid(repeatId)) redirect(`/painel/${orgId}/producao/nova?repetir=${repeatId}`);
  const user = await requireUser(`/painel/${orgId}/producao`);
  const supabase = await createClient();
  const [orgRes, member, plan, orderRes, eventRes, lotRes, productRes, laundryRes] = await Promise.all([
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
    supabase.from("products").select("id, name, reference, sealed_at, sourcing_mode").eq("org_id", orgId).order("name"),
    // Só sim ou não: o custo de lavanderia é um valor (Fase 18.5).
    readAll(() => supabase.rpc("products_laundry", { p_org_id: orgId }, { count: "exact" })),
  ]);
  if (!orgRes.data) notFound();
  const today = todayInBrazil();
  const products = productRes.data ?? [];
  const productLabel = new Map(products.map((p) => [p.id, p.reference ? `${p.reference} · ${p.name}` : p.name]));
  const noPilot = new Set(products.filter(isPilotMissing).map((p) => p.id));
  if (laundryRes.error) throw new Error("Produção: a leitura do banco falhou.");
  const washed = new Set(laundryRes.data.filter((p) => p.has_laundry).map((p) => p.id));
  const events = (eventRes.data ?? []).map((e) => ({ orderId: e.order_id, stage: e.stage as ProductionStage, enteredAt: e.entered_at }));
  const lastEntry = new Map<string, string>();
  for (const e of events) if (!lastEntry.has(e.orderId) || lastEntry.get(e.orderId)! < e.enteredAt) lastEntry.set(e.orderId, e.enteredAt);
  const eventsByOrder = Map.groupBy(events, (e) => e.orderId);
  const heldByOrder = new Map<string, number>();
  for (const l of lotRes.data ?? []) {
    if (!l.order_id) continue;
    heldByOrder.set(l.order_id, (heldByOrder.get(l.order_id) ?? 0) + lotState(lotFromRow({ ...l, rate_cents: null }), today).pendingQty);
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
        actions={
          canEdit && (
            <Link href={`/painel/${orgId}/producao/nova`} className={ui.buttonPrimary} data-new-order>
              Nova OP
            </Link>
          )
        }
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
        <EmptyState character="alfaiate" title="Nenhuma OP ainda">
          {canEdit && "Crie a primeira em Nova OP, aqui em cima."}
        </EmptyState>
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
    </div>
  );
}
