"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { ActionForm } from "@/components/action-form";
import { LegalNotice } from "@/components/legal/legal-links";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { MIN_PASSWORD } from "@/lib/password-auth";
import { joinWithInvite } from "./actions";

/** Quem chega pelo convite sem estar logado: o e-mail já vem pronto, falta só a senha. */
export function JoinForm({ token, email, hasAccount }: { token: string; email: string; hasAccount: boolean }) {
  const [state, action, pending] = useActionState(joinWithInvite.bind(null, token), undefined);
  const [show, setShow] = useState(false);
  const type = show ? "text" : "password";

  if (state?.ok) {
    return (
      <p className={ui.success} role="status">
        {state.ok}
      </p>
    );
  }

  return (
    <ActionForm action={action} state={state} pending={pending} className="space-y-4">
      <div>
        <label htmlFor="email" className={ui.label}>
          E-mail
        </label>
        <input id="email" type="email" autoComplete="username" readOnly value={email} className={`${ui.input} bg-papel`} />
      </div>
      <div>
        <div className="flex items-baseline justify-between">
          <label htmlFor="password" className={ui.label}>
            {hasAccount ? "Sua senha" : "Escolha uma senha"}
          </label>
          <button type="button" className="text-xs text-tinta-suave underline hover:text-tinta" onClick={() => setShow((s) => !s)} aria-pressed={show}>
            {show ? "Esconder" : "Mostrar"}
          </button>
        </div>
        <input
          id="password"
          name="password"
          type={type}
          autoComplete={hasAccount ? "current-password" : "new-password"}
          required
          minLength={hasAccount ? undefined : MIN_PASSWORD}
          className={ui.input}
          aria-describedby={hasAccount ? undefined : "senha-dica"}
        />
        {!hasAccount && (
          <p id="senha-dica" className="mt-1 text-xs text-tinta-suave">
            Pelo menos {MIN_PASSWORD} caracteres.
          </p>
        )}
      </div>
      {!hasAccount && (
        <div>
          <label htmlFor="confirm" className={ui.label}>
            Repita a senha
          </label>
          <input id="confirm" name="confirm" type={type} autoComplete="new-password" required className={ui.input} />
        </div>
      )}
      {state?.error && (
        <p className={ui.error} role="alert">
          {state.error}
        </p>
      )}
      <SubmitButton block variant="accent" pendingText="Entrando na equipe…">
        {hasAccount ? "Entrar e aceitar o convite" : "Criar senha e entrar na equipe"}
      </SubmitButton>
      {!hasAccount && <LegalNotice />}
      {hasAccount && (
        <p className="text-center text-xs text-tinta-suave">
          <Link href={`/entrar?next=${encodeURIComponent(`/convite/${token}`)}`} className="underline hover:text-tinta">
            Esqueci a senha ou prefiro um link por e-mail
          </Link>
        </p>
      )}
    </ActionForm>
  );
}
