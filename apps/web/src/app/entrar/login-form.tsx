"use client";

import { useActionState, useState } from "react";
import { LegalNotice } from "@/components/legal/legal-links";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { MIN_PASSWORD } from "@/lib/password-auth";
import { requestPasswordReset, signInWithEmail, signInWithGoogle, signInWithPassword, signUpWithPassword } from "./actions";

export type LoginMode = "entrar" | "criar" | "link" | "esqueci";

const TABS: { id: "entrar" | "criar"; name: string }[] = [
  { id: "entrar", name: "Entrar" },
  { id: "criar", name: "Criar conta" },
];

/** A aba (`mode`) mora em quem usa o formulário, porque o título da tela acompanha. */
export function LoginForm({ next, mode, onMode: setMode, google }: { next: string; mode: LoginMode; onMode: (mode: LoginMode) => void; google: boolean }) {
  // O e-mail fica aqui fora: sobrevive ao erro (o React limpa o formulário) e à troca de aba.
  const [email, setEmail] = useState("");
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-1 rounded-[10px] bg-papel-escuro p-1" role="tablist" aria-label="Entrar ou criar conta">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={mode === t.id}
            data-tab={t.id}
            onClick={() => setMode(t.id)}
            className={`rounded-lg px-3 py-2 text-sm transition ${mode === t.id ? "bg-white font-medium text-tinta shadow-sm" : "text-tinta-suave hover:text-tinta"}`}
          >
            {t.name}
          </button>
        ))}
      </div>
      {google && (mode === "entrar" || mode === "criar") && <GoogleForm next={next} />}
      {/* A chave zera o formulário (e o erro anterior) ao trocar de aba. */}
      {mode === "link" ? (
        <LinkForm key="link" next={next} email={email} onEmail={setEmail} />
      ) : mode === "esqueci" ? (
        <ResetForm key="esqueci" email={email} onEmail={setEmail} />
      ) : (
        <PasswordForm key={mode} mode={mode} next={next} email={email} onEmail={setEmail} onForgot={() => setMode("esqueci")} />
      )}
      <p className="text-center text-xs text-tinta-suave">
        {mode === "link" || mode === "esqueci" ? (
          <button type="button" className="underline hover:text-tinta" onClick={() => setMode("entrar")}>
            Voltar para entrar com senha
          </button>
        ) : (
          <button type="button" className="underline hover:text-tinta" onClick={() => setMode("link")} data-mode-link>
            Prefere receber um link de acesso por e-mail?
          </button>
        )}
      </p>
      {/* O Google e o link por e-mail também criam conta, em qualquer aba. */}
      {mode !== "esqueci" && <LegalNotice />}
    </div>
  );
}

/** Serve para entrar e para criar conta: o Google cria a conta na primeira vez. */
function GoogleForm({ next }: { next: string }) {
  const [state, action] = useActionState(signInWithGoogle, undefined);
  return (
    <form action={action} className="space-y-4" data-form="google">
      <input type="hidden" name="next" value={next} />
      <SubmitButton block variant="secondary" pendingText="Abrindo o Google…">
        <GoogleLogo />
        Continuar com o Google
      </SubmitButton>
      {state?.error && (
        <p className={ui.error} role="alert">
          {state.error}
        </p>
      )}
      <div className="flex items-center gap-3 text-xs text-tinta-suave">
        <span className="h-px flex-1 bg-tinta/15" aria-hidden="true" />
        ou com e-mail e senha
        <span className="h-px flex-1 bg-tinta/15" aria-hidden="true" />
      </div>
    </form>
  );
}

/** O "G" nas cores do Google: as regras da marca não deixam mudar. */
function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" className="size-[18px]" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

type EmailProps = { email: string; onEmail: (v: string) => void };

function EmailField({ email, onEmail }: EmailProps) {
  return (
    <div>
      <label htmlFor="email" className={ui.label}>
        E-mail
      </label>
      <input
        id="email"
        name="email"
        type="email"
        autoComplete="email"
        required
        placeholder="voce@confeccao.com.br"
        className={ui.input}
        value={email}
        onChange={(e) => onEmail(e.target.value)}
      />
    </div>
  );
}

function PasswordForm({ mode, next, email, onEmail, onForgot }: { mode: "entrar" | "criar"; next: string; onForgot: () => void } & EmailProps) {
  const creating = mode === "criar";
  const [state, action] = useActionState(creating ? signUpWithPassword : signInWithPassword, undefined);
  const [show, setShow] = useState(false);

  if (state?.ok) {
    return (
      <p className={ui.success} role="status">
        {state.ok}
      </p>
    );
  }

  return (
    <form action={action} className="space-y-4" data-form={mode}>
      <input type="hidden" name="next" value={next} />
      <EmailField email={email} onEmail={onEmail} />
      <div>
        <div className="flex items-baseline justify-between">
          <label htmlFor="password" className={ui.label}>
            Senha
          </label>
          <button type="button" className="text-xs text-tinta-suave underline hover:text-tinta" onClick={() => setShow((s) => !s)} aria-pressed={show}>
            {show ? "Esconder" : "Mostrar"}
          </button>
        </div>
        <input
          id="password"
          name="password"
          type={show ? "text" : "password"}
          autoComplete={creating ? "new-password" : "current-password"}
          required
          minLength={creating ? MIN_PASSWORD : undefined}
          className={ui.input}
          aria-describedby={creating ? "senha-dica" : undefined}
        />
        {creating ? (
          <p id="senha-dica" className="mt-1 text-xs text-tinta-suave">
            Pelo menos {MIN_PASSWORD} caracteres.
          </p>
        ) : (
          <button type="button" onClick={onForgot} className="mt-1.5 text-xs text-tinta-suave underline hover:text-tinta" data-esqueci>
            Esqueci minha senha
          </button>
        )}
      </div>
      {creating && (
        <div>
          <label htmlFor="confirm" className={ui.label}>
            Repita a senha
          </label>
          <input id="confirm" name="confirm" type={show ? "text" : "password"} autoComplete="new-password" required className={ui.input} />
        </div>
      )}
      {state?.error && (
        <p className={ui.error} role="alert">
          {state.error}
        </p>
      )}
      <SubmitButton block variant={creating ? "accent" : "primary"} pendingText={creating ? "Criando a conta…" : "Entrando…"}>
        {creating ? "Criar conta · 15 dias grátis" : "Entrar"}
      </SubmitButton>
    </form>
  );
}

function LinkForm({ next, email, onEmail }: { next: string } & EmailProps) {
  const [state, action] = useActionState(signInWithEmail, undefined);

  if (state?.ok) {
    return (
      <p className={ui.success} role="status">
        {state.ok}
      </p>
    );
  }

  return (
    <form action={action} className="space-y-4" data-form="link">
      <input type="hidden" name="next" value={next} />
      <EmailField email={email} onEmail={onEmail} />
      {state?.error && (
        <p className={ui.error} role="alert">
          {state.error}
        </p>
      )}
      <SubmitButton block pendingText="Enviando…">
        Receber link de acesso
      </SubmitButton>
    </form>
  );
}

/** "Esqueci minha senha": manda o link por e-mail; ele leva a Minha conta para definir a nova senha. */
function ResetForm({ email, onEmail }: EmailProps) {
  const [state, action] = useActionState(requestPasswordReset, undefined);

  if (state?.ok) {
    return (
      <p className={ui.success} role="status">
        {state.ok}
      </p>
    );
  }

  return (
    <form action={action} className="space-y-4" data-form="esqueci">
      <p className="text-sm text-tinta-suave">Digite o e-mail da conta. Mandamos um link para você criar uma senha nova.</p>
      <EmailField email={email} onEmail={onEmail} />
      {state?.error && (
        <p className={ui.error} role="alert">
          {state.error}
        </p>
      )}
      <SubmitButton block pendingText="Enviando…">
        Enviar link para nova senha
      </SubmitButton>
    </form>
  );
}
