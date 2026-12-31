import {
  type CollectionMixTarget,
  PRODUCT_MIX_LABEL,
  PRODUCT_MIX_TIERS,
  type ProductMixTier,
  PRODUCT_STATUS_LABEL,
  PRODUCT_STATUSES,
  type ProductStatus,
  summarizeCollectionMix,
} from "@/lib/collection";
import { HIDDEN_VALUE } from "@/lib/member-access";
import { formatMoney } from "@/lib/money";

/** Cores do andamento por estágio, da ideia (clara) à produção (tinta). */
export const STATUS_BAR: Record<ProductStatus, string> = {
  ideia: "bg-tinta/15",
  modelagem: "bg-costura/60",
  prova: "bg-fita",
  aprovado: "bg-linha",
  producao: "bg-tinta",
};

/** Andamento da coleção: uma faixa por estágio, do tamanho da quantidade de produtos, e o texto. */
export function CollectionProgress({ statuses, className = "" }: { statuses: readonly ProductStatus[]; className?: string }) {
  const counts = PRODUCT_STATUSES.map((s) => [s, statuses.filter((x) => x === s).length] as const).filter(([, n]) => n > 0);
  return (
    <div className={className} data-progress>
      <div className="flex h-2 overflow-hidden rounded-full bg-papel-escuro" aria-hidden="true">
        {counts.map(([s, n]) => (
          <span key={s} className={STATUS_BAR[s]} style={{ width: `${(n / statuses.length) * 100}%` }} />
        ))}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-tinta-suave">
        {statuses.length === 0
          ? "Nenhum produto ainda"
          : counts.map(([s, n]) => (
              <span key={s} className="inline-flex items-center gap-1.5">
                <span className={`size-2 rounded-full ${STATUS_BAR[s]}`} aria-hidden="true" />
                {n} {PRODUCT_STATUS_LABEL[s].toLowerCase()}
              </span>
            ))}
      </p>
    </div>
  );
}

/** Pirâmide de mix da coleção (realizado vs. meta) e teto de custo. */
export function CollectionMixBar({
  tiers,
  target,
  costCeilingCents,
  overCeilingCount,
  valuesHidden,
}: {
  tiers: readonly (ProductMixTier | null)[];
  target: CollectionMixTarget;
  costCeilingCents: number | null;
  overCeilingCount: number;
  valuesHidden: boolean;
}) {
  const summary = summarizeCollectionMix(tiers, target);
  const hasTarget = target.basicPct != null && target.elaboratePct != null && target.fashionPct != null;
  if (!hasTarget && summary.totalClassified === 0 && costCeilingCents == null && !valuesHidden) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-lg border border-tinta/10 bg-papel px-3.5 py-2.5 text-xs" data-collection-mix>
      <span className="font-medium text-tinta">Mix da coleção:</span>
      {PRODUCT_MIX_TIERS.map((t) => {
        const b = summary.byTier[t];
        return (
          <span key={t} className="text-tinta-suave" data-mix-tier={t}>
            <b className="text-tinta">{PRODUCT_MIX_LABEL[t]}</b>: {b.count} ({b.actualPct}%{b.targetPct != null ? ` · meta ${b.targetPct}%` : ""})
          </span>
        );
      })}
      {summary.unclassified > 0 && (
        <span className="text-tinta-suave">{summary.unclassified} sem categoria</span>
      )}
      {valuesHidden && (
        <span className="text-tinta-suave" data-value-hidden>
          Teto e preço-alvo: {HIDDEN_VALUE.toLowerCase()}
        </span>
      )}
      {costCeilingCents != null && (
        <span className="font-mono text-tinta-suave" data-collection-ceiling>
          teto {formatMoney(costCeilingCents)}/peça
        </span>
      )}
      {overCeilingCount > 0 && (
        <span className="rounded bg-linha/10 px-2 py-0.5 font-medium text-linha" data-over-ceiling-count={overCeilingCount}>
          {overCeilingCount} {overCeilingCount === 1 ? "produto acima do teto" : "produtos acima do teto"}
        </span>
      )}
    </div>
  );
}
