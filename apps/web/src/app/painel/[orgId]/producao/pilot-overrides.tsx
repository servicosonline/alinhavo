import { ui } from "@/components/ui";
import { formatDay, todayInBrazil } from "@/lib/collection";
import { formatRollMeters, readNarrowRollOverride } from "@/lib/fabric-rolls";
import { readPilotOverride } from "@/lib/production";
import type { ProcessOverrideRow } from "@/lib/supabase/database.types";
import { formatCm } from "@/lib/units";

type Override = Pick<ProcessOverrideRow, "id" | "kind" | "reason" | "details" | "created_by" | "created_at">;

function Who({ override: o, names }: { override: Override; names: Record<string, string> }) {
  return (
    <span className="text-xs text-tinta-suave">
      {(o.created_by && names[o.created_by]) || "Equipe"} · {formatDay(todayInBrazil(new Date(o.created_at)))}
    </span>
  );
}

/** Quem produziu sem a piloto lacrada, quando e por quê (Fase 13.4), na aba Produção do produto e na OP. */
export function PilotOverrides({ overrides: all, names }: { overrides: Override[]; names: Record<string, string> }) {
  const overrides = all.filter((o) => o.kind === "op_sem_piloto" || o.kind === "producao_sem_piloto");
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
                <Who override={o} names={names} />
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

/** Baixa de rolo mais estreito que o risco, com o motivo (Fase 13.5), na aba Produção do produto e na OP. */
export function NarrowRollOverrides({ overrides: all, names }: { overrides: Override[]; names: Record<string, string> }) {
  const overrides = all.filter((o) => o.kind === "rolo_estreito");
  if (overrides.length === 0) return null;
  return (
    <section className={`${ui.card} space-y-2`} aria-labelledby="rolo-estreito" data-section="rolo-estreito">
      <h2 id="rolo-estreito" className={ui.eyebrow}>
        Rolo mais estreito que o risco
      </h2>
      <ul className="divide-y divide-tinta/10 text-sm">
        {overrides.map((o) => {
          const d = readNarrowRollOverride(o.details);
          return (
            <li key={o.id} className="space-y-0.5 py-2" data-narrow-roll-override>
              <p className="flex flex-wrap items-baseline justify-between gap-2">
                <strong className="font-medium">
                  OP nº {d.orderNumber ?? ""} · rolo {d.lot ?? ""}
                  {d.meters != null && ` · ${formatRollMeters(d.meters)}`}
                </strong>
                <Who override={o} names={names} />
              </p>
              <p>Motivo: {o.reason}</p>
              {d.rollMm != null && d.requiredMm != null && (
                <p className="text-xs text-tinta-suave">
                  O rolo tinha {formatCm(d.rollMm)} cm úteis; o risco nº {d.markerNumber ?? ""} ocupa {formatCm(d.requiredMm)} cm.
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
