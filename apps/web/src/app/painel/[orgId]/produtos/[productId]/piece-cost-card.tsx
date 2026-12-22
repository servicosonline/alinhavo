import { ui } from "@/components/ui";
import { costCeilingExcessCents } from "@/lib/collection";
import { formatMoney } from "@/lib/money";
import { marginOnTarget, type PieceCost } from "@/lib/piece-cost";

/** Custo da peça no topo da aba Materiais (Fase 11.10). */
export function PieceCostCard({
  cost,
  targetPriceCents,
  productCeilingCents,
  collectionCeilingCents,
}: {
  cost: PieceCost;
  targetPriceCents: number | null;
  productCeilingCents: number | null;
  collectionCeilingCents: number | null;
}) {
  // Parcial que já passa do teto também avisa: o custo só pode subir.
  const excess = costCeilingExcessCents(cost.totalCents, productCeilingCents, collectionCeilingCents);
  const margin = cost.complete ? marginOnTarget(cost.totalCents, targetPriceCents) : null;
  return (
    <section className={`${ui.card} space-y-3`} aria-labelledby="custo-da-peca" data-section="custo-da-peca">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="custo-da-peca" className={ui.h2}>
          Custo da peça
        </h2>
        <p className="text-2xl font-semibold tabular-nums" data-piece-cost-total>
          {formatMoney(cost.totalCents)}
          {!cost.complete && <span className="ml-1 text-sm font-normal text-tinta-suave">parcial</span>}
        </p>
      </div>
      <dl className="divide-y divide-tinta/10 text-sm">
        {cost.lines.map((l) => (
          <div key={l.key} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5" data-cost-line={l.key}>
            <dt>
              {l.label}
              {l.note && <span className="text-xs text-tinta-suave"> · {l.note}</span>}
            </dt>
            <dd className="tabular-nums">{l.cents == null ? <span className="text-tinta-suave">a definir</span> : formatMoney(l.cents)}</dd>
          </div>
        ))}
      </dl>
      {cost.check && (
        <p className="text-xs text-tinta-suave" data-piece-cost-check>
          Para conferir: {cost.check}. Não entra na conta.
        </p>
      )}
      {cost.outdatedPack && (
        <p className="text-xs text-tinta-suave" data-piece-cost-pack>
          A ficha nº {cost.outdatedPack.number} diz {formatMoney(cost.outdatedPack.totalCents)}: algo mudou depois dela. Gere outra para a ficha ficar com este custo.
        </p>
      )}
      {cost.missing.length > 0 && (
        <p className="text-xs text-tinta-suave" data-piece-cost-missing>
          Para fechar o custo, falta: {cost.missing.join("; ")}.
        </p>
      )}
      {excess && (
        <p className={`${ui.error} text-xs`} role="status" data-piece-cost-ceiling>
          {cost.complete ? "Passou" : "Ainda parcial, o custo já passou"} {formatMoney(excess.excessCents)} do teto de custo ({formatMoney(excess.ceilingCents)}).
        </p>
      )}
      {margin && (
        <p className="text-xs text-tinta-suave" data-piece-cost-margin>
          Preço-alvo {formatMoney(targetPriceCents!)}: sobra {String(margin.pct).replace(".", ",")}% do preço (markup{" "}
          {String(margin.markup).replace(".", ",")}).
        </p>
      )}
      <p className="text-xs text-tinta-suave">
        Estimativa no tamanho-base, com o que está cadastrado agora. A ficha técnica usa a mesma conta e grava o custo de cada tamanho.
      </p>
    </section>
  );
}
