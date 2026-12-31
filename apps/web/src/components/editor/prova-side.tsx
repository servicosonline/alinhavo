"use client";

import type { PatternDocument } from "@alinhavo/geometry";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { onlyPrintsDiffer } from "@/lib/prova/live-art";
import type { ProvaSaveMode } from "../prova/adjust-panel";

/** A Prova (three, Worker) só carrega quando a tela dividida abre. */
const ProvaStudio = dynamic(() => import("../prova/prova-studio").then((m) => m.ProvaStudio), {
  ssr: false,
  loading: () => <SideMessage>Abrindo a Prova…</SideMessage>,
});

/** Espera depois da última edição para remontar a Prova (arrastar um ponto não remonta a cada passo). */
const RESEW_DELAY_MS = 600;

/** O que o editor precisa para mostrar a Prova ao lado. */
export type SideProva = {
  /** Medidas por tamanho para o molde como está na tela (a grade pode mudar no editor). */
  measurementsFor: (doc: PatternDocument) => Record<string, Record<string, number>>;
  /** Medidas da tabela estendida (estimadas), por tamanho. Sem isso, nenhuma. */
  estimatedFor?: (doc: PatternDocument) => Record<string, string[]>;
};

type Props = {
  doc: PatternDocument;
  /** O molde pode ir para a Prova (sem erros e com alguma parte com lado do corpo). */
  ready: boolean;
  /** Por que não pode, quando não pode. */
  notReady: string;
  readOnly: boolean;
  prova: SideProva;
  /** Painel lateral do editor, onde ficam os controles da Prova. */
  controlsTarget: HTMLElement | null;
  /** Ajuste feito na Prova, levado ao editor como uma edição. */
  onApply: (doc: PatternDocument) => void;
  onFabricColor?: (hex: string) => void;
};

function SideMessage({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-[var(--prova-altura,60vh)] min-h-[var(--prova-minimo,22rem)] items-center justify-center rounded-lg border border-dashed border-tinta/20 bg-papel p-6 text-center text-sm text-tinta-suave lg:h-[calc(100vh-15rem)]">
      <p>{children}</p>
    </div>
  );
}

/**
 * Prova 3D ao lado do editor: veste o molde como está na tela (sem salvar) e
 * remonta depois de uma pausa nas edições; a estampa anda na hora, sem remontar. Enquanto o molde tem erro, fica a
 * última versão que deu para provar, com o aviso.
 */
export function ProvaSide({ doc, ready, notReady, readOnly, prova, controlsTarget, onApply, onFabricColor }: Props) {
  const [shown, setShown] = useState<PatternDocument | null>(ready ? doc : null);
  useEffect(() => {
    if (!ready || doc === shown) return;
    const t = setTimeout(() => setShown(doc), shown ? RESEW_DELAY_MS : 0);
    return () => clearTimeout(t);
  }, [doc, ready, shown]);

  // Mexer só na estampa não recostura: a arte acompanha o mouse, sem espera nem aviso. Mudando também o
  // molde, a Prova fica inteira no de antes até a costura.
  const live = useMemo(() => (shown && ready && onlyPrintsDiffer(doc, shown) ? doc : shown), [doc, ready, shown]);

  const { measurementsFor, estimatedFor } = prova;
  const measurements = useMemo(() => (shown ? measurementsFor(shown) : {}), [shown, measurementsFor]);
  const estimated = useMemo(() => (shown ? estimatedFor?.(shown) : undefined), [shown, estimatedFor]);
  const saveMode = useMemo<ProvaSaveMode>(
    () => (readOnly ? { kind: "readonly" } : { kind: "editor", onApply: (next) => onApply(next) }),
    [readOnly, onApply],
  );

  if (!live) return <SideMessage>{notReady}</SideMessage>;
  return (
    <div className="relative min-w-0" data-prova-side>
      {(!ready || doc !== live) && (
        <p
          className="absolute inset-x-3 bottom-3 z-10 rounded-md bg-white/90 px-3 py-1.5 text-center text-xs text-tinta-suave shadow-sm"
          role="status"
          data-prova-side-state={ready ? "pending" : "blocked"}
        >
          {ready ? "Costurando a alteração…" : `Mostrando a última versão que deu para provar. ${notReady}`}
        </p>
      )}
      <ProvaStudio doc={live} measurementsBySize={measurements} estimatedBySize={estimated} saveMode={saveMode} controlsTarget={controlsTarget} onFabricColor={onFabricColor} />
    </div>
  );
}
