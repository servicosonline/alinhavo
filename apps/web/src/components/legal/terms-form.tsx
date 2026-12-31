"use client";

import { useActionState } from "react";
import { signOut } from "@/app/entrar/actions";
import { acceptTerms } from "@/app/painel/termos-actions";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { LegalNames } from "./legal-links";

/** `version` é a que a pessoa viu: se outra entrar no ar com a tela aberta, o servidor pede para ler de novo. */
export function TermsForm({ version, email }: { version: string; email: string }) {
  const [state, action] = useActionState(acceptTerms, undefined);
  return (
    <div className="space-y-4">
      <form action={action} className="space-y-4" data-form="termos">
        <input type="hidden" name="version" value={version} />
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="accept" value="1" required className="mt-0.5 size-4 shrink-0 accent-tinta" />
          <span>
            Aceito os <LegalNames joiner="e confirmo que li a" />.
          </span>
        </label>
        {state?.error && (
          <p className={ui.error} role="alert">
            {state.error}
          </p>
        )}
        <SubmitButton block pendingText="Guardando…">
          Aceitar e continuar
        </SubmitButton>
      </form>
      <form action={signOut} className="text-center text-xs text-tinta-suave">
        Você entrou com {email}.{" "}
        <button type="submit" className="underline hover:text-tinta">
          Sair
        </button>
      </form>
    </div>
  );
}
