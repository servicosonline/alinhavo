/**
 * Ajustes da prova (Fase 21): o que a prova pede para a modelista mudar no molde. Regras puras: as listas da
 * tela, o texto de cada ajuste, a leitura do formulário e o agrupamento. Quem grava são as funções do banco
 * (`register_fitting`, `request_pattern_adjustment`, `save_pattern_version`…).
 */
import { isUuid } from "./ids";
import type {
  FittingItemAction,
  FittingItemCheck,
  FittingItemInput,
  FittingItemMeasure,
  FittingItemRegion,
  FittingItemRow,
  FittingItemSide,
  FittingRequestRow,
} from "./supabase/database.types";
import { formatCm, parseCmToMm } from "./units";

/** O mesmo `FITTING_MAX_PHOTOS` do diário (conferido em teste): os testes do banco leem este arquivo e não resolvem o `@/` de lá. */
export const FITTING_REQUEST_MAX_PHOTOS = 6;

export const FITTING_REGION_LABEL: Record<FittingItemRegion, string> = {
  cintura: "Cintura",
  quadril: "Quadril",
  gancho: "Gancho",
  coxa: "Coxa",
  joelho: "Joelho",
  boca: "Boca",
  barra: "Barra",
  lateral: "Lateral",
  busto: "Busto",
  ombro: "Ombro",
  decote: "Decote",
  cava: "Cava",
  manga: "Manga",
  punho: "Punho",
  outro: "Outro lugar",
};
/** Na ordem da tela. */
export const FITTING_REGIONS = Object.keys(FITTING_REGION_LABEL) as FittingItemRegion[];

export const FITTING_SIDE_LABEL: Record<FittingItemSide, string> = {
  ambos: "Frente e costas",
  frente: "Frente",
  costas: "Costas",
};
/** A primeira é a que vem marcada. */
export const FITTING_SIDES = Object.keys(FITTING_SIDE_LABEL) as FittingItemSide[];

export const FITTING_ACTION_LABEL: Record<FittingItemAction, string> = {
  soltar: "Soltar",
  apertar: "Apertar",
  alongar: "Alongar",
  encurtar: "Encurtar",
  subir: "Subir",
  descer: "Descer",
  outro: "Outro",
};
export const FITTING_ACTIONS = Object.keys(FITTING_ACTION_LABEL) as FittingItemAction[];

/** Os valores prontos, em mm (0,5 · 1 · 2 · 3 cm). */
export const FITTING_MM_PRESETS = [5, 10, 20, 30] as const;

// Os mesmos limites do banco (private.add_fitting_items).
export const FITTING_ITEMS_MAX = 30;
export const FITTING_ITEM_MM_MAX = 500;
export const FITTING_ITEM_NOTE_MAX = 300;

/**
 * Do que é o centímetro: total na volta (frente e costas), total daquela parte, ou quanto a borda anda.
 * A mesma regra de `private.fitting_measure` no banco, que é quem grava (mudou uma, mude a outra).
 */
export function fittingMeasure(action: FittingItemAction, side: FittingItemSide): FittingItemMeasure | null {
  if (action === "soltar" || action === "apertar") return side === "ambos" ? "volta" : "parte";
  return action === "outro" ? null : "borda";
}

/** De quem é a volta: na perna e na manga, a de uma só. */
const ROUND: Partial<Record<FittingItemRegion, string>> = {
  coxa: "na volta de uma perna",
  joelho: "na volta de uma perna",
  boca: "na volta de uma perna",
  manga: "na volta de uma manga",
  punho: "na volta de uma manga",
};

type ItemText = Pick<FittingItemRow, "region" | "side" | "label" | "action" | "mm" | "measure">;

/** Do que é o valor, por extenso. Vazio quando não há medida a explicar. */
export function fittingMeasureText({ region, side, label, measure }: Omit<ItemText, "action" | "mm">): string {
  if (measure === "volta") return (region && ROUND[region]) ?? "na volta";
  if (measure === "parte") return side === "costas" ? "no total das costas" : "no total da frente";
  if (measure === "borda") return label ? "em cada borda" : "na borda";
  return "";
}

/**
 * "Quadril, frente e costas: soltar 2 cm na volta". O pedido da Prova 3D começa pelas bordas escolhidas:
 * "Calça frente · barra: soltar 2 cm em cada borda". O recado fica à parte.
 */
export function fittingItemText(item: ItemText): string {
  const place =
    item.label ??
    [item.region && FITTING_REGION_LABEL[item.region], item.side && FITTING_SIDE_LABEL[item.side].toLowerCase()].filter(Boolean).join(", ");
  const action = item.action === "outro" ? "outro ajuste" : item.action;
  const amount = item.mm === null ? "sem medida" : [`${formatCm(item.mm)} cm`, fittingMeasureText(item)].filter(Boolean).join(" ");
  return `${place}: ${action}${item.mm === null ? `, ${amount}` : ` ${amount}`}`;
}

/** "1 ajuste em aberto", "3 ajustes em aberto"; vazio sem nenhum. */
export function openItemsText(count: number): string {
  if (count <= 0) return "";
  return count === 1 ? "1 ajuste em aberto" : `${count} ajustes em aberto`;
}

// ---------------------------------------------------------------------------
// Formulário
// ---------------------------------------------------------------------------

const RELOAD = "Os ajustes vieram num formato inválido. Recarregue a página e tente de novo.";

/** Um campo do formulário com uma lista em JSON; ausente ou vazio = lista vazia, ilegível = null. */
function readList(value: unknown): Record<string, unknown>[] | null {
  if (value === null || value === "") return [];
  if (typeof value !== "string") return null;
  try {
    const list: unknown = JSON.parse(value);
    if (!Array.isArray(list) || !list.every((v) => v && typeof v === "object" && !Array.isArray(v))) return null;
    return list;
  } catch {
    return null;
  }
}

const isOf = <T extends string>(list: readonly T[], value: unknown): value is T => list.includes(value as T);
const isShare = (v: unknown): v is number => typeof v === "number" && v >= 0 && v <= 1;

/**
 * Um ajuste como a tela manda: `{ region, side?, action, cm?, note?, photo?, x?, y?, previous? }`. O valor vem como
 * foi digitado, em cm; vazio = "não sei quanto". `photos`: as fotos desta prova.
 */
export function readFittingItem(raw: Record<string, unknown>, photos: readonly string[]): { error: string } | { item: FittingItemInput } {
  if (!isOf(FITTING_REGIONS, raw.region)) return { error: "Escolha onde é o ajuste." };
  if (!isOf(FITTING_ACTIONS, raw.action)) return { error: `${FITTING_REGION_LABEL[raw.region]}: escolha o que fazer.` };
  const side = raw.side ?? FITTING_SIDES[0];
  if (!isOf(FITTING_SIDES, side)) return { error: RELOAD };
  const where = FITTING_REGION_LABEL[raw.region];

  const typed = typeof raw.cm === "string" || typeof raw.cm === "number" ? String(raw.cm).trim() : "";
  const mm = typed ? parseCmToMm(typed) : null;
  if (typed && (mm === null || mm <= 0 || mm > FITTING_ITEM_MM_MAX)) {
    return { error: `${where}: digite o valor em cm, maior que zero e até ${FITTING_ITEM_MM_MAX / 10}.` };
  }
  const note = typeof raw.note === "string" ? raw.note.trim() : "";
  if (note.length > FITTING_ITEM_NOTE_MAX) return { error: `${where}: o recado tem até ${FITTING_ITEM_NOTE_MAX} caracteres.` };
  if (!note && (raw.region === "outro" || raw.action === "outro")) return { error: `${where}: escreva o recado quando marcar "outro".` };

  const item: FittingItemInput = { region: raw.region, side, action: raw.action };
  if (mm !== null) item.mm = mm;
  if (note) item.note = note;
  if (raw.photo != null) {
    if (typeof raw.photo !== "string" || !photos.includes(raw.photo)) return { error: `${where}: a foto precisa ser uma das fotos desta prova.` };
    item.photo = raw.photo;
  }
  if (raw.x != null || raw.y != null) {
    if (!item.photo || !isShare(raw.x) || !isShare(raw.y)) return { error: RELOAD };
    item.x = raw.x;
    item.y = raw.y;
  }
  if (raw.previous != null) {
    if (!isUuid(raw.previous)) return { error: RELOAD };
    item.previous = raw.previous.toLowerCase();
  }
  return { item };
}

/**
 * Os ajustes novos (`items`) e a conferência dos anteriores (`checks`: `[{ item, result }]`) do formulário da
 * prova, prontos para o `register_fitting`. Cada "Ainda não" precisa de um ajuste novo que o repita, menos na
 * prova descartada, que não manda nada ao molde.
 */
export function readFittingRequest(
  fd: FormData,
  { photos = [], discarded = false }: { photos?: readonly string[]; discarded?: boolean } = {},
): { error: string } | { items: FittingItemInput[]; checks: FittingItemCheck[] } {
  const rawItems = readList(fd.get("items"));
  const rawChecks = readList(fd.get("checks"));
  if (!rawItems || !rawChecks || photos.length > FITTING_REQUEST_MAX_PHOTOS) return { error: RELOAD };
  if (rawItems.length > FITTING_ITEMS_MAX) return { error: `Mande até ${FITTING_ITEMS_MAX} ajustes por vez.` };
  if (discarded && rawItems.length > 0) return { error: "A prova descartada não manda ajustes para o molde." };

  const checks: FittingItemCheck[] = [];
  for (const c of rawChecks) {
    if (!isUuid(c.item) || (c.result !== "resolveu" && c.result !== "ainda_nao")) return { error: RELOAD };
    const item = c.item.toLowerCase();
    if (checks.some((o) => o.item === item)) return { error: RELOAD };
    checks.push({ item, result: c.result });
  }
  const items: FittingItemInput[] = [];
  for (const raw of rawItems) {
    const read = readFittingItem(raw, photos);
    if ("error" in read) return read;
    items.push(read.item);
  }

  const pending = new Set(checks.filter((c) => c.result === "ainda_nao").map((c) => c.item));
  if (items.some((i) => i.previous && !pending.has(i.previous))) return { error: RELOAD };
  if (!discarded && [...pending].some((id) => !items.some((i) => i.previous === id))) {
    return { error: 'Anote o ajuste que falta em cada "Ainda não".' };
  }
  return { items, checks };
}

// ---------------------------------------------------------------------------
// Agrupamento
// ---------------------------------------------------------------------------

export type FittingRequestGroup<R, I> = { request: R; items: I[] };
export type FittingItemGroups<R, I> = {
  /** O que a modelista ainda não respondeu. */
  open: FittingRequestGroup<R, I>[];
  /** Feito numa versão e ainda sem "Resolveu" nem "Ainda não". */
  toCheck: FittingRequestGroup<R, I>[];
  /** O resto: conferidos, recusados, cancelados e encerrados no lacre. */
  closed: FittingRequestGroup<R, I>[];
};

/**
 * Separa os ajustes pelo que falta fazer com eles e junta por envio: o envio mais novo primeiro, os ajustes na
 * ordem em que foram anotados. Ajuste sem o envio na lista fica de fora.
 */
export function groupFittingItems<
  R extends Pick<FittingRequestRow, "id" | "created_at">,
  I extends Pick<FittingItemRow, "request_id" | "position" | "status" | "check_result">,
>(requests: readonly R[], items: readonly I[]): FittingItemGroups<R, I> {
  const ordered = [...requests].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id));
  const pick = (wanted: (i: I) => boolean) =>
    ordered.flatMap((request) => {
      const own = items.filter((i) => i.request_id === request.id && wanted(i)).sort((a, b) => a.position - b.position);
      return own.length > 0 ? [{ request, items: own }] : [];
    });
  const open = (i: I) => i.status === "aberto";
  const toCheck = (i: I) => i.status === "feito" && i.check_result === null;
  return { open: pick(open), toCheck: pick(toCheck), closed: pick((i) => !open(i) && !toCheck(i)) };
}
