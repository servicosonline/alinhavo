import type { ReactNode } from "react";
import { DropdownDetails } from "@/components/dropdown-details";

/** Classe de um item do menu (link ou botão). */
export const menuItem =
  "block w-full rounded-lg px-3 py-2 text-left text-sm text-tinta hover:bg-papel-escuro focus-visible:bg-papel-escuro focus-visible:outline-none";

/** 4rem é a altura da barra de abas do celular (components/mobile-nav/tab-bar.tsx). */
const WIDE =
  "max-md:fixed max-md:inset-x-4 max-md:bottom-[calc(4.75rem+env(safe-area-inset-bottom))] max-md:ml-auto max-md:max-h-[calc(100dvh-6.5rem-env(safe-area-inset-bottom))] max-md:max-w-md max-md:overflow-y-auto max-md:overscroll-contain md:absolute md:right-0 md:mt-2 md:w-[22rem]";

/**
 * Menu "⋯" das ações secundárias (editar, arquivar, mudar estágio…). Recolhe ao escolher, ao tocar fora e
 * com Esc (DropdownDetails). `label` é o nome para leitor de tela ("Ações de Calça reta").
 *
 * O menu abre para a esquerda: ponha o ⋯ no fim da linha (`ml-auto`), senão ele sai da tela no celular.
 * `wide` (com formulários dentro) fica, abaixo de 768 px, preso acima da barra de baixo, com rolagem própria:
 * no último item da lista, o menu suspenso acabava atrás da barra. Não use `wide` dentro de um elemento com
 * `transform` (ex.: o cartão que se desloca ao passar o mouse): lá o `fixed` se prende ao cartão.
 */
export function MoreMenu({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <DropdownDetails className="relative">
      <summary
        aria-label={label}
        title={label}
        className="flex size-9 cursor-pointer list-none items-center justify-center rounded-full border border-tinta/15 bg-white text-tinta-suave transition hover:border-tinta/40 hover:text-tinta [&::-webkit-details-marker]:hidden"
      >
        <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </summary>
      <div
        className={`z-30 rounded-2xl border border-tinta/10 bg-white p-1.5 shadow-[0_24px_50px_-28px_rgb(29_27_24/0.55)] ${wide ? WIDE : "absolute right-0 mt-2 w-56"}`}
      >
        {/* Solto da linha, o menu diz de quem são as ações. */}
        {wide && <p className="px-3 pt-2 pb-1 text-xs text-tinta-suave md:hidden">{label}</p>}
        {children}
      </div>
    </DropdownDetails>
  );
}
