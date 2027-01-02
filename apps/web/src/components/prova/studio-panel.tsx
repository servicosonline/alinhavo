import { BACKDROP_TONES, BACKDROPS, LIGHT_SIDE_MAX, WRINKLE_LEVELS, type BackdropId, type StudioSettings } from "@/lib/prova/studio";
import { REAL_SKIN_IN_SHOTS, SKIN_LOOKS, type SkinToneId } from "@/lib/prova/skin";
import { ui } from "../ui";

type Props = { value: StudioSettings; onChange: (next: StudioSettings) => void; disabled?: boolean; /** O corpo na tela mostra a pele: é o realista, em qualidade Alta. */ skin?: boolean };

/** Controles do estúdio na vista Tecido: tom de pele, rugas, fundo, cor da parede, lado da luz e "só a peça". */
export function StudioPanel({ value, onChange, disabled, skin }: Props) {
  return (
    <fieldset className="space-y-2 border-t border-tinta/10 pt-3 text-xs" disabled={disabled} data-studio={value.backdrop}>
      <legend className="sr-only">Estúdio</legend>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={value.garmentOnly}
          onChange={(e) => onChange({ ...value, garmentOnly: e.target.checked })}
          data-garment-only
        />
        <span className="font-medium">Só a peça (esconder o corpo)</span>
      </label>
      {skin && !value.garmentOnly && (
        <div>
          <label className="block">
            <span className="font-medium">Pele do corpo</span>
            <select
              className={`${ui.input} text-sm`}
              value={value.skin}
              onChange={(e) => onChange({ ...value, skin: e.target.value as SkinToneId })}
              data-skin
            >
              {SKIN_LOOKS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
          {!REAL_SKIN_IN_SHOTS && value.skin !== "neutra" && (
            <p className="mt-1 text-[11px] text-tinta-suave">Só na tela: nas capturas e nos vídeos o corpo sai neutro.</p>
          )}
        </div>
      )}
      <div>
        <label className="block">
          <span className="font-medium">Rugas do tecido</span>
          <select
            className={`${ui.input} text-sm`}
            value={value.wrinkles}
            onChange={(e) => onChange({ ...value, wrinkles: Number(e.target.value) })}
            data-wrinkles
          >
            {WRINKLE_LEVELS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
        <p className="mt-1 text-[11px] text-tinta-suave">São só aparência: não mostram onde a peça aperta ou sobra. Na qualidade Leve não aparecem.</p>
        {value.wrinkles > 0 && (
          <label className="mt-1 flex items-center gap-2">
            <input
              type="checkbox"
              checked={value.wrinklesInShots}
              onChange={(e) => onChange({ ...value, wrinklesInShots: e.target.checked })}
              data-wrinkles-shots
            />
            <span>Levar as rugas para as capturas e o vídeo</span>
          </label>
        )}
      </div>
      <label className="block">
        <span className="font-medium">Fundo</span>
        <select
          className={`${ui.input} text-sm`}
          value={value.backdrop}
          onChange={(e) => onChange({ ...value, backdrop: e.target.value as BackdropId })}
          data-backdrop
        >
          {BACKDROPS.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Cor da parede">
        <span className="font-medium">Parede</span>
        {BACKDROP_TONES.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={value.tone === t.id}
            aria-label={t.name}
            title={t.name}
            data-tone={t.id}
            className={`size-8 rounded-full border border-tinta/20 disabled:opacity-60 ${value.tone === t.id ? "outline-2 outline-offset-2 outline-tinta" : ""}`}
            style={{ backgroundColor: t.hex }}
            onClick={() => onChange({ ...value, tone: t.id })}
          />
        ))}
      </div>
      <label className="block">
        <span className="font-medium">Lado da luz</span>
        <input
          type="range"
          className="w-full accent-tinta"
          min={-LIGHT_SIDE_MAX}
          max={LIGHT_SIDE_MAX}
          step={5}
          value={value.lightSide}
          aria-valuetext={value.lightSide === 0 ? "de frente" : `${Math.abs(value.lightSide)} graus à ${value.lightSide < 0 ? "esquerda" : "direita"}`}
          onChange={(e) => onChange({ ...value, lightSide: Number(e.target.value) })}
          data-light-side
        />
        <span className="flex justify-between text-tinta-suave" aria-hidden>
          <span>Esquerda</span>
          <span>Frente</span>
          <span>Direita</span>
        </span>
      </label>
    </fieldset>
  );
}
