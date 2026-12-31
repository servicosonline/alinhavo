"use client";

import { continuationSegments, segmentLengths, type PatternDocument, type SeamEdge, type ShrinkageRecord } from "@alinhavo/geometry";
import { useMemo, useState } from "react";
import type { SaveResult } from "@/components/editor/pattern-editor";
import { LOCAL_SKIP_TEXT, applyProvaAdjustment, describeAdjustment, edgeTitle, localAdjustmentWorks, offsetInPattern } from "@/lib/prova/adjustment";
import { recordAdjustment } from "@/lib/prova/adjustment-request";
import type { FittingAdjustment } from "@/lib/supabase/database.types";
import { formatCm, parseCmToMm } from "@/lib/units";
import { ui } from "../ui";
import type { AdjustmentRequester } from "./request-form";

/**
 * O que a Prova faz com um ajuste:
 * - save: grava uma versão nova do molde (painel, quem pode editar);
 * - local: só muda a Prova na tela (demonstração, sem onde salvar);
 * - editor: volta para o editor ao lado (tela dividida), como uma edição que
 *   se desfaz; salvar continua sendo no editor;
 * - request: testa na tela e pede à modelista, sem gravar versão (quem tem
 *   Coleções, mas não Moldes; Fase 21.5);
 * - readonly: mostra, mas não aplica (quem só tem leitura).
 */
export type ProvaSaveMode =
  | {
      kind: "save";
      nextVersion: number;
      unsaved: boolean;
      onSave: (doc: PatternDocument, message: string) => Promise<SaveResult>;
      /** Na barra "Ajuste em prova", acima do botão de salvar (ajustes da prova a marcar). */
      extra?: React.ReactNode;
      /** Pedir à modelista como segunda opção (quem também tem Coleções). */
      request?: AdjustmentRequester;
    }
  | { kind: "request"; request: AdjustmentRequester }
  | { kind: "local" }
  | { kind: "editor"; onApply: (doc: PatternDocument, message: string) => void }
  | { kind: "readonly" };

const key = (e: SeamEdge) => `${e.piece}#${e.segment}`;

/** "Calça frente · barra (19,5 cm)", no tamanho base; sem nome deduzido, "segmento 4". */
export function edgeLabel(doc: PatternDocument, e: SeamEdge): string {
  const piece = doc.pieces.find((p) => p.id === e.piece);
  const len = piece ? segmentLengths(piece)[e.segment] : undefined;
  return `${edgeTitle(doc, e)}${len === undefined ? "" : ` (${formatCm(len)} cm)`}`;
}

/** Aceita "4", "+4", "-3", "−3" e "2,5". */
function parseSignedCm(text: string): number | null {
  return parseCmToMm(text.trim().replace(/^\+/, "").replace(/^[−–]/, "-"));
}

type Props = {
  /** O molde em prova, o que se ajusta e se salva (com encolhimento aplicado, o ampliado). */
  doc: PatternDocument;
  /** O molde como a Prova veste (a peça lavada), para os comprimentos mostrados; o mesmo `doc` quando não muda nada. */
  worn: PatternDocument;
  /** A Prova mostra a peça lavada: o valor digitado é o dela, e o molde anda o correspondente. */
  washed?: ShrinkageRecord;
  /** Segmentos do molde que têm borda na Prova. */
  edges: SeamEdge[];
  selected: number | null;
  onSelect: (index: number | null) => void;
  mode: ProvaSaveMode;
  /** O ajuste entrou: a Prova recomeça com o molde novo. */
  onApplied: (doc: PatternDocument, notice: string) => void;
  /**
   * Ver antes de salvar ou de pedir (modos `save` e `request`): o ajuste entra só
   * na tela e a Prova decide depois se grava a versão, pede ou desfaz.
   */
  onPreview?: (doc: PatternDocument, message: string, notice: string, adjustment: FittingAdjustment) => void;
  /** Bordas e valor já escolhidos (a folga por região sugeriu). */
  preset?: AdjustPreset | null;
  disabled: boolean;
};

/**
 * Ajuste pronto para conferir: bordas (índices em `edges`), quanto em mm e de onde veio. `at`: onde cada
 * borda atravessa a região (fração do comprimento, na ordem de `edges`; null = sem lugar só), para mover
 * só aquele trecho; `place` é o nome dele com o artigo ("do joelho").
 */
export type AdjustPreset = { id: number; edges: number[]; mm: number; note: string; at?: (number | null)[]; place?: string };

export function AdjustPanel({ doc, worn, washed, edges, selected, onSelect, mode, onApplied, onPreview, preset = null, disabled }: Props) {
  const presetEdges = preset ? preset.edges.map((i) => edges[i]).filter((e): e is SeamEdge => !!e) : [];
  const presetAt = useMemo(() => {
    const at = new Map<string, number>();
    preset?.edges.forEach((i, k) => {
      const e = edges[i];
      const t = preset.at?.[k];
      if (e && t !== null && t !== undefined) at.set(key(e), t);
    });
    return at;
  }, [preset, edges]);
  const edge = presetEdges[0] ?? (selected === null ? null : (edges[selected] ?? null));
  return (
    <div className={`${ui.card} space-y-3 p-4`} data-adjust>
      <h2 className="text-xs font-medium">Ajustar o molde</h2>
      <label className="block text-xs">
        <span className="text-tinta-suave">Clique numa borda da roupa (ex.: a barra) ou escolha aqui:</span>
        <select
          className={`${ui.input} text-sm`}
          value={preset && presetEdges.length > 0 ? preset.edges[0]! : (selected ?? "")}
          onChange={(e) => onSelect(e.target.value === "" ? null : Number(e.target.value))}
          disabled={edges.length === 0}
          data-edge-select
        >
          <option value="">Nenhuma borda escolhida</option>
          {edges.map((e, i) => (
            <option key={key(e)} value={i}>
              {edgeLabel(worn, e)}
            </option>
          ))}
        </select>
      </label>
      {/* A chave zera o campo e as marcações quando a borda muda. */}
      {edge && (
        <AdjustForm
          key={preset && presetEdges.length > 0 ? `sugestao-${preset.id}` : key(edge)}
          doc={doc}
          worn={worn}
          washed={washed}
          edge={edge}
          mode={mode}
          onApplied={onApplied}
          onPreview={onPreview}
          initialAlso={preset ? presetEdges.slice(1) : undefined}
          initialMm={preset?.mm}
          hint={preset?.note}
          initialAt={presetAt}
          place={preset?.place}
          onCancel={() => onSelect(null)}
          disabled={disabled}
        />
      )}
    </div>
  );
}

function AdjustForm({
  doc,
  worn,
  washed,
  edge,
  mode,
  onApplied,
  onPreview,
  initialAlso,
  initialMm,
  hint,
  initialAt,
  place,
  onCancel,
  disabled,
}: {
  doc: PatternDocument;
  worn: PatternDocument;
  washed?: ShrinkageRecord;
  edge: SeamEdge;
  mode: ProvaSaveMode;
  onApplied: Props["onApplied"];
  onPreview: Props["onPreview"];
  initialAlso?: SeamEdge[];
  initialMm?: number;
  hint?: string;
  initialAt?: ReadonlyMap<string, number>;
  place?: string;
  onCancel: () => void;
  disabled: boolean;
}) {
  // As que continuam a borda pelas costuras e as que a sugestão já trouxe, sem repetir.
  const continuation = useMemo(() => {
    const all = [...(initialAlso ?? []), ...continuationSegments(doc, edge)];
    return all.filter((e, i) => key(e) !== key(edge) && all.findIndex((x) => key(x) === key(e)) === i);
  }, [doc, edge, initialAlso]);
  const [text, setText] = useState(initialMm === undefined ? "" : `${initialMm < 0 ? "-" : ""}${formatCm(Math.abs(initialMm))}`);
  const [also, setAlso] = useState<Set<string>>(() => new Set((initialAlso ?? continuation).map(key)));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Só o trecho: a borda ganha um ponto na altura da região e só ele se move (as pontas ficam). Só aparece se
  // dá certo em todas as bordas da sugestão (no quadril e na coxa, o gancho recusa; perto da cintura, o canto).
  const canLocal = useMemo(
    () => !!initialAt && initialAt.size > 0 && !!place && localAdjustmentWorks(doc, [edge, ...(initialAlso ?? [])], initialAt, initialMm || -1, washed),
    [doc, edge, initialAlso, initialAt, place, initialMm, washed],
  );
  const [onlyHere, setOnlyHere] = useState(canLocal);
  const local = canLocal && onlyHere;

  const mm = parseSignedCm(text);
  const chosen = [edge, ...continuation.filter((e) => also.has(key(e)))];
  const localPlace = local && chosen.some((e) => initialAt!.has(key(e))) ? place : undefined;
  const preview = mm !== null && mm !== 0 ? describeAdjustment(doc, chosen, mm, localPlace, !!washed) : "";
  // Na peça lavada, quanto a borda anda no molde ampliado (a primeira; as outras, conforme o fio delas).
  const inPattern = washed && mm !== null && mm !== 0 ? offsetInPattern(doc, edge, mm, washed, local ? initialAt!.get(key(edge)) : undefined) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mm === null || mm === 0) return setError("Digite quantos cm, por exemplo 4 para alongar ou -3 para encurtar.");
    if (Math.abs(mm) > 500) return setError("Ajuste de até 50 cm por vez.");
    const adjustment = local ? { edges: chosen, mm, at: initialAt, place, washed } : { edges: chosen, mm, washed };
    const result = applyProvaAdjustment(doc, adjustment);
    const why = (s: SeamEdge) => {
      const reason = result.reasons.get(key(s));
      return reason ? `${edgeLabel(worn, s)} (${LOCAL_SKIP_TEXT[reason]})` : edgeLabel(worn, s);
    };
    if (result.applied.length === 0) {
      return setError(
        result.reasons.size > 0
          ? `Não deu para mover só o trecho: ${result.skipped.map(why).join("; ")}. Desmarque "Só na altura" para mover a borda inteira.`
          : "Este segmento não pode ser movido assim (dobra, ou encurtar mais do que a peça mede).",
      );
    }
    const skippedNote = result.skipped.length > 0 ? ` Não deu para mover: ${result.skipped.map(why).join("; ")}.` : "";
    if (mode.kind === "editor") {
      mode.onApply(result.doc, result.message);
      onApplied(result.doc, `Ajuste levado ao molde: ${result.message.replace(/^Prova: /, "")}. Ctrl+Z desfaz; salve no editor.${skippedNote}`);
      return;
    }
    if (mode.kind === "local") {
      onApplied(result.doc, `Ajuste aplicado só na tela: ${result.message.replace(/^Prova: /, "")}.${skippedNote}`);
      return;
    }
    if (mode.kind === "readonly") return;
    if (onPreview) {
      const next = mode.kind === "request" ? "Confira e peça à modelista, ou desfaça." : "Confira e salve ou desfaça.";
      onPreview(result.doc, result.message, `Ajuste em prova na tela: ${result.message.replace(/^Prova: /, "")}. ${next}${skippedNote}`, recordAdjustment(adjustment, result));
      return;
    }
    if (mode.kind !== "save") return;
    setBusy(true);
    const message = result.message + (mode.unsaved ? " (com as alterações do editor)" : "");
    const saved = await mode.onSave(result.doc, message);
    setBusy(false);
    if (!saved.ok) return setError(saved.error);
    onApplied(result.doc, `Versão ${saved.version} salva: ${result.message.replace(/^Prova: /, "")}.${skippedNote}`);
  };

  return (
    <form className="space-y-3" onSubmit={submit} data-adjust-form>
      {hint && (
        <p className="text-[11px] text-tinta-suave" data-adjust-hint>
          {hint}
        </p>
      )}
      <label className="block text-xs">
        <span className="font-medium">Deslocar (cm)</span>
        <input
          className={`${ui.input} text-sm`}
          inputMode="decimal"
          placeholder="ex.: 4 ou -3"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-describedby="ajuste-dica"
          data-adjust-cm
        />
        <span id="ajuste-dica" className="mt-1 block text-[11px] text-tinta-suave">
          Positivo empurra a borda para fora da peça (alonga ou alarga); negativo, para dentro.
          {washed ? " O valor é o da peça lavada." : ""}
        </span>
      </label>

      {continuation.length > 0 && (
        <fieldset className="text-xs">
          <legend className="font-medium">Aplicar também em</legend>
          <p className="text-[11px] text-tinta-suave">
            {hint
              ? "As outras bordas que passam pela região (e as que as continuam pelas costuras)."
              : "Continuam esta borda pelas costuras; sem eles, a costura fica com lados diferentes."}
          </p>
          {continuation.map((c) => (
            <label key={key(c)} className="mt-1 flex items-center gap-2">
              <input
                type="checkbox"
                checked={also.has(key(c))}
                onChange={(e) => {
                  const next = new Set(also);
                  if (e.target.checked) next.add(key(c));
                  else next.delete(key(c));
                  setAlso(next);
                }}
              />
              {edgeLabel(worn, c)}
            </label>
          ))}
        </fieldset>
      )}

      {canLocal && (
        <label className="flex items-start gap-2 text-xs">
          <input type="checkbox" className="mt-0.5" checked={onlyHere} onChange={(e) => setOnlyHere(e.target.checked)} data-adjust-local />
          <span>
            <span className="font-medium">Só na altura {place}</span>
            <span className="block text-[11px] text-tinta-suave">
              A borda ganha um ponto ali, e a borda costurada a ela outro no mesmo lugar; só esse ponto se move e as
              pontas ficam. Sem marcar, a borda inteira se move.
            </span>
          </span>
        </label>
      )}

      {preview && (
        <p className="text-[11px] text-tinta-suave" data-adjust-preview>
          {preview}
        </p>
      )}
      {inPattern !== null && (
        <p className="text-[11px] text-tinta-suave" data-adjust-in-pattern>
          No molde, que está ampliado para o encolhimento, {edgeTitle(doc, edge)} se move {formatCm(Math.abs(inPattern))} cm. A conta é feita sozinha.
        </p>
      )}
      {mode.kind === "save" && mode.unsaved && (
        <p className="text-[11px] text-linha">As alterações não salvas do editor entram junto nesta versão.</p>
      )}
      {mode.kind === "editor" && <p className="text-[11px] text-tinta-suave">O ajuste muda o molde no editor ao lado; ainda não salva versão.</p>}
      {mode.kind === "local" && <p className="text-[11px] text-tinta-suave">Na demonstração, o ajuste vale só nesta tela.</p>}
      {mode.kind === "request" && (
        <p className="text-[11px] text-tinta-suave" data-adjust-request-hint>
          O ajuste entra só na tela. {mode.request.blocked ?? "Depois de conferir, peça à modelista: quem salva a versão é ela."}
        </p>
      )}
      {mode.kind === "readonly" && <p className="text-[11px] text-tinta-suave">Só donos, admins e modelistas salvam ajustes no molde.</p>}
      {error && (
        <p className={`${ui.error} text-xs`} role="alert">
          {error}
        </p>
      )}

      <div className="flex gap-2">
        <button type="submit" className={`${ui.buttonPrimary} flex-1`} disabled={disabled || busy || mode.kind === "readonly"}>
          {mode.kind === "save"
            ? onPreview
              ? "Ver na Prova"
              : busy
                ? "Salvando…"
                : `Salvar como versão ${mode.nextVersion}`
            : mode.kind === "editor"
              ? "Aplicar no molde"
              : mode.kind === "request"
                ? "Ver na Prova"
                : "Aplicar na Prova"}
        </button>
        <button type="button" className={ui.buttonGhost} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
