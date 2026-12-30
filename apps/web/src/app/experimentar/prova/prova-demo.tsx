"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { ProvaSaveMode } from "@/components/prova/adjust-panel";
import { ProvaStudio } from "@/components/prova/prova-studio";
import { exampleDocument, lookExamples } from "@/lib/examples";
import { demoMeasurements } from "@/lib/prova/demo-measurements";
import { loadForProva, storedForProva } from "@/lib/prova/handoff";
import type { Showcase } from "@/lib/prova/showcase";
import { samplePattern } from "@/lib/sample-pattern";

const noSubscribe = () => () => {};
/** Sem login não há onde salvar: o ajuste vale só na tela. */
const LOCAL: ProvaSaveMode = { kind: "local" };

/**
 * Prova de demonstração: a peça pedida no endereço (`showcase`) ou, sem ela, o molde que veio do editor (nesta aba)
 * ou a saia de exemplo. A peça do endereço ganha do molde do editor sem apagá-lo.
 */
export function ProvaDemo({ showcase = null }: { showcase?: Showcase | null }) {
  // Lido só no navegador; no servidor, o exemplo.
  const stored = useSyncExternalStore(noSubscribe, () => storedForProva("demo"), () => null);
  const piece = showcase?.piece;
  const fromEditor = useMemo(() => (stored && !piece ? loadForProva("demo") : null), [stored, piece]);
  const doc = useMemo(() => (piece ? exampleDocument(piece) : (fromEditor ?? samplePattern())), [piece, fromEditor]);
  const measurements = useMemo(() => demoMeasurements(doc), [doc]);
  // Roupas de exemplo para vestir junto (look).
  const lookOptions = useMemo(() => lookExamples(), []);
  return (
    <>
      <p className="mb-3 text-xs text-tinta-suave">
        {showcase ? `Molde de exemplo: ${showcase.name}.` : fromEditor ? "Provando o molde do editor." : "Provando a saia de exemplo."} Tabela de medidas de demonstração.
      </p>
      <ProvaStudio doc={doc} measurementsBySize={measurements} saveMode={LOCAL} lookOptions={lookOptions} start={showcase ?? undefined} />
    </>
  );
}
