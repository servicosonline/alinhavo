"use client";

import { copyGradingFrom, copyPointGrading, pieceAtSize, type GradingCopyMode, type GradingSource, type PatternDocument, type PointRef } from "@alinhavo/geometry";
import { useEffect, useMemo, useState } from "react";
import { ui } from "../ui";

/** Moldes de onde dá para copiar a gradação (no painel, os da organização; na demonstração, os exemplos). */
export type GradingSources = {
  list: { id: string; name: string; isBase?: boolean }[];
  load: (id: string) => Promise<{ ok: true; source: GradingSource } | { ok: false; error: string }>;
};

/** Avisa o quadro quais pontos estão marcados enquanto um painel de copiar está aberto (null = fechado). */
export type ShowPointNames = (marked: ReadonlySet<string> | null) => void;

const NONE: ReadonlySet<string> = new Set();

/** O nome de cada ponto no molde, com os marcados em destaque: é por ele que a cópia casa. */
export function PointNamesOverlay({ doc, size, marked, px }: { doc: PatternDocument; size: string; marked: ReadonlySet<string>; px: (n: number) => number }) {
  return (
    <g data-point-names>
      {doc.pieces.flatMap((piece) =>
        Object.entries(pieceAtSize(piece, size).points).map(([pointId, p]) => {
          const on = marked.has(keyOf({ pieceId: piece.id, pointId }));
          return (
            <g key={`${piece.id}:${pointId}`} data-point-name={`${piece.id}:${pointId}`} data-marked={on || undefined}>
              {on && <circle cx={p.x} cy={p.y} r={px(7)} fill="none" stroke="var(--linha)" strokeWidth={2} vectorEffect="non-scaling-stroke" />}
              <text
                x={p.x + px(8)}
                y={p.y - px(8)}
                fontSize={px(12)}
                fontWeight={600}
                fill={on ? "var(--linha)" : "var(--tinta)"}
                stroke="white"
                strokeWidth={px(3)}
                paintOrder="stroke"
              >
                {pointId}
              </text>
            </g>
          );
        }),
      )}
    </g>
  );
}

const keyOf = (r: PointRef) => JSON.stringify([r.pieceId, r.pointId]);

/** "Copiar para outros pontos": a gradação do ponto escolhido vai para os marcados, igual ou espelhada em X. */
export function CopyPointGrading({ doc, from, onApply, onShowNames }: { doc: PatternDocument; from: PointRef; onApply: (next: PatternDocument, count: number) => void; onShowNames: ShowPointNames }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [mode, setMode] = useState<GradingCopyMode>("same");
  const self = keyOf(from);
  useEffect(() => {
    if (!open) return;
    onShowNames(picked);
    return () => onShowNames(null);
  }, [open, picked, onShowNames]);
  const targets = doc.pieces
    .flatMap((p) => Object.keys(p.points).map((pointId) => ({ pieceId: p.id, pointId })))
    .filter((r) => keyOf(r) !== self && picked.has(keyOf(r)));

  if (!open) {
    return (
      <button type="button" className={`${ui.buttonGhost} w-full`} onClick={() => setOpen(true)} data-copy-point-grading>
        Copiar para outros pontos…
      </button>
    );
  }
  const toggle = (key: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  return (
    <div className="space-y-3 rounded-md bg-papel-escuro px-3 py-3 text-xs" data-copy-point-panel>
      <p>
        A gradação do ponto <strong>{from.pointId}</strong> substitui a dos pontos marcados.
      </p>
      <div className="max-h-56 space-y-2 overflow-y-auto">
        {doc.pieces.map((p) => (
          <fieldset key={p.id}>
            <legend className="font-medium">{p.name}</legend>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
              {Object.keys(p.points).map((pointId) => {
                const key = keyOf({ pieceId: p.id, pointId });
                if (key === self) return null;
                return (
                  <label key={key} className="inline-flex items-center gap-1 py-0.5 font-mono">
                    <input type="checkbox" checked={picked.has(key)} onChange={() => toggle(key)} data-copy-target={`${p.id}:${pointId}`} />
                    {pointId}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>
      <fieldset className="space-y-1">
        <legend className="sr-only">Como copiar</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="copiar-gradacao" checked={mode === "same"} onChange={() => setMode("same")} />
          Mesmo X e Y
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="copiar-gradacao" checked={mode === "mirrorX"} onChange={() => setMode("mirrorX")} data-copy-mirror />
          Espelhado em X (o outro lado da dobra)
        </label>
      </fieldset>
      <div className="flex gap-2">
        <button
          type="button"
          className={`${ui.buttonGhost} flex-1 bg-white`}
          disabled={targets.length === 0}
          data-copy-point-apply
          onClick={() => {
            onApply(copyPointGrading(doc, from, targets, mode), targets.length);
            setPicked(new Set());
            setOpen(false);
          }}
        >
          {targets.length === 0 ? "Marque os pontos" : `Copiar para ${targets.length} ${targets.length === 1 ? "ponto" : "pontos"}`}
        </button>
        <button type="button" className="px-2 underline" onClick={() => setOpen(false)}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

/** "Copiar a gradação de outro molde": casa parte e ponto pelo nome e mostra o que casou antes de aplicar. */
export function CopyGradingFrom({ doc, sources, onApply, onShowNames }: { doc: PatternDocument; sources: GradingSources; onApply: (next: PatternDocument, points: number) => void; onShowNames: ShowPointNames }) {
  const [sourceId, setSourceId] = useState("");
  const [loaded, setLoaded] = useState<{ id: string; source: GradingSource } | null>(null);
  const [pairs, setPairs] = useState<Record<string, string | null>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const source = loaded && loaded.id === sourceId ? loaded.source : null;
  const plan = useMemo(() => (source ? copyGradingFrom(doc, source, pairs) : null), [doc, source, pairs]);
  const marked = useMemo(
    () =>
      !plan || "error" in plan ? null : new Set(plan.pieces.flatMap((p) => p.changed.map((pointId) => keyOf({ pieceId: p.pieceId, pointId })))),
    [plan],
  );
  useEffect(() => {
    if (!marked) return;
    onShowNames(marked.size ? marked : NONE);
    return () => onShowNames(null);
  }, [marked, onShowNames]);

  const reset = () => {
    setSourceId("");
    setLoaded(null);
    setPairs({});
    setError(null);
  };
  const pick = async (id: string) => {
    reset();
    setSourceId(id);
    if (!id) return;
    setPending(true);
    try {
      const r = await sources.load(id);
      // Se a pessoa trocou de molde enquanto carregava, `source` ignora este pelo id.
      if (r.ok) setLoaded({ id, source: r.source });
      else setError(r.error);
    } catch {
      setError("Não foi possível ler esse molde. Tente de novo.");
    }
    setPending(false);
  };

  const bases = sources.list.filter((s) => s.isBase);
  const others = sources.list.filter((s) => !s.isBase);
  const option = (s: { id: string; name: string }) => (
    <option key={s.id} value={s.id}>
      {s.name}
    </option>
  );
  const changed = plan && !("error" in plan) ? plan.pieces.reduce((n, p) => n + p.changed.length, 0) : 0;

  return (
    <div className="space-y-3 border-t border-tinta/10 pt-3 text-xs" data-copy-grading>
      <label className="block">
        <span className="font-medium">Copiar a gradação de outro molde</span>
        <select className={`${ui.input} text-sm`} value={sourceId} disabled={pending} onChange={(e) => void pick(e.target.value)} data-copy-grading-source>
          <option value="">Escolha o molde…</option>
          {bases.length > 0 ? (
            <>
              <optgroup label="Suas bases">{bases.map(option)}</optgroup>
              {others.length > 0 && <optgroup label="Outros moldes">{others.map(option)}</optgroup>}
            </>
          ) : (
            others.map(option)
          )}
        </select>
      </label>
      {pending && <p className="text-tinta-suave">Lendo o molde…</p>}
      {error && (
        <p className="text-linha" role="alert">
          {error}
        </p>
      )}
      {plan && "error" in plan && (
        <p className="text-linha" role="alert" data-copy-grading-error>
          {plan.error}
        </p>
      )}
      {plan && !("error" in plan) && source && (
        <div className="space-y-3" data-copy-grading-preview>
          <p className="text-tinta-suave">Cada ponto recebe a gradação do ponto com o mesmo nome. Confira de qual parte ela vem:</p>
          <ul className="space-y-3">
            {plan.pieces.map((r) => (
              <li key={r.pieceId} data-copy-piece={r.pieceId}>
                <label className="block">
                  <span className="font-medium">{doc.pieces.find((p) => p.id === r.pieceId)?.name}</span>
                  <select
                    className={`${ui.input} text-sm`}
                    value={r.sourceId ?? ""}
                    onChange={(e) => setPairs((prev) => ({ ...prev, [r.pieceId]: e.target.value || null }))}
                  >
                    <option value="">Não copiar</option>
                    {source.pieces.map(option)}
                  </select>
                </label>
                {r.sourceId !== null && (
                  <p className="mt-1 text-tinta-suave">
                    {r.matched.length === 0 ? (
                      <span className="text-linha">Nenhum ponto com o mesmo nome.</span>
                    ) : (
                      <>
                        Casaram: <span className="font-mono">{r.matched.join(", ")}</span>
                        {r.changed.length === 0 ? " (já estão iguais)." : "."}
                      </>
                    )}
                    {r.unmatched.length > 0 && (
                      <>
                        {" "}
                        Ficam como estão: <span className="font-mono">{r.unmatched.join(", ")}</span>.
                      </>
                    )}
                    {r.missing.length > 0 && (
                      <>
                        {" "}
                        Só no outro molde: <span className="font-mono">{r.missing.join(", ")}</span>.
                      </>
                    )}
                  </p>
                )}
              </li>
            ))}
          </ul>
          {plan.unusedSources.length > 0 && (
            <p className="text-tinta-suave">
              Partes do outro molde que não foram usadas: {plan.unusedSources.map((id) => source.pieces.find((p) => p.id === id)?.name ?? id).join(", ")}.
            </p>
          )}
          {plan.extrapolated.length > 0 && <p className="text-tinta-suave">O outro molde não tem {plan.extrapolated.join(", ")}: nos pontos de passo regular, segue o mesmo passo.</p>}
          {plan.kept.length > 0 && (
            <p className="text-linha">O outro molde não tem {plan.kept.join(", ")}: nos pontos de gradação irregular, esses tamanhos ficam como estavam. Confira depois.</p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              className={`${ui.buttonGhost} flex-1`}
              disabled={changed === 0}
              data-copy-grading-apply
              onClick={() => {
                onApply(plan.doc, changed);
                reset();
              }}
            >
              {changed === 0 ? "Nada a mudar" : `Copiar a gradação de ${changed} ${changed === 1 ? "ponto" : "pontos"}`}
            </button>
            <button type="button" className="px-2 underline" onClick={reset}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
