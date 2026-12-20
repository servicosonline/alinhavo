"use client";

import type { ReturnBySize } from "@alinhavo/export/subcontract-pdf";
import { useActionState } from "react";
import { ActionForm } from "@/components/action-form";
import { LotReturnFields } from "@/components/lot-return-fields";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import type { ReturnTotals } from "@/lib/lot-return";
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

/** "Informar retorno": totais até agora de 1ª, 2ª e extravio, por tamanho. */
export function ReturnForm({
  token,
  lotId,
  limits,
  received,
  bySize,
  totals,
}: {
  token: string;
  lotId: string;
  limits: Record<string, number>;
  received: boolean;
  bySize: ReturnBySize | null;
  totals: ReturnTotals | null;
}) {
  const [state, action, pending] = useActionState(reportReturn.bind(null, token, lotId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="space-y-3" data-form="informar-retorno">
      <p className="text-sm text-tinta-suave">Quantas peças de cada tamanho voltaram até agora, no total desta remessa.</p>
      <LotReturnFields limits={limits} received={received} bySize={bySize} totals={totals} big />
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
