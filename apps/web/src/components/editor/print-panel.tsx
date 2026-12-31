"use client";

import { imageData, oppositeSpot, PRINT_NAME_MAX, PRINT_PLACE_NAME, printOnView, printsOf, AREA_SIDE_MAX, AREA_SIDE_MIN, type PairMode, type PatternDocument, type PrintAlign, type PrintPlaceId } from "@alinhavo/geometry";
import { useRef } from "react";
import { formatCm } from "@/lib/units";
import { CmField, TextField } from "../fields";
import { ui } from "../ui";
import type { PrintDrop, PrintMode } from "./use-print-mode";

const ALIGN: { id: PrintAlign; name: string }[] = [
  { id: "esquerda", name: "Esquerda" },
  { id: "meio", name: "Meio" },
  { id: "direita", name: "Direita" },
  { id: "alto", name: "Alto" },
  { id: "baixo", name: "Baixo" },
];

const chip = "rounded-lg border border-tinta/20 px-2.5 py-1.5 text-xs transition hover:border-tinta hover:bg-papel-escuro disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:min-h-11";
const icon = "grid size-7 place-items-center rounded-md text-tinta-suave transition hover:bg-papel-escuro hover:text-tinta disabled:opacity-30 pointer-coarse:size-9";

/** Painel do modo Estampa: pôr arte, os lugares prontos, a arte escolhida e as camadas de cada peça. */
export function PrintPanel({ doc, mode }: { doc: PatternDocument; mode: PrintMode }) {
  const { views, view, print, placeIds, busy, editable, actions, selection } = mode;
  const fileRef = useRef<HTMLInputElement>(null);
  /** O que a próxima imagem faz: entra num lugar, ou troca a da arte escolhida. */
  const purpose = useRef<{ drop: PrintDrop } | "replace">({ drop: null });
  const pick = (p: { drop: PrintDrop } | "replace") => {
    purpose.current = p;
    fileRef.current?.click();
  };
  const place = (id: PrintPlaceId) => (print ? actions.sendTo(id) : pick({ drop: { place: id } }));
  const across = view && print ? oppositeSpot(doc, view, print.id) : null;
  const paired = view?.source.cutPair === true && view.source.fold === undefined;
  const pieces = doc.pieces.filter((p) => printsOf(p).length > 0);

  return (
    <div className="space-y-4" data-print-panel>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        aria-label="Imagem da estampa"
        data-print-file
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          if (purpose.current === "replace") void mode.replaceFile(file);
          else void mode.addFile(file, purpose.current.drop);
        }}
      />

      {editable && (
        <div className={`${ui.card} space-y-3 p-4`}>
          <button type="button" className={`${ui.buttonPrimary} w-full`} disabled={busy || views.length === 0} onClick={() => pick({ drop: null })} data-print-add>
            {busy ? "Preparando a imagem…" : "+ Arte nova"}
          </button>
          <p className="text-xs text-tinta-suave pointer-coarse:hidden">Ou solte o arquivo em cima da peça, ou cole com Ctrl+V. PNG, JPEG ou WebP.</p>
          {placeIds.length > 0 && (
            <div>
              <h3 className="text-xs font-medium">{print ? "Levar a arte escolhida para" : "Pôr arte nova em"}</h3>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {placeIds.map((id) => (
                  <button key={id} type="button" className={chip} disabled={busy} onClick={() => place(id)} data-print-place={id}>
                    {PRINT_PLACE_NAME[id]}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {view && print && (
        <div className={`${ui.card} space-y-3 p-4`} data-print-inspector>
          <div className="flex items-baseline justify-between gap-2">
            <h2 className={ui.eyebrow}>Arte escolhida</h2>
            <span className="truncate text-xs text-tinta-suave">{view.name}</span>
          </div>
          <TextField label="Nome" value={print.name ?? ""} maxLength={PRINT_NAME_MAX} disabled={!editable} onCommit={actions.rename} />
          <div className="grid grid-cols-2 gap-2">
            <CmField label="Largura" valueMm={print.width} min={AREA_SIDE_MIN} max={AREA_SIDE_MAX} disabled={!editable} onCommit={(mm) => mm !== null && actions.scale("width", mm)} />
            <CmField label="Altura" valueMm={print.height} min={AREA_SIDE_MIN} max={AREA_SIDE_MAX} disabled={!editable} onCommit={(mm) => mm !== null && actions.scale("height", mm)} />
          </div>
          {editable && (
            <>
              <div role="group" aria-label="Encostar na peça">
                <h3 className="text-xs font-medium">Encostar na peça</h3>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {ALIGN.map((a) => (
                    <button key={a.id} type="button" className={chip} onClick={() => actions.align(a.id)} data-print-align={a.id}>
                      {a.name}
                    </button>
                  ))}
                  <button type="button" className={chip} onClick={actions.turn} data-print-turn>
                    Girar 90°
                  </button>
                </div>
              </div>
              {paired && (
                <label className="block text-xs">
                  <span className="font-medium">No par</span>
                  <select className={`${ui.input} mt-1 py-1.5 text-sm`} value={print.pairMode ?? ""} onChange={(e) => actions.pairMode((e.target.value || undefined) as PairMode | undefined)} data-print-pair>
                    <option value="">Nas duas peças, sem espelhar</option>
                    <option value="espelhar">Nas duas, espelhada na outra</option>
                    <option value="esquerda">Só na esquerda do corpo</option>
                    <option value="direita">Só na direita do corpo</option>
                  </select>
                </label>
              )}
              {across && (
                <button type="button" className={`${ui.buttonGhost} w-full`} onClick={actions.copyAcross} title="Na mesma altura da barra e do mesmo lado do corpo: a faixa continua na lateral" data-print-across>
                  {across.side === "costas" ? "Copiar para as costas" : "Copiar para a frente"}
                </button>
              )}
              <button type="button" className={`${ui.buttonGhost} w-full`} disabled={busy} onClick={() => pick("replace")}>
                Trocar a imagem
              </button>
            </>
          )}
        </div>
      )}

      <div className={`${ui.card} space-y-3 p-4`} data-print-layers>
        <h2 className={ui.eyebrow}>Camadas</h2>
        {pieces.length === 0 && <p className="text-xs text-tinta-suave">{views.length === 0 ? "Crie uma parte no Molde para pôr a estampa." : "Nenhuma arte ainda."}</p>}
        {pieces.map((p) => {
          const list = printsOf(p);
          return (
            <section key={p.id} aria-label={p.name}>
              <h3 className="text-xs font-medium">{p.name}</h3>
              <ul className="mt-1 space-y-1">
                {/* A de cima da lista é a que fica por cima no tecido. */}
                {list.toReversed().map((f, n) => {
                  const name = f.name || `Arte ${list.length - n}`;
                  const chosen = selection?.finishId === f.id && view?.pieceId === p.id;
                  const on = views.find((v) => v.pieceId === p.id && printOnView(v, f.id));
                  return (
                    <li key={f.id} className={`flex flex-wrap items-center gap-x-1 rounded-lg border p-1 ${chosen ? "border-linha bg-linha/5" : "border-tinta/10"}`} data-print-layer={f.id}>
                      <button type="button" className="flex min-w-24 flex-1 items-center gap-2 text-left text-xs" onClick={() => on && mode.setSelection({ key: on.key, finishId: f.id })} aria-pressed={chosen}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- imagem que já está dentro do molde (data URL) */}
                        <img src={imageData(doc.images, f.imageId)} alt="" className={`size-9 shrink-0 rounded border border-tinta/10 bg-papel-escuro object-contain ${f.hidden ? "opacity-30" : ""}`} />
                        <span className="min-w-0">
                          <span className={`block truncate ${f.hidden ? "text-tinta-suave line-through" : ""}`}>{name}</span>
                          <span className="block text-[11px] text-tinta-suave">
                            {formatCm(f.width)} × {formatCm(f.height)} cm{f.pairMode === "esquerda" || f.pairMode === "direita" ? ` · só na ${f.pairMode}` : ""}
                          </span>
                        </span>
                      </button>
                      {editable && (
                        <span className="flex">
                          <LayerButton label={`${f.hidden ? "Mostrar" : "Esconder"} ${name}`} onClick={() => mode.layers.hide(p.id, f.id, !f.hidden)} name="esconder">
                            <path d="M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5Z" />
                            {f.hidden ? <path d="M3 17 17 3" /> : <circle cx="10" cy="10" r="2.2" />}
                          </LayerButton>
                          <LayerButton label={`Pôr ${name} mais para cima`} disabled={n === 0} onClick={() => mode.layers.move(p.id, f.id, "cima")} name="subir">
                            <path d="M10 16V4M5 9l5-5 5 5" />
                          </LayerButton>
                          <LayerButton label={`Pôr ${name} mais para baixo`} disabled={n === list.length - 1} onClick={() => mode.layers.move(p.id, f.id, "baixo")} name="descer">
                            <path d="M10 4v12M5 11l5 5 5-5" />
                          </LayerButton>
                          <LayerButton label={`Copiar ${name}`} onClick={() => mode.layers.duplicate(p.id, f.id)} name="copiar">
                            <path d="M7 7h9v9H7zM4 13V4h9" />
                          </LayerButton>
                          <LayerButton label={`Apagar ${name}`} onClick={() => mode.layers.remove(p.id, f.id)} name="apagar">
                            <path d="M4 6h12M8 6V4h4v2M6 6l.7 10h6.6L14 6" />
                          </LayerButton>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function LayerButton({ label, name, disabled, onClick, children }: { label: string; name: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className={icon} aria-label={label} title={label} disabled={disabled} onClick={onClick} data-print-action={name}>
      <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {children}
      </svg>
    </button>
  );
}
