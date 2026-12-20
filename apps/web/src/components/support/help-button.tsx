"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { openSupport } from "@/app/painel/suporte/actions";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { isUuid } from "@/lib/ids";
import { searchFaq } from "@/lib/support-faq";

/** Telas do suporte: lá a conversa já está aberta e o botão sobra. */
const SUPPORT_SCREEN = /^\/painel\/(admin\/)?suporte/;

/**
 * Botão "Ajuda" na barra do painel, ao lado do sino: primeiro as perguntas frequentes (a busca acha sem
 * acento); não resolveu, a pessoa escreve para o suporte e cai na conversa. A organização vem do endereço
 * (`/painel/<org>/…`). Mora na barra (Fase 13.15): flutuando no canto, cobria botões no celular e no
 * computador. Fecha com Esc, tocando fora e ao trocar de página.
 */
export function HelpButton() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"faq" | "form">("faq");
  const [query, setQuery] = useState("");
  const [state, action, pending] = useActionState(openSupport, undefined);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [openedAt, setOpenedAt] = useState(path);
  // Trocou de página: fecha (a barra não remonta na navegação).
  if (open && openedAt !== path) {
    setOpen(false);
    setOpenedAt(path);
  }
  const segment = path.split("/")[2];
  const orgId = isUuid(segment) ? segment : "";

  useEffect(() => {
    if (!open) return;
    // Foco na busca só com mouse: no celular abriria o teclado por cima das perguntas.
    if (window.matchMedia("(pointer: fine)").matches) search.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  if (SUPPORT_SCREEN.test(path)) return null;
  const results = searchFaq(query);

  return (
    <div ref={root} className="relative" data-ajuda>
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => {
          setOpen((o) => !o);
          setOpenedAt(path);
        }}
        className="inline-flex h-10 items-center gap-1.5 rounded-full px-2.5 text-sm font-medium transition hover:bg-papel-escuro aria-expanded:bg-papel-escuro"
      >
        <span aria-hidden="true" className="grid size-5 place-items-center rounded-full border border-tinta/60 font-mono text-[11px]">
          ?
        </span>
        <span className="max-sm:sr-only">Ajuda</span>
      </button>
      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Ajuda"
          className="z-50 flex max-h-[min(36rem,calc(100dvh-6rem))] flex-col max-md:max-h-[min(36rem,calc(100dvh-9.5rem-env(safe-area-inset-bottom)))] max-sm:fixed max-sm:inset-x-3 max-sm:top-16 sm:absolute sm:top-full sm:right-0 sm:mt-2 sm:w-[24rem] overflow-hidden rounded-2xl border border-tinta/10 bg-white shadow-[0_24px_50px_-24px_rgb(29_27_24/0.5)]"
        >
          <div className="flex items-center justify-between border-b border-tinta/10 px-4 py-3">
            <p className="font-display text-lg font-semibold">{mode === "faq" ? "Como podemos ajudar?" : "Falar com o suporte"}</p>
            <button type="button" onClick={() => setOpen(false)} className="text-sm text-tinta-suave hover:text-tinta" aria-label="Fechar a ajuda">
              ✕
            </button>
          </div>

          {mode === "faq" ? (
            <>
              <div className="px-4 pt-3">
                <label className="sr-only" htmlFor={`${panelId}-q`}>
                  Procurar nas perguntas
                </label>
                <input
                  id={`${panelId}-q`}
                  type="search"
                  ref={search}
                  placeholder="Procurar: prova, plotter, senha…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className={ui.input}
                />
              </div>
              <ul className="min-h-0 flex-1 divide-y divide-tinta/10 overflow-y-auto overscroll-contain px-4 py-2">
                {results.map((f) => (
                  <li key={f.q}>
                    <details className="group py-2.5">
                      <summary className="cursor-pointer list-none text-sm font-medium [&::-webkit-details-marker]:hidden">
                        <span className="mr-1.5 inline-block text-tinta-suave transition group-open:rotate-90">›</span>
                        {f.q}
                      </summary>
                      <p className="mt-1.5 pl-4 text-sm text-tinta-suave">{f.a}</p>
                    </details>
                  </li>
                ))}
                {results.length === 0 && <li className="py-4 text-sm text-tinta-suave">Nenhuma pergunta com isso. Escreva para o suporte.</li>}
              </ul>
              <div className="space-y-2 border-t border-tinta/10 bg-papel/50 px-4 py-3">
                <button type="button" className={`${ui.buttonPrimary} w-full`} onClick={() => setMode("form")}>
                  Não achei: falar com o suporte
                </button>
                <Link href="/painel/suporte" className="block text-center text-xs text-tinta-suave underline underline-offset-4 hover:text-tinta" onClick={() => setOpen(false)}>
                  Minhas conversas
                </Link>
              </div>
            </>
          ) : (
            <ActionForm action={action} state={state} pending={pending} className="space-y-3 overflow-y-auto px-4 py-3">
              <input type="hidden" name="orgId" value={orgId} />
              <label className={ui.label}>
                Assunto
                <input name="subject" required maxLength={120} defaultValue={query} className={ui.input} placeholder="Ex.: o encaixe não salva" />
              </label>
              <label className={ui.label}>
                O que aconteceu?
                <textarea name="body" required maxLength={4000} rows={5} className={ui.input} placeholder="Conte o que fez e o que apareceu na tela." />
              </label>
              <p className={ui.muted}>A resposta chega no sino e em Minhas conversas.</p>
              {state?.error && (
                <p className={ui.error} role="alert">
                  {state.error}
                </p>
              )}
              <div className="flex items-center justify-between gap-3">
                <button type="button" className="text-sm text-tinta-suave underline underline-offset-4" onClick={() => setMode("faq")}>
                  Voltar às perguntas
                </button>
                <SubmitButton pendingText="Enviando…">Enviar</SubmitButton>
              </div>
            </ActionForm>
          )}
        </div>
      )}
    </div>
  );
}
