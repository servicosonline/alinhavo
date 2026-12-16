"use client";

import { useActionState } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { confirmReceipt, reportReturn } from "./actions";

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

/** "Confirmar recebimento": já vem com o enviado; a facção muda só o tamanho que veio diferente. */
export function ReceiptForm({ token, lotId, sent, received }: { token: string; lotId: string; sent: Record<string, number>; received: Record<string, number> | null }) {
  const [state, action, pending] = useActionState(confirmReceipt.bind(null, token, lotId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="space-y-3" data-form="confirmar-recebimento">
      <p className="text-sm text-tinta-suave">Conte o pacote. Se algum tamanho veio diferente, troque o número.</p>
      <div className="grid grid-cols-3 gap-2">
        {Object.entries(sent).map(([s, n]) => (
          <label key={s} className="block">
            <span className="text-xs text-tinta-suave">
              {s} (enviado {n})
            </span>
            <input name={`qty_${s}`} type="number" inputMode="numeric" min={0} max={100000} defaultValue={received?.[s] ?? n} className={`${ui.input} text-lg`} />
          </label>
        ))}
      </div>
      <label className="block">
        <span className={ui.label}>Observação (opcional)</span>
        <input name="notes" maxLength={600} placeholder="Ex.: faltou um pacote de M" className={ui.input} />
      </label>
      <Feedback state={state} />
      <SubmitButton block pendingText="Enviando…">
        Confirmar recebimento
      </SubmitButton>
    </ActionForm>
  );
}

/** "Informar retorno": totais até agora de 1ª, 2ª e extravio. */
export function ReturnForm({ token, lotId, current }: { token: string; lotId: string; current: { first: number; second: number; lost: number } | null }) {
  const [state, action, pending] = useActionState(reportReturn.bind(null, token, lotId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="space-y-3" data-form="informar-retorno">
      <p className="text-sm text-tinta-suave">Quantas peças voltaram até agora, no total desta remessa.</p>
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ["first", "1ª escolha", current?.first],
            ["second", "2ª escolha", current?.second],
            ["lost", "Extravio", current?.lost],
          ] as const
        ).map(([name, label, value]) => (
          <label key={name} className="block">
            <span className="text-xs text-tinta-suave">{label}</span>
            <input name={name} type="number" inputMode="numeric" min={0} max={1000000} defaultValue={value ?? 0} className={`${ui.input} text-lg`} />
          </label>
        ))}
      </div>
      <label className="block">
        <span className={ui.label}>Observação (opcional)</span>
        <input name="notes" maxLength={600} placeholder="Ex.: 2 com mancha de óleo" className={ui.input} />
      </label>
      <Feedback state={state} />
      <SubmitButton block pendingText="Enviando…">
        Informar retorno
      </SubmitButton>
    </ActionForm>
  );
}
