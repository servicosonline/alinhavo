"use client";

import { useActionState } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { updateOrder, updateOrderLaundry, updateOrderMarker } from "./actions";

function Feedback({ state }: { state: { error?: string; ok?: string } | undefined }) {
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

export type OrderMarkerOption = { id: string; label: string; disabled: boolean };

/** Trocar o risco da OP (Fase 13.5). O que não cabe nos rolos já reservados vem desligado. */
export function OrderMarkerForm({
  orgId,
  orderId,
  markerId,
  options,
}: {
  orgId: string;
  orderId: string;
  markerId: string | null;
  options: OrderMarkerOption[];
}) {
  const [state, action, pending] = useActionState(updateOrderMarker.bind(null, orgId, orderId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="space-y-2" data-form="risco-da-op">
      <div className="flex flex-wrap items-end gap-2">
        <label className="block min-w-60 flex-1">
          <span className={ui.label}>Risco da OP</span>
          <select name="markerId" defaultValue={markerId ?? ""} key={markerId ?? ""} className={ui.input}>
            {options.map((o) => (
              <option key={o.id} value={o.id} disabled={o.disabled}>
                {o.label}
              </option>
            ))}
            <option value="">Sem risco</option>
          </select>
        </label>
        <SubmitButton variant="ghost" pendingText="Trocando…">
          Trocar o risco
        </SubmitButton>
      </div>
      <Feedback state={state} />
    </ActionForm>
  );
}

/** Lavanderia da OP (Fase 13.9). Dá para preencher antes de a peça sair. */
export function OrderLaundryForm({
  orgId,
  orderId,
  name,
  sentOn,
  dueOn,
}: {
  orgId: string;
  orderId: string;
  name: string | null;
  sentOn: string | null;
  dueOn: string | null;
}) {
  const [state, action, pending] = useActionState(updateOrderLaundry.bind(null, orgId, orderId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="grid gap-3 sm:grid-cols-4" data-form="lavanderia-op">
      <label className="block sm:col-span-2">
        <span className={ui.label}>Lavanderia</span>
        <input name="laundryName" maxLength={120} defaultValue={name ?? ""} placeholder="Nome da lavanderia" className={ui.input} />
      </label>
      <label className="block">
        <span className={ui.label}>Saída</span>
        {/* A chave traz a data que o banco preenche (ou apaga) quando a etapa muda. */}
        <input name="laundrySentOn" type="date" key={sentOn ?? ""} defaultValue={sentOn ?? ""} className={ui.input} />
      </label>
      <label className="block">
        <span className={ui.label}>Retorno previsto</span>
        <input name="laundryDueOn" type="date" defaultValue={dueOn ?? ""} className={ui.input} />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-4">
        <Feedback state={state} />
        <SubmitButton variant="ghost" pendingText="Salvando…">
          Salvar a lavanderia
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

/** Entrega e observação da OP. */
export function OrderEditForm({ orgId, orderId, dueOn, notes }: { orgId: string; orderId: string; dueOn: string | null; notes: string | null }) {
  const [state, action, pending] = useActionState(updateOrder.bind(null, orgId, orderId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="grid gap-3 sm:grid-cols-4" data-form="editar-op">
      <label className="block">
        <span className={ui.label}>Entrega</span>
        <input name="dueOn" type="date" defaultValue={dueOn ?? ""} className={ui.input} />
      </label>
      <label className="block sm:col-span-2">
        <span className={ui.label}>Observação</span>
        <input name="notes" maxLength={600} defaultValue={notes ?? ""} className={ui.input} />
      </label>
      <div className="flex items-end justify-end gap-2">
        <SubmitButton variant="ghost" pendingText="Salvando…">
          Salvar
        </SubmitButton>
      </div>
      <div className="sm:col-span-4">
        <Feedback state={state} />
      </div>
    </ActionForm>
  );
}
