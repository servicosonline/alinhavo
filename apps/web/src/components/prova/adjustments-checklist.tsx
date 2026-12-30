import type { FittingAdjustmentsState } from "@/components/editor/use-fitting-adjustments";
import { adjustmentVersionText } from "@/lib/fitting-adjustments";
import { fittingItemText } from "@/lib/fitting-requests";

/** Os ajustes da prova na barra "Salvar como versão" da Prova 3D: marcar o que a versão resolve. */
export function AdjustmentsChecklist({ items, failed, patternId, version, marked, toggle }: FittingAdjustmentsState) {
  if (failed) return <p className="text-linha">Não deu para ler os ajustes da prova. Recarregue a página antes de marcar.</p>;
  if (items.length === 0) return null;
  return (
    <fieldset data-fitting-adjustments>
      <legend className="font-medium">Ajustes da prova: o que esta versão resolve?</legend>
      <ul className="max-h-48 overflow-y-auto">
        {items.map((i) => {
          const old = adjustmentVersionText(i, patternId, version);
          return (
            <li key={i.id}>
              <label className="flex min-h-9 items-start gap-2 py-1">
                <input type="checkbox" className="mt-0.5" checked={marked.has(i.id)} onChange={() => toggle(i.id)} data-adjustment-done />
                <span className="wrap-anywhere">
                  {fittingItemText(i)}
                  {i.note && <span className="block text-tinta-suave">“{i.note}”</span>}
                  {old && <span className={`block ${old.stale ? "text-linha" : "text-tinta-suave"}`}>{old.text}</span>}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
