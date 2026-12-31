"use client";

import { useState } from "react";
import { ui } from "@/components/ui";
import { LoginForm, type LoginMode } from "./login-form";

/** O título acompanha a aba do formulário: quem veio criar a conta não cai numa tela chamada "Entrar". */
const HEAD: Record<LoginMode, { title: string; text: (days: number) => string }> = {
  entrar: { title: "Entrar", text: () => "Primeira vez aqui? Use a aba Criar conta." },
  criar: { title: "Crie a sua conta", text: (days) => `São ${days} dias com tudo liberado, sem cartão. Já tem conta? Use a aba Entrar.` },
  link: { title: "Receba um link", text: () => "Mandamos um link de acesso para o seu e-mail, sem senha." },
  esqueci: { title: "Nova senha", text: () => "Mandamos um link para o seu e-mail." },
};

export function AuthPanel({ next, initialMode, trialDays, google, error }: { next: string; initialMode: "entrar" | "criar"; trialDays: number; google: boolean; error?: string }) {
  const [mode, setMode] = useState<LoginMode>(initialMode);
  const head = HEAD[mode];
  // Quem vem de um convite entra na organização de outra pessoa: o teste grátis não é promessa para ela.
  const invited = mode === "criar" && next.startsWith("/convite/");
  return (
    <>
      <h1 className={ui.h1}>{head.title}</h1>
      <p className={`mt-2 ${ui.muted}`}>{invited ? "Para aceitar o convite. Já tem conta? Use a aba Entrar." : head.text(trialDays)}</p>
      <div className={`mt-6 ${ui.card} shadow-[0_24px_50px_-32px_rgb(29_27_24/0.35)]`}>
        <div className="space-y-4">
          {error && (
            <p className={ui.error} role="alert">
              {error}
            </p>
          )}
          <LoginForm next={next} mode={mode} onMode={setMode} google={google} />
        </div>
      </div>
    </>
  );
}
