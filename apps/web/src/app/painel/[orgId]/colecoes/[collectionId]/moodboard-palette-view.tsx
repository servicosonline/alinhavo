"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { readHexColor, type CollectionPaletteColor } from "@/lib/collection";
import { suggestCollectionMoodboardAndPalette, updateCollectionMoodboardAndPalette } from "../actions";

type FabricOption = {
  id: string;
  name: string;
  composition: string | null;
  width_mm: number | null;
  weight_gsm: number | null;
};

export function MoodboardPaletteView({
  orgId,
  collectionId,
  canEdit,
  moodboardNotes,
  colorPalette,
  fabricPaletteIds,
  allFabrics,
}: {
  orgId: string;
  collectionId: string;
  canEdit: boolean;
  moodboardNotes: string | null;
  colorPalette: CollectionPaletteColor[];
  fabricPaletteIds: string[];
  allFabrics: FabricOption[];
}) {
  const [notes, setNotes] = useState(moodboardNotes ?? "");
  const [colors, setColors] = useState<CollectionPaletteColor[]>(
    colorPalette.length > 0
      ? colorPalette
      : [
          { name: "Cru Natural", hex: "#F3EFE6", pantone: "11-0105 TCX" },
          { name: "Azul Noite", hex: "#1B2A4A", pantone: "19-4024 TCX" },
        ],
  );
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiPending, startAi] = useTransition();
  const [state, action, pending] = useActionState(
    updateCollectionMoodboardAndPalette.bind(null, orgId, collectionId),
    undefined,
  );
  const selectedFabrics = allFabrics.filter((f) => fabricPaletteIds.includes(f.id));

  const handleAiSuggest = () => {
    setAiError(null);
    startAi(async () => {
      try {
        const res = await suggestCollectionMoodboardAndPalette(orgId, collectionId, notes);
        if (!res.ok) {
          setAiError(res.error);
          return;
        }
        setNotes(res.suggestion.moodboardNotes);
        setColors(res.suggestion.colors);
      } catch (err) {
        // A ação manda para /entrar quando a sessão cai: isso segue. O resto é queda de rede ou tempo esgotado.
        unstable_rethrow(err);
        setAiError("A IA não respondeu. Confira a conexão e tente de novo.");
      }
    });
  };

  return (
    <div className="space-y-6" data-section="cartela-moodboard">
      <section className={`${ui.card} space-y-4`} aria-labelledby="gate2-heading">
        <div>
          <h2 id="gate2-heading" className={ui.h2}>
            Moodboard, cartela de cores e cartela de tecidos
          </h2>
          <p className="mt-1 text-xs text-tinta-suave">
            Direção criativa da coleção, cartela oficial de cores (com HEX e referência Pantone) e seleção de tecidos aprovados para os modelos.
          </p>
        </div>

        {colorPalette.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-3 md:grid-cols-4" data-palette-swatches>
            {colorPalette.map((c, idx) => (
              <div
                key={`${c.name}-${idx}`}
                className="flex items-center gap-3 rounded-lg border border-tinta/15 bg-papel/50 p-2.5"
                data-palette-swatch={c.name}
              >
                <span
                  className="h-9 w-9 shrink-0 rounded-md border border-tinta/20 shadow-inner"
                  style={{ backgroundColor: c.hex }}
                  aria-hidden
                />
                <div className="min-w-0 text-xs">
                  <p className="truncate font-medium text-tinta">{c.name}</p>
                  <p className="font-mono text-[11px] text-tinta-suave">
                    {c.hex}
                    {c.pantone ? ` · ${c.pantone}` : ""}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}

        {!canEdit ? (
          <div className="space-y-4 text-sm">
            <div>
              <p className="font-medium text-tinta">Conceito e direção criativa (moodboard)</p>
              <p className="mt-1 whitespace-pre-line text-tinta-suave">
                {moodboardNotes?.trim() || "Nenhum conceito registrado ainda."}
              </p>
            </div>
            <div>
              <p className="font-medium text-tinta">Cartela de tecidos selecionados ({selectedFabrics.length})</p>
              {selectedFabrics.length === 0 ? (
                <p className="mt-1 text-tinta-suave">Nenhum tecido vinculado à cartela desta coleção.</p>
              ) : (
                <ul className="mt-1 list-disc space-y-1 pl-5 text-tinta-suave">
                  {selectedFabrics.map((f) => (
                    <li key={f.id}>
                      <strong className="text-tinta">{f.name}</strong>
                      {f.composition ? ` · ${f.composition}` : ""}
                      {f.width_mm ? ` · ${(f.width_mm / 10).toFixed(0)} cm` : ""}
                      {f.weight_gsm ? ` · ${f.weight_gsm} g/m²` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : (
          <ActionForm
            action={action}
            state={state}
            pending={pending}
            resetOnOk={false}
            className="space-y-5"
            data-form="cartela-moodboard"
            // Editou à mão ou salvou: o erro da IA não vale mais.
            onChange={() => setAiError(null)}
            onSubmitCapture={() => setAiError(null)}
          >
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="moodboard-notes-input" className={ui.label}>
                  Conceito, tema, referências visuais e direção criativa (moodboard)
                </label>
                <button
                  type="button"
                  disabled={aiPending}
                  onClick={handleAiSuggest}
                  className={ui.buttonGhost}
                  data-action="sugerir-moodboard-ia"
                >
                  {aiPending ? "Consultando IA…" : "Sugerir direção e cartela com IA"}
                </button>
              </div>
              <textarea
                id="moodboard-notes-input"
                name="moodboard_notes"
                rows={4}
                maxLength={4000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Descreva a inspiração da coleção, silhuetas-chave, texturas, acabamentos e links de referências visuais…"
                className={ui.input}
              />
              {aiError && (
                <div className="flex flex-wrap items-center gap-2" data-erro-ia>
                  <p className={`${ui.error} text-xs`} role="alert">
                    {aiError}
                  </p>
                  <button type="button" disabled={aiPending} onClick={handleAiSuggest} className={ui.buttonGhost} data-action="tentar-ia-de-novo">
                    Tentar de novo
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={ui.label}>Cartela de cores da coleção</span>
                <button
                  type="button"
                  className={ui.buttonGhost}
                  onClick={() => {
                    setAiError(null);
                    setColors((prev) => [...prev, { name: "", hex: "#1B2A4A", pantone: "" }]);
                  }}
                >
                  + Adicionar cor
                </button>
              </div>
              <div className="space-y-2">
                {colors.map((c, i) => (
                  <div key={i} className="grid gap-2 sm:grid-cols-[2fr_1fr_1.5fr_auto] sm:items-end">
                    <label className="block">
                      <span className="text-xs text-tinta-suave">Nome da cor</span>
                      <input
                        name="color_name"
                        value={c.name}
                        maxLength={60}
                        placeholder="Ex.: Terracota Sol"
                        onChange={(e) => setColors((prev) => prev.map((item, idx) => (idx === i ? { ...item, name: e.target.value } : item)))}
                        className={ui.input}
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs text-tinta-suave">Cor (#HEX)</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          aria-label={`Seletor de cor ${i + 1}`}
                          value={readHexColor(c.hex) ?? "#FFFFFF"}
                          onChange={(e) => setColors((prev) => prev.map((item, idx) => (idx === i ? { ...item, hex: e.target.value.toUpperCase() } : item)))}
                          className="h-9 w-10 cursor-pointer rounded border border-tinta/25 bg-white p-0.5"
                        />
                        <input
                          name="color_hex"
                          value={c.hex}
                          maxLength={9}
                          placeholder="#C85A32"
                          aria-invalid={!readHexColor(c.hex)}
                          onChange={(e) => setColors((prev) => prev.map((item, idx) => (idx === i ? { ...item, hex: e.target.value.toUpperCase() } : item)))}
                          className={ui.input}
                        />
                      </div>
                      {!readHexColor(c.hex) && <span className="mt-1 block text-xs text-linha">Escolha a cor ou escreva o código, como #C85A32.</span>}
                    </label>
                    <label className="block">
                      <span className="text-xs text-tinta-suave">Pantone / Referência</span>
                      <input
                        name="color_pantone"
                        value={c.pantone ?? ""}
                        maxLength={40}
                        placeholder="Ex.: 16-1529 TCX"
                        onChange={(e) => setColors((prev) => prev.map((item, idx) => (idx === i ? { ...item, pantone: e.target.value } : item)))}
                        className={ui.input}
                      />
                    </label>
                    <button
                      type="button"
                      className={ui.buttonGhost}
                      onClick={() => {
                        setAiError(null);
                        setColors((prev) => prev.filter((_, idx) => idx !== i));
                      }}
                    >
                      Remover
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <fieldset className="space-y-2">
              <legend className={ui.label}>Cartela de tecidos da coleção</legend>
              {allFabrics.length === 0 ? (
                <p className="text-xs text-tinta-suave">Nenhum tecido cadastrado na biblioteca ainda. Cadastre em Tecidos para montar a cartela.</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {allFabrics.map((f) => (
                    <label key={f.id} className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-tinta/15 bg-papel/40 p-2.5 text-xs">
                      <input
                        type="checkbox"
                        name="fabric_palette_id"
                        value={f.id}
                        defaultChecked={fabricPaletteIds.includes(f.id)}
                        className="mt-0.5 h-4 w-4 accent-tinta"
                      />
                      <span>
                        <strong className="font-medium text-tinta">{f.name}</strong>
                        {f.composition ? ` · ${f.composition}` : ""}
                        {f.width_mm ? ` · ${(f.width_mm / 10).toFixed(0)} cm` : ""}
                        {f.weight_gsm ? ` · ${f.weight_gsm} g/m²` : ""}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </fieldset>

            <div className="flex flex-wrap items-center gap-3">
              <SubmitButton pendingText="Salvando cartela…">Salvar cartela e moodboard</SubmitButton>
              {state?.error && <p className={`${ui.error} text-sm`} role="alert">{state.error}</p>}
              {state?.ok && <p className={`${ui.success} text-sm`} role="status">{state.ok}</p>}
            </div>
          </ActionForm>
        )}
      </section>
    </div>
  );
}
