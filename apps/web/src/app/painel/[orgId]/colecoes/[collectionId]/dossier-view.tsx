import Link from "next/link";
import { ui } from "@/components/ui";
import {
  activeProducts,
  buildCollectionDossier,
  PRODUCT_MIX_LABEL,
  PRODUCT_MIX_TIERS,
  PRODUCT_STATUS_LABEL,
  PRODUCT_STATUSES,
  SKETCH_BOARD_DECISION_LABEL,
  SOURCING_MODE_LABEL,
  type CollectionDossierProductInput,
  type CollectionMixTarget,
} from "@/lib/collection";
import { HIDDEN_VALUE } from "@/lib/member-access";
import { formatMoney } from "@/lib/money";

/**
 * Etapa 10 / Gate 5 · Dossiê da Coleção (memória técnica e avaliação de fechamento).
 * Consolida funil da banca de croquis, divisão Insourcing vs. Outsourcing,
 * pirâmide de mix planejada vs. realizada, aderência ao teto de custo,
 * peças-piloto lacradas e modelos carryover (reedições).
 */
export function CollectionDossierView({
  orgId,
  collectionName,
  season,
  products,
  mixTarget,
  costCeilingCents,
  valuesHidden,
}: {
  orgId: string;
  collectionName: string;
  season: string | null;
  products: CollectionDossierProductInput[];
  mixTarget: CollectionMixTarget;
  costCeilingCents: number | null;
  /** Sem "Ver valores": os produtos vêm sem preço, teto e custo, e o quadro de custo diz que é oculto. */
  valuesHidden: boolean;
}) {
  const d = buildCollectionDossier(products, mixTarget, costCeilingCents);
  const carryovers = activeProducts(products).filter((p) => p.reissued_from_product_id !== null);

  return (
    <div className="space-y-6" data-section="dossie-colecao">
      <section className={`${ui.card} space-y-4`} aria-labelledby="dossie-heading">
        <div>
          <h2 id="dossie-heading" className={ui.h2}>
            Dossiê técnico e comercial da coleção
          </h2>
          <p className="mt-1 text-xs text-tinta-suave">
            Fechamento executivo de {collectionName}
            {season ? ` (${season})` : ""}: banca de croquis, produção própria × compra pronta, pilotos lacradas, teto de custo e modelos reeditados.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4" data-dossier-kpis>
          <div className="rounded-lg border border-tinta/15 bg-papel/50 p-3">
            <p className="text-xs text-tinta-suave">Modelos ativos (banca)</p>
            <p className="mt-1 font-display text-2xl font-semibold text-tinta">
              {d.activeProducts} <span className="text-sm font-normal text-tinta-suave">/ {d.totalProducts}</span>
            </p>
            <p className="mt-0.5 text-[11px] text-tinta-suave">
              {d.sketchBoard.aprovado} aprovados · {d.sketchBoard.pendente} pendentes · {d.sketchBoard.descartado} descartados
            </p>
          </div>

          <div className="rounded-lg border border-tinta/15 bg-papel/50 p-3">
            <p className="text-xs text-tinta-suave">Produção própria × compra pronta</p>
            <p className="mt-1 font-display text-2xl font-semibold text-tinta">
              {d.sourcing.propria} <span className="text-sm font-normal text-tinta-suave">própria</span> · {d.sourcing.private_label}{" "}
              <span className="text-sm font-normal text-tinta-suave">compra pronta</span>
            </p>
            <p className="mt-0.5 text-[11px] text-tinta-suave">
              {SOURCING_MODE_LABEL.propria}: {d.sourcing.propria} · {SOURCING_MODE_LABEL.private_label}: {d.sourcing.private_label}
            </p>
          </div>

          <div className="rounded-lg border border-tinta/15 bg-papel/50 p-3">
            <p className="text-xs text-tinta-suave">Pilotos lacradas</p>
            <p className="mt-1 font-display text-2xl font-semibold text-tinta">
              {d.sealedCount} <span className="text-sm font-normal text-tinta-suave">/ {d.activeProducts}</span>
            </p>
            <p className="mt-0.5 text-[11px] text-tinta-suave">
              {d.statusCounts.producao} em produção · {d.carryoverCount} reedição(ões) carryover
            </p>
          </div>

          {valuesHidden ? (
            <div className="rounded-lg border border-tinta/15 bg-papel/50 p-3" data-value-hidden>
              <p className="text-xs text-tinta-suave">Custo industrial médio × preço-alvo médio</p>
              <p className="mt-1 text-sm text-tinta-suave">{HIDDEN_VALUE}.</p>
            </div>
          ) : (
            <div className="rounded-lg border border-tinta/15 bg-papel/50 p-3">
              <p className="text-xs text-tinta-suave">Custo industrial médio × preço-alvo médio</p>
              <p className="mt-1 font-mono text-base font-semibold text-tinta">
                {d.avgIndustrialCostCents != null ? formatMoney(d.avgIndustrialCostCents) : "—"}{" "}
                <span className="text-xs font-normal text-tinta-suave">
                  / alvo {d.avgTargetPriceCents != null ? formatMoney(d.avgTargetPriceCents) : "—"}
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-tinta-suave" data-dossier-priced>
                {d.priced.count} de {d.priced.of} {d.priced.of === 1 ? "produto" : "produtos"} com custo completo e alvo
              </p>
              {d.priced.missing.length > 0 && (
                <ul className="mt-1 space-y-0.5 text-[11px] text-tinta-suave" data-dossier-missing-price>
                  {d.priced.missing.map((p) => (
                    <li key={p.id}>
                      <Link href={`/painel/${orgId}/produtos/${p.id}?aba=materiais`} className={ui.link}>
                        {p.reference ? `${p.reference} · ` : ""}
                        {p.name}
                      </Link>
                      : {p.lacks.join(", ")}
                    </li>
                  ))}
                </ul>
              )}
              {d.priced.missing.some((p) => p.costToFill) && (
                <p className="mt-1 text-[11px] text-tinta-suave" data-dossier-cost-hint>
                  O custo vem da última ficha: lance o que falta em Materiais e gere uma ficha nova.
                </p>
              )}
              {d.ceiling.of > 0 && (
                <p className="mt-1 text-[11px] text-tinta-suave" data-dossier-ceiling>
                  {costCeilingCents != null ? `Teto da coleção ${formatMoney(costCeilingCents)}: ` : "Teto por produto: "}
                  {[
                    `${d.ceiling.within} de ${d.ceiling.of} dentro`,
                    d.overCeilingCount > 0 && `${d.overCeilingCount} acima`,
                    d.ceiling.unknown > 0 && `${d.ceiling.unknown} sem custo completo`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-tinta/15 bg-papel/40 p-3.5 space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-tinta-suave">
              Pirâmide de mix dos modelos ativos ({d.mix.totalClassified} classificados)
            </h3>
            <ul className="space-y-1.5 text-xs">
              {PRODUCT_MIX_TIERS.map((tier) => {
                const row = d.mix.byTier[tier];
                return (
                  <li key={tier} className="flex items-center justify-between">
                    <span className="font-medium text-tinta">{PRODUCT_MIX_LABEL[tier]}</span>
                    <span className="font-mono text-tinta-suave">
                      {row.count} pç(s) · real <strong>{row.actualPct}%</strong>
                      {row.targetPct != null ? ` (meta ${row.targetPct}%)` : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="rounded-lg border border-tinta/15 bg-papel/40 p-3.5 space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-tinta-suave">Andamento por estágio do PDP</h3>
            <ul className="space-y-1.5 text-xs">
              {PRODUCT_STATUSES.map((st) => (
                <li key={st} className="flex items-center justify-between">
                  <span className="font-medium text-tinta">{PRODUCT_STATUS_LABEL[st]}</span>
                  <span className="font-mono text-tinta-suave">{d.statusCounts[st]} modelo(s)</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {carryovers.length > 0 && (
          <div className="rounded-lg border border-tinta/15 bg-papel/40 p-3.5 space-y-2" data-dossier-carryovers>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-tinta-suave">
              Memória de modelos reeditados (Carryover · {carryovers.length})
            </h3>
            <ul className="divide-y divide-tinta/10 text-xs">
              {carryovers.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <Link href={`/painel/${orgId}/produtos/${p.id}`} className="font-medium text-tinta hover:underline">
                    {p.reference ? `${p.reference} · ` : ""}
                    {p.name}
                  </Link>
                  <span className="font-mono text-tinta-suave">
                    {PRODUCT_STATUS_LABEL[p.status]} · {SKETCH_BOARD_DECISION_LABEL[p.sketch_board_decision]}
                    {p.sealed_at ? " · Piloto lacrada" : " · Aguardando lacre"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
