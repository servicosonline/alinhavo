"use client";

import { comparePatterns, type PatternDocument } from "@alinhavo/geometry";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { diffText, originText, restoreBlocked, versionDate, type VersionItem } from "@/lib/editor/versions";
import { sameDocument } from "@/lib/prova/handoff";
import { versionNoteText } from "@/lib/version-note";
import { ui } from "../ui";

export type VersionSource = {
  /** A versão atual do molde (0 = ainda sem versão). */
  current: number;
  list: () => Promise<{ ok: true; items: VersionItem[]; more: boolean } | { ok: false; error: string }>;
  load: (number: number) => Promise<{ ok: true; doc: PatternDocument } | { ok: false; error: string }>;
  /** Tamanhos do outro bloco (regular ou plus), quando o molde foi separado. */
  otherBlockSizes?: string[];
};

/** A versão sobreposta no quadro. */
export type Compared = { number: number; doc: PatternDocument };

const LOST = "Não deu para falar com o servidor. Confira a internet e tente de novo.";

/** Versões salvas do molde: comparar com o que está na tela e voltar para uma delas (vira versão nova). */
export function VersionsPanel({
  source,
  doc,
  viewSize,
  compared,
  onCompare,
  onRestore,
  restoring,
  onClose,
}: {
  source: VersionSource;
  doc: PatternDocument;
  viewSize: string;
  compared: Compared | null;
  onCompare: (v: Compared | null) => void;
  /** Sem ele (só leitura), dá para comparar mas não para voltar. */
  onRestore?: (v: Compared) => void;
  restoring: boolean;
  onClose: () => void;
}) {
  const [items, setItems] = useState<VersionItem[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<number | null>(null);
  const { current, list } = source;

  // De novo quando sai versão nova.
  useEffect(() => {
    let alive = true;
    list()
      .catch(() => ({ ok: false as const, error: LOST }))
      .then((r) => {
        if (!alive) return;
        if (r.ok) {
          setItems(r.items);
          setMore(r.more);
          setError(null);
        } else setError(r.error);
      });
    return () => {
      alive = false;
    };
  }, [current, list]);

  // A comparação acompanha a edição sem travar o arrasto.
  const later = useDeferredValue(doc);
  const lines = useMemo(() => (compared ? diffText(comparePatterns(compared.doc, later)) : []), [compared, later]);
  // Pelo documento inteiro: o que a lista não descreve (o lugar da parte no quadro) também dá para trazer de volta.
  const same = useMemo(() => !compared || sameDocument(compared.doc, later), [compared, later]);
  const blocked = compared ? restoreBlocked(compared.doc, source.otherBlockSizes ?? []) : null;

  async function compare(number: number) {
    setLoading(number);
    setError(null);
    const r = await source.load(number).catch(() => ({ ok: false as const, error: LOST }));
    setLoading(null);
    if (r.ok) onCompare({ number, doc: r.doc });
    else setError(r.error);
  }

  return (
    <section className={`${ui.card} space-y-3 p-4`} aria-label="Versões do molde" data-versoes>
      <div className="flex items-center justify-between gap-2">
        <h2 className={ui.eyebrow}>Versões</h2>
        <button type="button" className="text-xs underline" onClick={onClose}>
          Fechar
        </button>
      </div>
      {error && (
        <p className={ui.error} role="alert">
          {error}
        </p>
      )}
      {!items && !error && <p className="text-xs text-tinta-suave">Buscando as versões…</p>}
      {items && items.length === 0 && <p className="text-xs text-tinta-suave">Ainda não há versão salva.</p>}
      {items && (
        <ul className="max-h-72 divide-y divide-tinta/10 overflow-y-auto">
          {items.map((v) => {
            const on = compared?.number === v.number;
            const note = versionNoteText(v.message);
            const origin = originText(v.origin);
            return (
              <li key={v.number} className="space-y-1 py-2 text-xs" data-versao={v.number}>
                <div className="flex items-center justify-between gap-2">
                  <span>
                    <strong className="font-mono text-sm">v{v.number}</strong>
                    {v.number === current && <span className="ml-1 text-tinta-suave">(atual)</span>}
                  </span>
                  <button
                    type="button"
                    className="underline disabled:opacity-50"
                    aria-pressed={on}
                    disabled={loading !== null}
                    onClick={() => (on ? onCompare(null) : void compare(v.number))}
                  >
                    {loading === v.number ? "Abrindo…" : on ? "Parar de comparar" : "Comparar"}
                  </button>
                </div>
                {note && <p className="text-tinta">{note}</p>}
                <p className="text-tinta-suave">{[versionDate(v.createdAt), v.author, origin].filter(Boolean).join(" · ")}</p>
              </li>
            );
          })}
        </ul>
      )}
      {more && <p className="text-xs text-tinta-suave">Só as 100 versões mais novas aparecem aqui.</p>}
      {compared && (
        <div className="space-y-2 rounded-xl bg-costura/10 px-3.5 py-3 text-xs" role="status" data-comparacao>
          <p>
            <strong>Da v{compared.number} para o que está na tela.</strong>{" "}
            {compared.doc.sizes.includes(viewSize) ? `No quadro, a v${compared.number} aparece em azul tracejado.` : `A v${compared.number} não tem o tamanho ${viewSize}, então não aparece no quadro.`}
          </p>
          {lines.length === 0 ? (
            <p>{same ? "Sem diferença no molde." : "Só o lugar das partes no quadro mudou."}</p>
          ) : (
            <ul className="list-disc space-y-0.5 pl-4">
              {lines.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
          {onRestore && !same && (
            <>
              <button type="button" className={`${ui.buttonGhost} w-full`} disabled={restoring || blocked !== null} onClick={() => onRestore(compared)}>
                {restoring ? "Salvando…" : `Voltar para a v${compared.number}`}
              </button>
              <p className="text-tinta-suave">{blocked ?? "Vira uma versão nova. Nenhuma versão é apagada."}</p>
            </>
          )}
        </div>
      )}
    </section>
  );
}
