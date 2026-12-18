import { computeSpreadPlan, type CutOrderInput } from "@alinhavo/export/cut-order-pdf";
import { SUBCONTRACT_STATUS_PT } from "@alinhavo/export/subcontract-pdf";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Loading, NotConfigured, PageHeader } from "@/components/page-shell";
import { PlanLock } from "@/components/plan-lock";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { formatDay, todayInBrazil } from "@/lib/collection";
import { CONTRACTOR_LOT_COLUMNS, lotFromRow, lotState } from "@/lib/contractors";
import { isUuid } from "@/lib/ids";
import { canManageProduction, getMyRole, getOrgPlan } from "@/lib/org-access";
import { planAllows } from "@/lib/plans";
import {
  BOARD_STAGES,
  daysInStage,
  gradeText,
  isOpenStage,
  orderDaysLate,
  orderSizes,
  PRODUCTION_STAGE_LABEL,
  readSizeCounts,
  remainingToSend,
  sumCounts,
} from "@/lib/production";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { DownloadCutOrderButton, SpreadPlanBox } from "../../produtos/[productId]/colorways-view";
import { NewSubcontractLotForm } from "../../produtos/[productId]/subcontract-view";
import { deleteOrder, setOrderStage } from "../actions";
import { OrderEditForm } from "../order-forms";

export default function OrdemPage({ params }: PageProps<"/painel/[orgId]/producao/[orderId]">) {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Carregando a OP…" />}>
      <Ordem params={params} />
    </Suspense>
  );
}

async function Ordem({ params }: { params: PageProps<"/painel/[orgId]/producao/[orderId]">["params"] }) {
  const { orgId, orderId } = await params;
  if (!isUuid(orgId) || !isUuid(orderId)) notFound();
  const user = await requireUser(`/painel/${orgId}/producao/${orderId}`);
  const supabase = await createClient();
  const [orderRes, role, plan] = await Promise.all([
    supabase.from("production_orders").select("*").eq("org_id", orgId).eq("id", orderId).maybeSingle(),
    getMyRole(supabase, orgId, user.id),
    getOrgPlan(supabase, orgId),
  ]);
  const o = orderRes.data;
  if (!o) notFound();
  const [productRes, colorwayRes, markerRes, eventRes, lotRes, contractorRes] = await Promise.all([
    supabase
      .from("products")
      .select("id, reference, name, pattern_id, fabric_id, sealed_at, sewing_cents, collections(name)")
      .eq("org_id", orgId)
      .eq("id", o.product_id)
      .maybeSingle(),
    o.colorway_id
      ? supabase
          .from("product_colorways")
          .select("name, color_hex, main_fabric, lining, zipper, bias_tape, thread, care_warnings, lab_dip_status, strike_off_status, homologation_notes")
          .eq("org_id", orgId)
          .eq("id", o.colorway_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    o.marker_id
      ? supabase.from("markers").select("number, width_mm, length_mm, efficiency, demand").eq("org_id", orgId).eq("id", o.marker_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("production_order_events").select("stage, entered_at").eq("org_id", orgId).eq("order_id", o.id).order("entered_at"),
    supabase
      .from("product_subcontract_lots")
      .select(`${CONTRACTOR_LOT_COLUMNS}, number, contractor_name, sent_on`)
      .eq("org_id", orgId)
      .eq("order_id", o.id)
      .order("number"),
    supabase.from("contractors").select("id, name").eq("org_id", orgId).eq("active", true).order("name"),
  ]);
  const p = productRes.data;
  if (!p) notFound();
  const [patternRes, fabricRes] = await Promise.all([
    p.pattern_id ? supabase.from("patterns").select("name, current_version").eq("org_id", orgId).eq("id", p.pattern_id).maybeSingle() : Promise.resolve({ data: null }),
    p.fabric_id
      ? supabase
          .from("fabrics")
          .select("name, composition, width_mm, weight_gsm, shrinkage_warp_pct, shrinkage_weft_pct, selvage_mm, tubular")
          .eq("org_id", orgId)
          .eq("id", p.fabric_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const today = todayInBrazil();
  const quantities = readSizeCounts(o.quantities);
  const marker = markerRes.data;
  const markerDemand = marker ? readSizeCounts(marker.demand) : null;
  const sizes = orderSizes(Object.keys(quantities));
  const cw = colorwayRes.data;
  const pattern = patternRes.data;
  const fabric = fabricRes.data;
  const productLabel = p.reference ? `${p.reference} · ${p.name}` : p.name;
  const collection = (p.collections as { name: string } | null)?.name ?? null;
  const cutOrder: Omit<CutOrderInput, "generatedAt"> = {
    product: { reference: p.reference, name: p.name, collection, sealedAt: p.sealed_at },
    pattern: pattern ? { name: pattern.name, version: pattern.current_version, sizes } : null,
    fabric: fabric
      ? {
          name: fabric.name,
          composition: fabric.composition ?? null,
          widthMm: fabric.width_mm,
          weightGsm: fabric.weight_gsm ?? null,
          selvageMm: fabric.selvage_mm != null && !fabric.tubular ? Number(fabric.selvage_mm) : null,
          shrinkageWarpPct: fabric.shrinkage_warp_pct != null ? Number(fabric.shrinkage_warp_pct) : null,
          shrinkageWeftPct: fabric.shrinkage_weft_pct != null ? Number(fabric.shrinkage_weft_pct) : null,
        }
      : null,
    marker: marker ? { number: marker.number, widthMm: marker.width_mm, lengthMm: Number(marker.length_mm), efficiency: Number(marker.efficiency) } : null,
    markerDemand,
    orderNumber: o.number,
    colorways: [
      {
        name: cw?.name ?? o.colorway_name ?? "Sem cor definida",
        colorHex: cw?.color_hex ?? null,
        mainFabric: cw?.main_fabric ?? null,
        lining: cw?.lining ?? null,
        zipper: cw?.zipper ?? null,
        biasTape: cw?.bias_tape ?? null,
        thread: cw?.thread ?? null,
        careWarnings: cw?.care_warnings ?? null,
        quantities,
        ...(cw ? { labDipStatus: cw.lab_dip_status, strikeOffStatus: cw.strike_off_status, homologationNotes: cw.homologation_notes } : {}),
      },
    ],
  };
  const spread = computeSpreadPlan({ ...cutOrder, generatedAt: "" }, sumCounts(quantities));

  const lots = lotRes.data ?? [];
  const lotStates = lots.map((l) => ({ l, st: lotState(lotFromRow(l), today), sent: readSizeCounts(l.sent_quantities) }));
  const remaining = remainingToSend(
    quantities,
    lotStates.map(({ l, sent }) => ({ status: l.status, sent })),
  );
  const events = eventRes.data ?? [];
  const late = orderDaysLate({ stage: o.stage, dueOn: o.due_on }, today);
  const canEdit = canManageProduction(role, plan);
  const inStage = daysInStage(events.at(-1)?.entered_at ?? null);

  const stageButton = (stage: (typeof BOARD_STAGES)[number] | "cancelada") => (
    <form action={setOrderStage} key={stage}>
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="orderId" value={o.id} />
      <input type="hidden" name="stage" value={stage} />
      <SubmitButton variant={stage === "cancelada" ? "ghost" : "primary"} pendingText="…">
        {stage === "cancelada" ? "Cancelar OP" : `Passar para ${PRODUCTION_STAGE_LABEL[stage]}`}
      </SubmitButton>
    </form>
  );
  const stageIndex = (BOARD_STAGES as readonly string[]).indexOf(o.stage);
  const nextStage = stageIndex >= 0 && stageIndex < BOARD_STAGES.length - 1 ? BOARD_STAGES[stageIndex + 1]! : null;

  return (
    <div className="space-y-8">
      <PageHeader
        trail={[{ href: `/painel/${orgId}/producao`, label: "Produção" }]}
        title={`OP nº ${o.number} · ${productLabel}`}
        description={[o.colorway_name, `${sumCounts(quantities)} peças (${gradeText(quantities, sizes)})`, o.due_on && `entrega ${formatDay(o.due_on)}`]
          .filter(Boolean)
          .join(" · ")}
      />
      {!planAllows(plan, "producao") && <PlanLock feature="producao" />}

      <section className="space-y-3" aria-labelledby="etapa" data-order-stage={o.stage}>
        <h2 id="etapa" className={ui.eyebrow}>
          Etapa
        </h2>
        <ol className="flex flex-wrap gap-1.5 text-sm">
          {BOARD_STAGES.map((s, i) => (
            <li
              key={s}
              className={`rounded-full px-3 py-1 ${s === o.stage ? "bg-tinta text-white" : i < stageIndex ? "bg-papel-escuro text-tinta" : "border border-tinta/15 text-tinta-suave"}`}
              aria-current={s === o.stage ? "step" : undefined}
            >
              {PRODUCTION_STAGE_LABEL[s]}
            </li>
          ))}
          {o.stage === "cancelada" && <li className="rounded-full bg-linha/10 px-3 py-1 text-linha">Cancelada</li>}
        </ol>
        <p className="text-sm text-tinta-suave">
          {inStage != null && `Nesta etapa há ${inStage} dia${inStage === 1 ? "" : "s"}.`}
          {late > 0 && <strong className="ml-2 text-linha">{late} dia{late === 1 ? "" : "s"} de atraso.</strong>}
        </p>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            {nextStage && stageButton(nextStage)}
            {isOpenStage(o.stage) && stageButton("cancelada")}
            {!isOpenStage(o.stage) && stageButton("corte")}
          </div>
        )}
      </section>

      <section className={`${ui.card} space-y-3`} aria-labelledby="ordem-corte">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="ordem-corte" className={ui.h2}>
            Ordem de Corte
          </h2>
          <DownloadCutOrderButton input={cutOrder} fileName={`ordem-de-corte-op-${o.number}.pdf`} />
        </div>
        <p className="text-sm text-tinta-suave">
          {marker ? `Risco nº ${marker.number}` : "Sem risco escolhido na OP: o enfesto fica sem folhas e metros."}
          {fabric && ` · ${fabric.name}`}
        </p>
        {spread && <SpreadPlanBox plan={spread} />}
      </section>

      <section className="space-y-3" aria-labelledby="remessas-op">
        <h2 id="remessas-op" className={ui.h2}>
          Remessas para facção
        </h2>
        {lots.length === 0 ? (
          <p className={ui.muted}>Nenhuma remessa desta OP ainda.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-tinta/10 bg-white">
            <table className="w-full text-sm" data-order-lots>
              <thead className="text-left text-tinta-suave">
                <tr>
                  <th className="px-4 py-2 font-medium">Romaneio</th>
                  <th className="px-4 py-2 font-medium">Facção</th>
                  <th className="px-4 py-2 font-medium">Enviada</th>
                  <th className="px-4 py-2 font-medium">Prazo</th>
                  <th className="px-4 py-2 font-medium">Situação</th>
                  <th className="px-4 py-2 text-right font-medium">Com ela</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-tinta/10">
                {lotStates.map(({ l, st, sent }) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2">
                      nº {l.number}
                      <span className="block font-mono text-[11px] text-tinta-suave">{gradeText(sent, sizes)}</span>
                    </td>
                    <td className="px-4 py-2">
                      {l.contractor_id ? (
                        <Link href={`/painel/${orgId}/faccoes/${l.contractor_id}`} className={ui.link}>
                          {l.contractor_name}
                        </Link>
                      ) : (
                        l.contractor_name
                      )}
                    </td>
                    <td className="px-4 py-2">{formatDay(l.sent_on)}</td>
                    <td className={`px-4 py-2 ${st.late ? "font-semibold text-linha" : ""}`}>
                      {l.due_on ? formatDay(l.due_on) : "—"}
                      {st.late && <span className="block text-xs">{st.daysLate} d de atraso</span>}
                    </td>
                    <td className="px-4 py-2">{SUBCONTRACT_STATUS_PT[l.status]}</td>
                    <td className="px-4 py-2 text-right">{st.pendingQty}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-tinta-suave">
          A conferência do retorno fica no romaneio, na{" "}
          <Link href={`/painel/${orgId}/produtos/${p.id}?aba=producao`} className={ui.link}>
            aba Produção do produto
          </Link>
          .
        </p>
        {canEdit && isOpenStage(o.stage) && (
          <NewSubcontractLotForm
            orgId={orgId}
            productId={p.id}
            sizes={sizes}
            colorwayNames={o.colorway_name ? [o.colorway_name] : []}
            defaultRateCents={p.sewing_cents}
            contractors={contractorRes.data ?? []}
            order={{ id: o.id, number: o.number, colorwayName: o.colorway_name, remaining }}
          />
        )}
      </section>

      {events.length > 0 && (
        <section className="space-y-2" aria-labelledby="historico-op">
          <h2 id="historico-op" className={ui.eyebrow}>
            Histórico das etapas
          </h2>
          <ul className="space-y-1 text-sm">
            {events.map((e, i) => (
              <li key={`${e.entered_at}-${i}`}>
                {PRODUCTION_STAGE_LABEL[e.stage]} <span className="text-tinta-suave">· {formatDay(e.entered_at.slice(0, 10))}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {canEdit && (
        <section className={`${ui.card} space-y-4`} aria-label="Dados da OP">
          <h2 className={ui.eyebrow}>Dados da OP</h2>
          <OrderEditForm orgId={orgId} orderId={o.id} dueOn={o.due_on} notes={o.notes} />
          <form action={deleteOrder} className="flex items-center justify-between gap-3 border-t border-tinta/10 pt-3">
            <input type="hidden" name="orgId" value={orgId} />
            <input type="hidden" name="orderId" value={o.id} />
            <span className="text-xs text-tinta-suave">Apagar a OP não apaga as remessas: elas ficam no produto, sem a OP.</span>
            <SubmitButton variant="ghost" pendingText="Apagando…">
              Apagar OP
            </SubmitButton>
          </form>
        </section>
      )}
    </div>
  );
}
