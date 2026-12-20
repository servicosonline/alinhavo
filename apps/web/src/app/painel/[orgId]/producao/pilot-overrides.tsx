import { ui } from "@/components/ui";
import { formatDay, todayInBrazil } from "@/lib/collection";
import { readPilotOverride } from "@/lib/production";
import type { ProcessOverrideRow } from "@/lib/supabase/database.types";

type Override = Pick<ProcessOverrideRow, "id" | "kind" | "reason" | "details" | "created_by" | "created_at">;

/** Quem produziu sem a piloto lacrada, quando e por quê (Fase 13.4), na aba Produção do produto e na OP. */
export function PilotOverrides({ overrides, names }: { overrides: Override[]; names: Record<string, string> }) {
  if (overrides.length === 0) return null;
  return (
    <section className={`${ui.card} space-y-2`} aria-labelledby="sem-piloto" data-section="sem-piloto">
      <h2 id="sem-piloto" className={ui.eyebrow}>
        Produção sem a piloto lacrada
      </h2>
      <ul className="divide-y divide-tinta/10 text-sm">
        {overrides.map((o) => {
          const { orderNumber, alsoMissing } = readPilotOverride(o.details);
          return (
            <li key={o.id} className="space-y-0.5 py-2" data-pilot-override={o.kind}>
              <p className="flex flex-wrap items-baseline justify-between gap-2">
                <strong className="font-medium">{o.kind === "op_sem_piloto" ? `OP nº ${orderNumber ?? ""} criada` : "Produto mandado para Produção"}</strong>
                <span className="text-xs text-tinta-suave">
                  {(o.created_by && names[o.created_by]) || "Equipe"} · {formatDay(todayInBrazil(new Date(o.created_at)))}
                </span>
              </p>
              <p>Motivo: {o.reason}</p>
              {alsoMissing.length > 0 && <p className="text-xs text-tinta-suave">Na hora também faltava: {alsoMissing.join(", ")}.</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
