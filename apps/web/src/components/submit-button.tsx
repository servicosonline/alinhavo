"use client";

import { useFormStatus } from "react-dom";
import { useActionPending } from "./action-form";
import { ui } from "./ui";
import { useHydrated } from "./use-hydrated";

export function SubmitButton({
  children,
  pendingText = "Aguarde…",
  variant = "primary",
  block = false,
  disabled = false,
  name,
  value,
}: {
  children: React.ReactNode;
  pendingText?: string;
  variant?: "primary" | "accent" | "secondary" | "ghost";
  /** Ocupa a largura toda (formulário de um campo só, como o de entrar). */
  block?: boolean;
  /** Ainda não dá para enviar (falta preencher algo). */
  disabled?: boolean;
  /** Nome e valor do botão, enviados junto quando é ele que envia. */
  name?: string;
  value?: string;
}) {
  // <form action> informa pelo useFormStatus; o ActionForm, pelo contexto.
  const status = useFormStatus();
  const fromContext = useActionPending();
  const pending = status.pending || fromContext;
  // Antes de a página hidratar, o envio não chega à Server Action (no celular
  // lento a pessoa acharia que enviou): o botão espera, "Carregando…".
  const ready = useHydrated();
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={!ready || pending || disabled}
      aria-busy={!ready || pending}
      className={`${variant === "primary" ? ui.buttonPrimary : variant === "accent" ? ui.buttonAccent : variant === "secondary" ? ui.buttonSecondary : ui.buttonGhost}${block ? " w-full" : ""}`}
    >
      {!ready ? "Carregando…" : pending ? pendingText : children}
    </button>
  );
}
