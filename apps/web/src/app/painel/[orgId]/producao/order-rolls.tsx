"use client";

import { useActionState } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ui, type FormState } from "@/components/ui";
import { formatRollMeters, rollFits, rollLabel, type RollLike } from "@/lib/fabric-rolls";
import { OVERRIDE_REASON_MAX, OVERRIDE_REASON_MIN } from "@/lib/override-reason";
import { formatCm } from "@/lib/units";
import { confirmRollUsage, reserveRoll } from "./actions";

function Feedback({ state }: { state: FormState }) {
  if (state?.error)
    return (
      <p className={`${ui.error} text-sm`} role="alert">
        {state.error}
      </p>
    );
  if (state?.ok)
    return (
      <p className={`${ui.success} text-sm`} role="status">
        {state.ok}
      </p>
    );
  return null;
}

/**
 * Reservar um rolo livre do tecido do produto (do mais estreito ao mais largo). O que não comporta o risco
 * aparece desligado, com o porquê (Fase 13.5); quem trava é o banco.
 */
export function ReserveRollForm({
  orgId,
  orderId,
  rolls,
  requiredMm,
}: {
  orgId: string;
  orderId: string;
  rolls: RollLike[];
  /** A largura que o risco da OP ocupa; nulo sem risco (`requiredWidthMm`). */
  requiredMm: number | null;
}) {
  const first = rolls.find((r) => rollFits(r, requiredMm));
  const [state, action, pending] = useActionState(reserveRoll.bind(null, orgId, orderId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="space-y-2" data-form="reservar-rolo">
      <div className="flex flex-wrap items-end gap-2">
        <label className="block min-w-60 flex-1">
          <span className={ui.label}>Rolo livre</span>
          <select name="rollId" className={ui.input} defaultValue={first?.id ?? ""} key={`${requiredMm}-${first?.id}`}>
            {!first && (
              <option value="" disabled>
                Nenhum rolo livre comporta o risco
              </option>
            )}
            {rolls.map((r) => (
              <option key={r.id} value={r.id} disabled={!rollFits(r, requiredMm)}>
                {rollLabel(r)}
                {!rollFits(r, requiredMm) && ` · não cabe: o risco ocupa ${formatCm(requiredMm!)} cm`}
              </option>
            ))}
          </select>
        </label>
        {first && (
          <SubmitButton variant="ghost" pendingText="Reservando…">
            Reservar na OP
          </SubmitButton>
        )}
      </div>
      <Feedback state={state} />
    </ActionForm>
  );
}

export type OpenReservation = { id: string; roll: RollLike };

/**
 * A baixa: os metros usados de cada rolo reservado. Na etapa de corte, o botão principal confirma e
 * passa a OP para a etapa seguinte; nunca há baixa sem estes números.
 */
export function ConfirmRollUsageForm({
  orgId,
  orderId,
  reservations,
  requiredMm,
  nextStage,
}: {
  orgId: string;
  orderId: string;
  reservations: OpenReservation[];
  /** A largura que o risco da OP ocupa: rolo mais estreito pede o motivo (Fase 13.5). */
  requiredMm: number | null;
  /** Na etapa de corte: a etapa seguinte e o nome dela. */
  nextStage: { id: string; label: string } | null;
}) {
  const [state, action, pending] = useActionState(confirmRollUsage.bind(null, orgId, orderId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="space-y-3" data-form="confirmar-metros">
      <ul className="space-y-2">
        {reservations.map((r) => (
          <li key={r.id} className="flex flex-wrap items-end justify-between gap-2">
            <span className="text-sm">
              {rollLabel(r.roll)}
            </span>
            <label className="block">
              <span className={ui.label}>Metros usados</span>
              <input
                name={`used-${r.id}`}
                required
                inputMode="decimal"
                autoComplete="off"
                className={`${ui.input} w-28 tabular-nums`}
                aria-describedby={`tem-${r.id}`}
              />
              <span id={`tem-${r.id}`} className="sr-only">
                O rolo tem {formatRollMeters(r.roll.meters)}
              </span>
            </label>
            {!rollFits(r.roll, requiredMm) && (
              <label className="block w-full" data-narrow-roll-reason>
                <span className={ui.label}>
                  Motivo: este rolo tem {formatCm(r.roll.width_mm)} cm e o risco ocupa {formatCm(requiredMm!)} cm
                </span>
                <input
                  name={`reason-${r.id}`}
                  required
                  minLength={OVERRIDE_REASON_MIN}
                  maxLength={OVERRIDE_REASON_MAX}
                  autoComplete="off"
                  placeholder="Ex.: cortamos sem o tamanho G nesta folha"
                  className={ui.input}
                />
                <span className="mt-1 block text-xs text-tinta-suave">Fica no histórico da OP, com o seu nome e a data.</span>
              </label>
            )}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        {nextStage ? (
          <>
            <SubmitButton pendingText="Confirmando…" name="nextStage" value={nextStage.id}>
              Confirmar os metros e passar para {nextStage.label}
            </SubmitButton>
            <SubmitButton variant="ghost" pendingText="…">
              Só confirmar os metros
            </SubmitButton>
          </>
        ) : (
          <SubmitButton pendingText="Confirmando…">Confirmar os metros usados</SubmitButton>
        )}
      </div>
      <Feedback state={state} />
    </ActionForm>
  );
}
