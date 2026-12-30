import Link from "next/link";
import { ui } from "@/components/ui";
import type { DayLine } from "@/lib/owner-day";
import type { OwnerDayView } from "@/lib/owner-day-view";

/** A lista "Hoje" do Início, para dono e admin. Vermelho só no que passou do prazo. */
export function OwnerDayList({ view, newOrderHref }: { view: OwnerDayView; newOrderHref: string | null }) {
  if (view.kind === "nada") return null;
  return (
    <section aria-labelledby="hoje" className="space-y-3" data-hoje={view.kind}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="hoje" className={ui.h2}>
          Hoje
        </h2>
        {newOrderHref && (
          <Link href={newOrderHref} className={`${ui.buttonGhost} max-sm:min-h-11`}>
            Nova OP
          </Link>
        )}
      </div>
      {view.kind === "em-dia" ? (
        <p className="rounded-2xl border border-tinta/10 bg-white px-5 py-4 text-[15px]">Nada atrasado e nada esperando você.</p>
      ) : (
        <>
          {view.failed && (
            <p role="status" className={ui.error}>
              {view.failed}
            </p>
          )}
          {view.shown.length > 0 && (
            <div className={ui.list}>
              <Lines lines={view.shown} />
              {view.more.length > 0 && (
                <details className="group">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center px-5 text-sm font-medium text-costura hover:bg-papel [&::-webkit-details-marker]:hidden">
                    <span className="group-open:hidden">Ver mais {view.more.length}</span>
                    <span className="hidden group-open:inline">Ver menos</span>
                  </summary>
                  <div className="border-t border-tinta/10">
                    <Lines lines={view.more} />
                  </div>
                </details>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** A linha inteira é o link, para acertar com o dedo; o "botão" diz o que se faz lá. */
function Lines({ lines }: { lines: DayLine[] }) {
  return (
    <ul className="divide-y divide-tinta/10">
      {lines.map((l) => (
        <li key={l.key}>
          <Link
            href={l.href}
            className="group/linha flex flex-col gap-2.5 px-5 py-3.5 transition hover:bg-papel sm:flex-row sm:items-center sm:justify-between sm:gap-6"
            data-tom={l.tone}
          >
            <span className="flex min-w-0 items-baseline gap-3 text-[15px] leading-snug">
              <span
                aria-hidden="true"
                className={`size-2 shrink-0 -translate-y-px rounded-full ${l.tone === "atraso" ? "bg-linha" : l.tone === "acao" ? "bg-tinta" : "border border-tinta/40"}`}
              />
              {/* "nº 8" nunca quebra no meio. */}
              <span className="min-w-0 break-words">{l.text.replaceAll("nº ", "nº\u00a0")}</span>
            </span>{" "}
            <span className={`${ui.buttonGhost} ml-5 self-start whitespace-nowrap group-hover/linha:border-tinta max-sm:min-h-11 sm:ml-0 sm:shrink-0 sm:self-auto`}>
              {l.action}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
