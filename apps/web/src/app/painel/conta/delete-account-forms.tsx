"use client";

import { useActionState, useId, useState } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { cancelAccountDeletion, requestAccountDeletion } from "./actions";

/** Abre a confirmação: a pessoa digita o e-mail da conta (quem entra pelo Google não tem senha). */
export function DeleteAccountForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState(requestAccountDeletion, undefined);
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!open) {
    return (
      <button type="button" className={ui.buttonGhost} onClick={() => setOpen(true)}>
        Quero excluir a minha conta
      </button>
    );
  }
  return (
    <ActionForm action={action} state={state} pending={pending} className="grid max-w-md gap-4">
      <div>
        <label htmlFor={`${id}-email`} className={ui.label}>
          Para confirmar, digite o e-mail da conta
        </label>
        <input id={`${id}-email`} name="email" type="email" required autoFocus autoComplete="off" placeholder={email} aria-describedby={`${id}-erro`} className={ui.input} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingText="Marcando…">Excluir em 7 dias</SubmitButton>
        <button type="button" className={ui.buttonGhost} onClick={() => setOpen(false)}>
          Manter a conta
        </button>
      </div>
      <p id={`${id}-erro`} role="alert" className={state?.error ? ui.error : "sr-only"}>
        {state?.error}
      </p>
    </ActionForm>
  );
}

export function CancelDeletionForm() {
  const [state, action, pending] = useActionState(cancelAccountDeletion, undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} className="space-y-3">
      <SubmitButton pendingText="Cancelando…">Desistir da exclusão</SubmitButton>
      {state?.error && (
        <p role="alert" className={ui.error}>
          {state.error}
        </p>
      )}
    </ActionForm>
  );
}
