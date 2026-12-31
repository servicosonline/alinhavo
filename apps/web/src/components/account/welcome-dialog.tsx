"use client";

import { useEffect, useRef } from "react";
import { markWelcomeSeen } from "@/app/painel/conta/actions";
import { WELCOME_AREAS, type StepsTrack } from "@/lib/account";
import { Character } from "../character";
import { ui } from "../ui";

/** Quem veio da página de estilistas (ou só é estilista) começa pela peça, como a página prometeu. */
const STYLIST = {
  lead: "Comece pela peça que mais deu trabalho na última coleção:",
  areas: [
    ["Cadastre as cores", "tecido, forro, zíper, viés e linha de cada uma."],
    ["Anote a última prova", "o que ficou bom e o que falta ajustar."],
    ["Gere a ordem de corte", "um PDF com um cartão por cor, para o corte e a facção."],
  ] as [string, string][],
};

/**
 * Boas-vindas do primeiro acesso: aparece uma vez (o perfil guarda `welcome_seen_at`). Fala com a confecção
 * inteira (`WELCOME_AREAS`), não com uma função; só o caminho da estilista tem texto próprio. `note` é a linha de
 * quem está lendo (`welcomeNote`); o passo a passo fica nos "Primeiros passos". Usa o <dialog> nativo: foco preso, Esc fecha, volta o foco ao sair.
 */
export function WelcomeDialog({ name, note, track = "molde" }: { name: string; note: string | null; track?: StepsTrack }) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const stylist = track === "estilista";

  useEffect(() => {
    const d = ref.current;
    if (!d || d.open) return;
    d.showModal();
    // No celular o texto passa da altura: com o foco no botão, a janela abriria já rolada, sem o título.
    title.current?.focus();
    d.scrollTop = 0;
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="boas-vindas-titulo"
      onClose={() => void markWelcomeSeen()}
      className="m-auto w-[min(92vw,30rem)] rounded-2xl border border-tinta/10 bg-papel p-0 text-tinta shadow-[0_40px_80px_-30px_rgb(29_27_24/0.6)] backdrop:bg-tinta/50"
    >
      <div className="p-6 sm:p-8">
        <Character name="tesourinha" className="max-sm:h-20!" />
        <p className={`${ui.eyebrow} mt-4 sm:mt-6`}>Primeiro acesso</p>
        <h2 ref={title} tabIndex={-1} id="boas-vindas-titulo" className="mt-2 outline-none font-display text-3xl leading-tight font-semibold tracking-[-0.02em]">
          Boas-vindas, {name}.
        </h2>
        <p className="mt-3 text-[15px] leading-relaxed text-tinta-suave">
          {stylist ? (
            STYLIST.lead
          ) : (
            <>
              A Sartelia junta o trabalho da confecção num lugar só, <b className="font-medium text-tinta">do traço ao corte, no mesmo molde</b>.
            </>
          )}
        </p>
        <dl className="mt-5 grid gap-3 text-[15px]" data-welcome-areas>
          {(stylist ? STYLIST.areas : WELCOME_AREAS).map(([t, d]) => (
            <div key={t} className="border-l-2 border-linha/50 pl-3">
              <dt className="font-medium">{t}</dt>
              <dd className="text-tinta-suave">{d}</dd>
            </div>
          ))}
        </dl>
        {note && <p className="mt-5 text-[15px] leading-relaxed">{note}</p>}
        <span className="alinhavo mt-6 w-28 max-sm:hidden!" aria-hidden="true" />
        <form method="dialog" className="mt-6 flex justify-end">
          <button type="submit" className={ui.buttonPrimary}>
            Começar
          </button>
        </form>
      </div>
    </dialog>
  );
}
