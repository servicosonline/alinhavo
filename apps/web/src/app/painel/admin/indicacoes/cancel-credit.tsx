"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { cancelReferralCredit } from "./actions";

/** Cancelar um desconto: abre o motivo antes, porque não dá para desfazer. */
export function CancelCredit({ id, who }: { id: string; who: string }) {
  const [state, action] = useActionState(cancelReferralCredit, undefined);
  return (
    <details data-cancel-credit>
      <summary className="cursor-pointer text-sm underline">Cancelar</summary>
      <form action={action} className="mt-2 space-y-2">
        <input type="hidden" name="id" value={id} />
        <label className="block text-sm">
          <span className={ui.label}>Motivo</span>
          <input name="reason" required minLength={3} maxLength={200} className={ui.input} />
        </label>
        <p className="text-xs text-tinta-suave">{who} perde o que ainda não usou. Não dá para desfazer.</p>
        <SubmitButton pendingText="Cancelando…">Cancelar o desconto</SubmitButton>
        {state?.error && (
          <p className={ui.error} role="alert">
            {state.error}
          </p>
        )}
      </form>
    </details>
  );
}
