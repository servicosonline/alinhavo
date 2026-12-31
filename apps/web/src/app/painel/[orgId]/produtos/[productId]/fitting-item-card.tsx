"use client";

/** Um ajuste da prova: onde, lado, o que fazer, quanto, foto com o ponto e recado. */
import { ui } from "@/components/ui";
import type { DraftItem, FittingPatternBlock } from "@/lib/fitting-draft";
import {
  FITTING_ACTION_LABEL,
  FITTING_ACTIONS,
  FITTING_ITEM_NOTE_MAX,
  FITTING_MM_PRESETS,
  FITTING_REGION_LABEL,
  FITTING_REGIONS,
  FITTING_SIDE_LABEL,
  FITTING_SIDES,
  fittingItemText,
  fittingMeasure,
} from "@/lib/fitting-requests";
import { formatCm, parseCmToMm } from "@/lib/units";
import { FittingPhotoPoint } from "./fitting-photo-point";

export type LocalPhoto = { id: string; url: string; blob: Blob; ext: "webp" | "jpg" };

const chip =
  "flex min-h-11 items-center rounded-full border border-tinta/25 bg-white px-3.5 text-sm select-none peer-checked:border-tinta peer-checked:bg-tinta peer-checked:text-papel peer-focus-visible:ring-2 peer-focus-visible:ring-costura";

function Chips<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  options: readonly (readonly [T, string])[];
  value: T | "";
  onChange: (v: T) => void;
}) {
  return (
    <fieldset>
      <legend className={ui.label}>{legend}</legend>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {options.map(([id, label]) => (
          <label key={id} className="cursor-pointer">
            <input type="radio" className="peer sr-only" name={name} value={id} checked={value === id} onChange={() => onChange(id)} />
            <span className={chip}>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** O ajuste por extenso; enquanto falta escolher, o que falta. */
export function draftItemText(i: DraftItem): string {
  if (!i.region || !i.action) return `Falta escolher ${!i.region ? "onde é" : "o que fazer"}.`;
  const mm = i.cm.trim() ? parseCmToMm(i.cm) : null;
  if (i.cm.trim() && (mm === null || mm <= 0)) return "Confira o valor em cm.";
  return fittingItemText({ region: i.region, side: i.side, action: i.action, label: null, mm, measure: mm === null ? null : fittingMeasure(i.action, i.side) });
}

export function FittingItemCard({
  number,
  title,
  item,
  open,
  regions,
  allRegions,
  onShowAll,
  photos,
  onChange,
  onOpen,
  onRemove,
}: {
  number: number;
  /** No lugar do número (o ajuste novo de um "Ainda não"). */
  title?: string;
  item: DraftItem;
  open: boolean;
  regions: FittingPatternBlock["regions"];
  allRegions: boolean;
  onShowAll: () => void;
  photos: LocalPhoto[];
  onChange: (patch: Partial<DraftItem>) => void;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const id = `ajuste-${item.key}`;
  const photoIndex = photos.findIndex((p) => p.id === item.photo);
  const photo = photos[photoIndex];
  // As do molde primeiro; a já escolhida nunca some.
  const short = regions.length > 0 && !allRegions;
  const shown = short
    ? FITTING_REGIONS.filter((r) => regions.includes(r) || r === item.region)
    : [...regions, ...FITTING_REGIONS.filter((r) => !regions.includes(r))];
  const mm = item.cm.trim() ? parseCmToMm(item.cm) : null;

  return (
    <li className="rounded-xl border border-tinta/15 bg-papel/40 p-3" data-draft-item={number}>
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-sm font-medium wrap-anywhere" data-draft-item-text>
          {title ?? `${number}. `}
          {draftItemText(item)}
          {!open && photo && <span className="block text-xs font-normal text-tinta-suave">Foto {photoIndex + 1}</span>}
          {!open && item.note && <span className="block text-xs font-normal text-tinta-suave">“{item.note}”</span>}
        </p>
        <span className="flex shrink-0 gap-3 text-sm">
          {!open && (
            <button type="button" className="min-h-9 underline underline-offset-2" onClick={onOpen} aria-label={`Editar o ajuste ${number}`}>
              Editar
            </button>
          )}
          <button type="button" className="min-h-9 underline underline-offset-2 hover:text-linha" onClick={onRemove} aria-label={`Tirar o ajuste ${number}`}>
            Tirar
          </button>
        </span>
      </div>
      {open && (
        <div className="mt-3 space-y-3">
          <Chips
            legend="Onde"
            name={`${id}-onde`}
            options={shown.map((r) => [r, FITTING_REGION_LABEL[r]] as const)}
            value={item.region}
            onChange={(region) => onChange({ region })}
          />
          {short && (
            <button type="button" className="min-h-9 text-sm underline underline-offset-2" onClick={onShowAll}>
              Ver todas as regiões
            </button>
          )}
          <Chips legend="Lado" name={`${id}-lado`} options={FITTING_SIDES.map((s) => [s, FITTING_SIDE_LABEL[s]] as const)} value={item.side} onChange={(side) => onChange({ side })} />
          <Chips
            legend="O que fazer"
            name={`${id}-acao`}
            options={FITTING_ACTIONS.map((a) => [a, FITTING_ACTION_LABEL[a]] as const)}
            value={item.action}
            onChange={(action) => onChange({ action })}
          />
          <fieldset>
            <legend className={ui.label}>Quanto (cm)</legend>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {FITTING_MM_PRESETS.map((v) => (
                <span key={v}>
                  <input
                    type="radio"
                    id={`${id}-cm-${v}`}
                    className="peer sr-only"
                    name={`${id}-cm`}
                    checked={mm === v}
                    onChange={() => onChange({ cm: formatCm(v) })}
                  />
                  <label htmlFor={`${id}-cm-${v}`} className={`${chip} cursor-pointer`}>
                    {formatCm(v)}
                  </label>
                </span>
              ))}
              <label className="cursor-pointer">
                <input type="radio" className="peer sr-only" name={`${id}-cm`} checked={!item.cm.trim()} onChange={() => onChange({ cm: "" })} />
                <span className={chip}>Não sei</span>
              </label>
            </div>
            <label className="mt-2 block max-w-40">
              <span className="text-xs text-tinta-suave">Outro valor</span>
              <input inputMode="decimal" value={item.cm} onChange={(e) => onChange({ cm: e.target.value })} maxLength={8} placeholder="Ex.: 1,5" className={ui.input} />
            </label>
          </fieldset>
          {photos.length > 0 && (
            <>
              <Chips
                legend="Foto"
                name={`${id}-foto`}
                options={[["nenhuma", "Sem foto"] as const, ...photos.map((p, i) => [p.id, `Foto ${i + 1}`] as const)]}
                value={photo ? photo.id : "nenhuma"}
                onChange={(v) => onChange({ photo: v === "nenhuma" ? null : v, x: null, y: null })}
              />
              {photo && (
                <FittingPhotoPoint
                  src={photo.url}
                  label={`foto ${photoIndex + 1}`}
                  point={item.x !== null && item.y !== null ? { x: item.x, y: item.y } : null}
                  onChange={(p) => onChange({ x: p?.x ?? null, y: p?.y ?? null })}
                />
              )}
            </>
          )}
          <label className="block">
            <span className={ui.label}>{item.region === "outro" || item.action === "outro" ? "Recado (obrigatório em “outro”)" : "Recado (opcional)"}</span>
            <textarea value={item.note} onChange={(e) => onChange({ note: e.target.value })} maxLength={FITTING_ITEM_NOTE_MAX} rows={2} className={ui.input} />
          </label>
        </div>
      )}
    </li>
  );
}
