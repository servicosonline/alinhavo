"use client";

import { useActionState, useEffect } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { answerConsent } from "./actions";

/** Volta ao aplicativo. O endereço vem do Supabase e pode ser de um programa (cursor://…), que o Next não abre. */
export function GoTo({ url }: { url: string }) {
  useEffect(() => window.location.replace(url), [url]);
  return (
    <p role="status" className="text-sm">
      Voltando para a sua IA… Se nada acontecer,{" "}
      <a href={url} className={ui.link}>
        abra por aqui
      </a>
      .
    </p>
  );
}

export function ConsentForm({ authorizationId, version }: { authorizationId: string; version: number }) {
  const [state, action, pending] = useActionState(answerConsent.bind(null, authorizationId, version), undefined);
  if (state?.goTo) return <GoTo url={state.goTo} />;
  return (
    <ActionForm action={action} state={undefined} pending={pending} className="space-y-3">
      <div className="flex flex-wrap gap-3">
        <SubmitButton name="decisao" value="permitir" pendingText="Aguarde…">
          Permitir
        </SubmitButton>
        <SubmitButton name="decisao" value="cancelar" variant="ghost" pendingText="Aguarde…">
          Cancelar
        </SubmitButton>
      </div>
      {state?.error && (
        <p className={ui.error} role="alert">
          {state.error}
        </p>
      )}
    </ActionForm>
  );
}
