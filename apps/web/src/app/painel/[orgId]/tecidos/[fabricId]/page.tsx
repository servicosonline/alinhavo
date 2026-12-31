import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Loading, NotConfigured, PageHeader } from "@/components/page-shell";
import { requireUser } from "@/lib/auth";
import { isUuid } from "@/lib/ids";
import { canSeeValues } from "@/lib/member-access";
import { readFabricPrices } from "@/lib/product-values";
import { canEditProducts, canManageProduction, getMember, getOrgPlan } from "@/lib/org-access";
import { planAllows } from "@/lib/plans";
import { ui } from "@/components/ui";
import { formatDay, todayInBrazil } from "@/lib/collection";
import { formatCm } from "@/lib/units";
import { formatRollMeters, lotSummaries, ROLL_COLUMNS, ROLL_STATUS_LABEL, rollStatus } from "@/lib/fabric-rolls";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { FabricEditForm } from "../fabric-form";
import { NewRollForm, RollRowActions } from "../roll-forms";

type Params = PageProps<"/painel/[orgId]/tecidos/[fabricId]">["params"];

export default function TecidoPage({ params }: PageProps<"/painel/[orgId]/tecidos/[fabricId]">) {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Abrindo o tecido…" />}>
      <Tecido params={params} />
    </Suspense>
  );
}

async function Tecido({ params }: { params: Params }) {
  const { orgId, fabricId } = await params;
  if (!isUuid(orgId) || !isUuid(fabricId)) notFound();
  const user = await requireUser(`/painel/${orgId}/tecidos/${fabricId}`);
  const supabase = await createClient();
  const [fabricRes, member, plan, rollRes] = await Promise.all([
    supabase
      .from("fabrics")
      .select("id, name, composition, width_mm, weight_gsm, shrinkage_warp_pct, shrinkage_weft_pct, preset, stretch_pct, drape, thickness_mm, texture, texture_cm, rapport_warp_mm, rapport_weft_mm, selvage_mm, tubular, ruler_overhang_mm, ruler_drop_warp_mm, ruler_drop_weft_mm, ruler_measured_on, bending_length_mm")
      .eq("id", fabricId)
      .eq("org_id", orgId)
      .maybeSingle(),
    getMember(supabase, orgId, user.id),
    getOrgPlan(supabase, orgId),
    supabase.from("fabric_rolls").select(ROLL_COLUMNS).eq("org_id", orgId).eq("fabric_id", fabricId).order("created_at"),
  ]);
  const row = fabricRes.data;
  if (!row) notFound();
  // Os preços vêm à parte; sem "Ver valores" não são lidos e o tecido vai para a tela sem eles.
  const seeValues = canSeeValues(member);
  const prices = seeValues ? await readFabricPrices(supabase, orgId, [row.id]) : null;
  if (prices === "falhou") throw new Error("Tecido: a leitura dos preços falhou.");
  const fabric = { ...row, ...prices?.get(row.id) };
  const rolls = rollRes.data ?? [];
  const { data: reservationRows } = rolls.length
    ? await supabase
        .from("fabric_roll_reservations")
        .select("roll_id, order_id, order_number, used_m, confirmed_at")
        .eq("org_id", orgId)
        .in("roll_id", rolls.map((r) => r.id))
        .order("created_at")
    : { data: [] };
  const reservations = reservationRows ?? [];
  const openByRoll = new Map(reservations.filter((r) => !r.confirmed_at).map((r) => [r.roll_id, r]));
  const usedByRoll = new Map<string, { order: number; meters: number; on: string }[]>();
  for (const r of reservations) {
    if (!r.confirmed_at || r.used_m == null) continue;
    usedByRoll.set(r.roll_id, [...(usedByRoll.get(r.roll_id) ?? []), { order: r.order_number, meters: Number(r.used_m), on: todayInBrazil(new Date(r.confirmed_at)) }]);
  }
  const lots = lotSummaries(rolls, new Set(openByRoll.keys()));
  const canStock = canManageProduction(member, plan);
  const lastLot = rolls.at(-1)?.lot_code ?? null;
  return (
    <div className="space-y-8">
      <PageHeader
        trail={[{ label: "Tecidos", href: `/painel/${orgId}/tecidos` }, { label: fabric.name }]}
        eyebrow="Tecido"
        title={fabric.name}
        description="Os dados técnicos entram no consumo e no custo da ficha; o comportamento e a foto, na Prova 3D."
      />
      <section className={`rounded-2xl border border-tinta/10 bg-white p-6`}>
        <FabricEditForm orgId={orgId} fabric={fabric} canEdit={canEditProducts(member, plan)} canSeeValues={seeValues} />
      </section>

      <section className={`${ui.card} space-y-4`} aria-labelledby="rolos" data-section="rolos">
        <div className="space-y-1">
          <h2 id="rolos" className={ui.h2}>
            Rolos em estoque
          </h2>
          <p className="text-sm text-tinta-suave">
            Cada rolo com a partida, a largura útil medida nele e os metros que restam. O encaixe escolhe a largura pelo rolo, e a OP reserva os
            rolos e dá baixa só nos metros que você confirmar.
          </p>
        </div>
        {lots.length > 0 && (
          <ul className="flex flex-wrap gap-2 text-sm" data-roll-lots>
            {lots.map((l) => (
              <li key={l.lot} className="rounded-xl border border-tinta/10 bg-papel px-3 py-2" data-roll-lot={l.lot}>
                <strong>Partida {l.lot}</strong>
                <span className="block text-xs text-tinta-suave">
                  {l.rolls} rolo{l.rolls === 1 ? "" : "s"} · {formatRollMeters(l.meters)} ({formatRollMeters(l.available)} livres) ·{" "}
                  {l.minWidthMm === l.maxWidthMm ? `${formatCm(l.minWidthMm)} cm` : `${formatCm(l.minWidthMm)} a ${formatCm(l.maxWidthMm)} cm`}
                </span>
              </li>
            ))}
          </ul>
        )}
        {rolls.length === 0 ? (
          <p className={ui.muted}>Nenhum rolo cadastrado.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-tinta/10">
            <table className="w-full text-sm" data-rolls>
              <thead className="text-left text-tinta-suave">
                <tr>
                  <th className="px-3 py-2 font-medium">Partida</th>
                  <th className="px-3 py-2 font-medium">Largura útil</th>
                  <th className="px-3 py-2 text-right font-medium">Metros</th>
                  <th className="px-3 py-2 font-medium">Situação</th>
                  {canStock && <th className="px-3 py-2"><span className="sr-only">Ações</span></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-tinta/10">
                {rolls.map((r) => {
                  const open = openByRoll.get(r.id);
                  const status = rollStatus(r.meters, Boolean(open));
                  const used = usedByRoll.get(r.id) ?? [];
                  return (
                    <tr key={r.id} data-roll={r.id} data-roll-status={status}>
                      <td className="px-3 py-2">
                        {r.lot_code}
                        {(r.color || r.notes) && <span className="block text-xs text-tinta-suave">{[r.color, r.notes].filter(Boolean).join(" · ")}</span>}
                      </td>
                      <td className="px-3 py-2 tabular-nums">{formatCm(r.width_mm)} cm</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatRollMeters(r.meters)}
                        <span className="block text-xs text-tinta-suave">de {formatRollMeters(r.initial_meters)}</span>
                      </td>
                      <td className="px-3 py-2">
                        {open?.order_id ? (
                          <Link href={`/painel/${orgId}/producao/${open.order_id}`} className={ui.link}>
                            Reservado · OP nº {open.order_number}
                          </Link>
                        ) : (
                          ROLL_STATUS_LABEL[status]
                        )}
                        {used.length > 0 && (
                          <span className="block text-xs text-tinta-suave">
                            {used.map((u) => `OP nº ${u.order}: ${formatRollMeters(u.meters)} em ${formatDay(u.on)}`).join(" · ")}
                          </span>
                        )}
                      </td>
                      {canStock && (
                        <td className="px-3 py-2 text-right">
                          <RollRowActions orgId={orgId} fabricId={fabric.id} rollId={r.id} meters={Number(r.meters)} reserved={Boolean(open)} />
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {canStock ? (
          <NewRollForm orgId={orgId} fabricId={fabric.id} fabricWidthMm={fabric.width_mm} lastLot={lastLot} />
        ) : (
          !planAllows(plan, "producao") && <p className={ui.muted}>O estoque de rolos é do plano Confecção.</p>
        )}
      </section>
    </div>
  );
}
