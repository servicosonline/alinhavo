"use client";

import { FABRICS } from "@alinhavo/cloth";
import { useEffect, useRef, useState } from "react";
import { ui } from "@/components/ui";
import { todayInBrazil } from "@/lib/collection";
import { readRuler, rulerKey, rulerProblemText, rulerResultText, rulerWarnings, type RulerInput } from "@/lib/fabric-ruler";
import { DEFAULT_PRESET, isFabricPreset } from "@/lib/prova/fabric-options";
import { runRuler } from "@/lib/prova/ruler-runner";
import { formatCm } from "@/lib/units";

export type SavedRuler = {
  ruler_overhang_mm: number | null;
  ruler_drop_warp_mm: number | null;
  ruler_drop_weft_mm: number | null;
  ruler_measured_on: string | null;
  bending_length_mm: number | null;
};

/** O cálculo pronto, preso à medida de que saiu (`key`): mexeu num campo, ele deixa de valer. */
type Result = { key: string; bendingLengthMm: number; warnings: string[] };

const cmText = (mm: number | null) => (mm === null ? "" : formatCm(Number(mm)));
const EMPTY: RulerInput = { overhang: "", warp: "", weft: "" };

/**
 * Teste da régua (docs/10, fase E), dentro do formulário do tecido: as medidas
 * vão nos campos e o resultado num campo escondido, que só sai preenchido
 * quando é o resultado do que está escrito. `onActive` diz se é ele que vale
 * no lugar do caimento de 1 a 5.
 */
export function RulerTest({ saved, preset: presetId, canEdit, onActive }: { saved: SavedRuler; preset: string | null; canEdit: boolean; onActive: (active: boolean) => void }) {
  const [input, setInput] = useState<RulerInput>({ overhang: cmText(saved.ruler_overhang_mm), warp: cmText(saved.ruler_drop_warp_mm), weft: cmText(saved.ruler_drop_weft_mm) });
  const [day, setDay] = useState(saved.ruler_measured_on ?? "");
  const [result, setResult] = useState<Result | null>(() => {
    const read = readRuler({ overhang: cmText(saved.ruler_overhang_mm), warp: cmText(saved.ruler_drop_warp_mm), weft: cmText(saved.ruler_drop_weft_mm) });
    return saved.bending_length_mm !== null && read && "measure" in read
      ? { key: rulerKey(read.measure), bendingLengthMm: Number(saved.bending_length_mm), warnings: [] }
      : null;
  });
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const cancel = useRef<(() => void) | null>(null);
  useEffect(() => () => cancel.current?.(), []);

  const preset = isFabricPreset(presetId) ? presetId : DEFAULT_PRESET;
  const read = readRuler(input);
  const current = result && read && "measure" in read && rulerKey(read.measure) === result.key ? result : null;
  const blank = read === null;
  const isSaved = current !== null && current.bendingLengthMm === Number(saved.bending_length_mm) && input.overhang === cmText(saved.ruler_overhang_mm) && input.warp === cmText(saved.ruler_drop_warp_mm) && input.weft === cmText(saved.ruler_drop_weft_mm);
  const active = current !== null;
  useEffect(() => onActive(active), [active, onActive]);

  const halt = () => {
    cancel.current?.();
    cancel.current = null;
    setRunning(false);
    setError(null);
  };
  const edit = (patch: Partial<RulerInput>) => {
    halt();
    setInput((i) => ({ ...i, ...patch }));
  };
  const calculate = () => {
    halt();
    if (!read) return setError("Preencha as três medidas para calcular.");
    if ("error" in read) return setError(read.error);
    const { measure } = read;
    setRunning(true);
    cancel.current = runRuler(
      { preset, measure },
      (r) => {
        halt();
        if ("problem" in r) return setError(rulerProblemText(r.problem));
        setResult({ key: rulerKey(measure), bendingLengthMm: r.fit.bendingLengthMm, warnings: rulerWarnings(r.fit, measure.overhangMm) });
        setDay((d) => d || todayInBrazil());
      },
      (message) => {
        halt();
        setError(message);
      },
    );
  };

  const field = (name: string, key: keyof RulerInput, label: string, placeholder: string) => (
    <label className="block">
      <span className={ui.label}>{label}</span>
      <input name={name} inputMode="decimal" value={input[key]} onChange={(e) => edit({ [key]: e.target.value })} placeholder={placeholder} className={ui.input} />
    </label>
  );

  return (
    <div className="space-y-4 rounded-xl border border-tinta/10 bg-papel p-4 sm:col-span-3" data-fabric-ruler>
      <div>
        <h3 className="font-medium text-tinta">Teste da régua: o caimento medido</h3>
        <p className="mt-1 text-xs text-tinta-suave">
          Em 15 minutos, com uma régua e uma mesa, a Prova passa a usar o caimento do seu tecido no lugar da escala de 1 a 5.
        </p>
      </div>

      {canEdit && (
        <details className="text-sm" data-ruler-help>
          <summary className="cursor-pointer font-medium text-costura">Como medir</summary>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-tinta-suave">
            <li>Corte duas tiras de 2,5 × 25 cm: uma no comprimento do fio e outra na trama. Deixe-as abertas, sem vinco.</li>
            <li>
              Deite a tira na mesa com a ponta para fora da borda: <strong>10 cm</strong> em tecido armado (jeans, sarja),{" "}
              <strong>6 cm</strong> em tecido médio (tricoline, linho) ou <strong>4 cm</strong> em tecido fluido (malha, viscose). Use o mesmo tanto nas duas tiras.
            </li>
            <li>Ponha um livro sobre a tira, encostado na borda da mesa, para ela não levantar.</li>
            <li>Com a régua em pé, meça quanto a ponta caiu abaixo do tampo. Vire a tira do avesso, meça de novo e use a média dos dois lados.</li>
            <li>
              Se a ponta pender quase reta, a régua não distingue o tecido: deixe menos para fora (até 4 cm) e meça as duas de novo. Se quase não cair, deixe mais.
            </li>
          </ol>
        </details>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {field("rulerOverhang", "overhang", "Tira para fora da mesa (cm)", "Ex.: 10")}
        {field("rulerDropWarp", "warp", "Queda da ponta no fio (cm)", "Ex.: 7,5")}
        {field("rulerDropWeft", "weft", "Queda da ponta na trama (cm)", "Ex.: 7,8")}
        <label className="block">
          <span className={ui.label}>Dia da medida</span>
          <input type="date" name="rulerMeasuredOn" value={day} onChange={(e) => setDay(e.target.value)} className={ui.input} />
        </label>
      </div>
      <input type="hidden" name="bendingLength" value={current ? String(current.bendingLengthMm) : ""} />

      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={ui.buttonSecondary} onClick={calculate} disabled={running || blank}>
            {running ? "Calculando…" : "Calcular o caimento"}
          </button>
          {!blank && (
            <button
              type="button"
              className={ui.buttonGhost}
              onClick={() => {
                edit(EMPTY);
                setResult(null);
                setDay("");
              }}
            >
              Apagar a medida
            </button>
          )}
        </div>
      )}

      {error && (
        <p className={ui.error} role="alert">
          {error}
        </p>
      )}
      <div className="space-y-1.5 text-sm" role="status" data-ruler-status={current ? "medida" : "escala"}>
        {running ? (
          <p className="text-tinta-suave">Procurando o tecido que cai como a sua tira. Leva alguns segundos, mais no celular.</p>
        ) : current ? (
          <>
            <p className="font-medium text-tinta">
              {rulerResultText(current.bendingLengthMm, FABRICS[preset])}
            </p>
            <p className="text-xs text-tinta-suave">
              Comprimento de flexão: {formatCm(current.bendingLengthMm)} cm (quanto maior, mais armado).{" "}
              {isSaved ? "É esta medida que vale na Prova, no lugar do caimento de 1 a 5." : "Salve o tecido para a Prova usar esta medida no lugar do caimento de 1 a 5."}
            </p>
            {current.warnings.map((w) => (
              <p key={w} className="text-xs text-linha">
                {w}
              </p>
            ))}
          </>
        ) : blank ? (
          <p className="text-xs text-tinta-suave">
            {saved.bending_length_mm !== null
              ? "Medida apagada. Salve o tecido para a Prova voltar ao caimento de 1 a 5."
              : "Sem medida: na Prova vale o caimento de 1 a 5 escolhido acima ou, sem ele, o do comportamento."}
          </p>
        ) : (
          <p className="text-xs text-tinta-suave">Calcule o caimento para poder salvar esta medida.</p>
        )}
      </div>
    </div>
  );
}
