import { FABRIC_TUNING_RANGE } from "@alinhavo/cloth";
import { todayInBrazil } from "./collection";
import { isBendingLength, readRuler } from "./fabric-ruler";
import { RAPPORT_MAX, RAPPORT_MIN, SELVAGE_MAX } from "./fabric-limits";
import { noAccessText } from "./member-access";
import { parseMoneyToCents } from "./money";
import { isFabricPhoto, isFabricPreset } from "./prova/fabric-options";
import type { FabricPreset } from "./supabase/database.types";
import { parseCmToMm, parseCmToMmFine } from "./units";

/**
 * Leitura do formulário de tecido (cadastro e edição). Puro: devolve as
 * colunas do banco ou a mensagem do que está errado. Vazio = sem o dado.
 */

export type FabricFields = {
  name: string;
  composition: string | null;
  width_mm: number | null;
  weight_gsm: number | null;
  /** Os dois preços só vêm quando o formulário os enviou (Fase 18.5). */
  price_cents?: number | null;
  price_per_kg_cents?: number | null;
  shrinkage_warp_pct: number | null;
  shrinkage_weft_pct: number | null;
  preset: FabricPreset | null;
  stretch_pct: number | null;
  drape: number | null;
  thickness_mm: number | null;
  texture: string | null;
  texture_cm: number | null;
  rapport_warp_mm: number | null;
  rapport_weft_mm: number | null;
  selvage_mm: number | null;
  tubular: boolean;
  ruler_overhang_mm: number | null;
  ruler_drop_warp_mm: number | null;
  ruler_drop_weft_mm: number | null;
  ruler_measured_on: string | null;
  bending_length_mm: number | null;
};

/**
 * Rendimento linear de malha/tecido em metros por quilo:
 *   m/kg = 1000 / (gramatura g/m² × largura em m).
 * Null quando falta largura ou gramatura.
 */
export function fabricYieldMetersPerKg(widthMm: number | null, weightGsm: number | null): number | null {
  if (!widthMm || !weightGsm || widthMm <= 0 || weightGsm <= 0) return null;
  return Math.round((1_000_000 / (widthMm * weightGsm)) * 100) / 100;
}

/**
 * Converte preço por quilo (centavos/kg) em preço por metro linear (centavos/m)
 * usando largura (mm) e gramatura (g/m²): R$/m = R$/kg × (largura_m × kg/m²).
 */
export function pricePerMeterFromKg(pricePerKgCents: number | null, widthMm: number | null, weightGsm: number | null): number | null {
  if (pricePerKgCents === null || !widthMm || !weightGsm || widthMm <= 0 || weightGsm <= 0) return null;
  return Math.round((pricePerKgCents * widthMm * weightGsm) / 1_000_000);
}

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
/** Número com vírgula ou ponto; "" = null; não número = NaN (vira erro). */
const decimal = (form: FormData, key: string): number | null => {
  const t = text(form, key).replace(",", ".");
  if (!t) return null;
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : Number.NaN;
};
const isDay = (t: string) => /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(`${t}T12:00:00Z`)) && new Date(`${t}T12:00:00Z`).toISOString().startsWith(t);
const inRange = (v: number | null, lo: number, hi: number) => v === null || (Number.isFinite(v) && v >= lo && v <= hi);

/**
 * `seeValues`: quem não tem "Ver valores" não tem os campos de preço, e enviá-los é recusado. Sem os campos, as duas
 * colunas ficam de fora, para nunca apagar o preço gravado.
 */
export function readFabricForm(form: FormData, seeValues: boolean): { fields: FabricFields } | { error: string } {
  const priced = form.has("price") || form.has("pricePerKg");
  if (priced && !seeValues) return { error: noAccessText("valores") };
  const name = text(form, "name");
  const composition = text(form, "composition");
  const widthText = text(form, "width");
  const weight = decimal(form, "weight");
  const price = parseMoneyToCents(form.get("price"));
  const pricePerKg = parseMoneyToCents(form.get("pricePerKg"));
  const shrinkageWarp = decimal(form, "shrinkageWarp");
  const shrinkageWeft = decimal(form, "shrinkageWeft");
  const presetRaw = text(form, "preset");
  if (name.length < 1 || name.length > 120) return { error: "Dê um nome ao tecido (até 120 caracteres)." };
  if (composition.length > 200) return { error: "Composição com até 200 caracteres." };
  const widthMm = widthText ? parseCmToMm(widthText) : null;
  if (widthText && widthMm === null) return { error: "Largura útil em cm, por exemplo 150." };
  if (widthMm !== null && (widthMm < 100 || widthMm > 5000)) return { error: "Largura útil entre 10 e 500 cm." };
  if (weight !== null && !(weight > 0 && weight < 2000)) return { error: "Gramatura em g/m², entre 1 e 2000." };
  if (price === undefined) return { error: "Preço inválido. Use, por exemplo, 39,90." };
  if (pricePerKg === undefined) return { error: "Preço por quilo inválido. Use, por exemplo, 64,90." };
  if (!inRange(shrinkageWarp, 0, 50) || !inRange(shrinkageWeft, 0, 50)) {
    return { error: "Encolhimento entre 0 e 50%." };
  }
  // No Encaixe: listra ou xadrez, ourela e malha em tubo.
  const rapport = (key: string) => (text(form, key) ? (parseCmToMmFine(text(form, key)) ?? Number.NaN) : null);
  const rapportWarp = rapport("rapportWarp");
  const rapportWeft = rapport("rapportWeft");
  if (!inRange(rapportWarp, RAPPORT_MIN, RAPPORT_MAX) || !inRange(rapportWeft, RAPPORT_MIN, RAPPORT_MAX))
    return { error: "Repetição da listra ou do xadrez entre 0,2 e 100 cm (em branco se o tecido é liso)." };
  const selvageText = text(form, "selvage");
  const selvage = selvageText ? (parseCmToMm(selvageText) ?? Number.NaN) : null;
  if (!inRange(selvage, 0, SELVAGE_MAX)) return { error: "Ourela de cada lado entre 0 e 10 cm." };
  const roundedWidthMm = widthMm === null ? null : Math.round(widthMm);
  const effectivePriceCents = price ?? pricePerMeterFromKg(pricePerKg, roundedWidthMm, weight);

  // Na Prova (só na edição; no cadastro vêm vazios).
  const stretch = decimal(form, "stretch");
  const drape = decimal(form, "drape");
  const thickness = decimal(form, "thickness");
  const textureCm = decimal(form, "textureCm");
  const [sLo, sHi] = FABRIC_TUNING_RANGE.stretchPct;
  const [tLo, tHi] = FABRIC_TUNING_RANGE.thicknessMm;
  if (!inRange(stretch, sLo, sHi)) return { error: `Elasticidade entre ${sLo} e ${sHi}%.` };
  if (drape !== null && !(Number.isInteger(drape) && drape >= 1 && drape <= 5)) return { error: "Caimento de 1 (armado) a 5 (fluido)." };
  if (!inRange(thickness, tLo, tHi)) return { error: `Espessura entre ${String(tLo).replace(".", ",")} e ${String(tHi).replace(".", ",")} mm.` };
  if (!inRange(textureCm, 1, 300)) return { error: "A foto mostra de 1 a 300 cm de tecido." };
  const texture = text(form, "texture");
  if (texture && !isFabricPhoto(texture)) return { error: "A foto do tecido não pôde ser lida. Escolha a imagem de novo." };
  // Teste da régua: as medidas e o resultado calculado na tela andam juntos; em branco, apaga tudo.
  const ruler = readRuler({ overhang: text(form, "rulerOverhang"), warp: text(form, "rulerDropWarp"), weft: text(form, "rulerDropWeft") });
  if (ruler && "error" in ruler) return { error: ruler.error };
  const bending = ruler ? decimal(form, "bendingLength") : null;
  const measuredOn = ruler ? text(form, "rulerMeasuredOn") || todayInBrazil() : null;
  if (ruler && !isBendingLength(bending)) return { error: "Falta calcular o teste da régua: toque em “Calcular o caimento” antes de salvar, ou apague a medida." };
  if (measuredOn !== null && !(isDay(measuredOn) && measuredOn >= "2000-01-01" && measuredOn <= todayInBrazil())) return { error: "O dia da medida da régua precisa ser hoje ou antes." };

  return {
    fields: {
      name,
      composition: composition || null,
      width_mm: roundedWidthMm,
      weight_gsm: weight,
      ...(priced ? { price_cents: effectivePriceCents, price_per_kg_cents: pricePerKg } : {}),
      shrinkage_warp_pct: shrinkageWarp === null ? null : Math.round(shrinkageWarp * 10) / 10,
      shrinkage_weft_pct: shrinkageWeft === null ? null : Math.round(shrinkageWeft * 10) / 10,
      preset: isFabricPreset(presetRaw) ? presetRaw : null,
      stretch_pct: stretch,
      drape,
      thickness_mm: thickness,
      texture: texture || null,
      texture_cm: texture ? (textureCm ?? 10) : null,
      rapport_warp_mm: rapportWarp,
      rapport_weft_mm: rapportWeft,
      selvage_mm: selvage,
      tubular: text(form, "tubular") === "sim",
      ruler_overhang_mm: ruler?.measure.overhangMm ?? null,
      ruler_drop_warp_mm: ruler?.measure.warpDropMm ?? null,
      ruler_drop_weft_mm: ruler?.measure.weftDropMm ?? null,
      ruler_measured_on: measuredOn,
      bending_length_mm: bending === null ? null : Math.round(bending * 10) / 10,
    },
  };
}
