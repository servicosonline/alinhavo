"use client";

import { useEffect, useRef } from "react";
import { markWelcomeSeen } from "@/app/painel/conta/actions";
import type { StepsTrack } from "@/lib/account";
import { BrandSymbol } from "../brand-mark";
import { ui } from "../ui";

const FIRST: Record<StepsTrack, { lead: string; steps: [string, string][] }> = {
  molde: {
    lead: "Em poucos minutos você vê um molde vestido no corpo:",
    steps: [
      ["Abra um molde", "comece de uma saia, calça ou conjunto de exemplo."],
      ["Prove em 3D", "veja onde aperta e onde sobra no corpo da sua tabela."],
      ["Mande para a cliente", "ela aprova pelo link, sem criar conta."],
    ],
  },
  estilista: {
    lead: "Comece pela peça que mais deu trabalho na última coleção:",
    steps: [
      ["Cadastre as cores", "tecido, forro, zíper, viés e linha de cada uma."],
      ["Anote a última prova", "o que ficou bom e o que falta ajustar."],
      ["Gere a ordem de corte", "um PDF com um cartão por cor, para o corte e a facção."],
    ],
  },
};

/**
 * Boas-vindas do primeiro acesso: aparece uma vez (o perfil guarda `welcome_seen_at`) e aponta para os
 * primeiros passos. Usa o <dialog> nativo: foco preso, Esc fecha, volta o foco ao sair.
 */
export function WelcomeDialog({ name, track = "molde" }: { name: string; track?: StepsTrack }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="boas-vindas-titulo"
      onClose={() => void markWelcomeSeen()}
      className="m-auto w-[min(92vw,30rem)] rounded-2xl border border-tinta/10 bg-papel p-0 text-tinta shadow-[0_40px_80px_-30px_rgb(29_27_24/0.6)] backdrop:bg-tinta/50"
    >
      <div className="p-7 sm:p-8">
        <BrandSymbol className="size-12" />
        <p className={`${ui.eyebrow} mt-6`}>Primeiro acesso</p>
        <h2 id="boas-vindas-titulo" className="mt-2 font-display text-3xl leading-tight font-semibold tracking-[-0.02em]">
          Boas-vindas, {name}.
        </h2>
        <p className="mt-3 text-[15px] leading-relaxed text-tinta-suave">
          Sua organização tem <b className="text-tinta">15 dias com tudo liberado</b>. {FIRST[track].lead}
        </p>
        <ol className="mt-5 grid gap-3 text-[15px]">
          {FIRST[track].steps.map(([t, d], i) => (
            <li key={t} className="flex gap-3">
              <span className="mt-0.5 font-mono text-sm text-linha">0{i + 1}</span>
              <span>
                <b className="font-medium">{t}:</b> <span className="text-tinta-suave">{d}</span>
              </span>
            </li>
          ))}
        </ol>
        <span className="alinhavo mt-6 w-28" aria-hidden="true" />
        <form method="dialog" className="mt-6 flex justify-end">
          <button type="submit" className={ui.buttonPrimary} autoFocus>
            Começar
          </button>
        </form>
      </div>
    </dialog>
  );
}
