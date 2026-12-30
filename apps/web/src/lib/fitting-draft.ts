/**
 * A prova no celular (Fase 21.3): o que a tela guarda enquanto a pessoa anota e o que ela manda ao registrar.
 * O texto fica neste aparelho (localStorage) até o registro dar certo. Fotos não ficam: elas só sobem na hora
 * de registrar, para não sobrar arquivo de uma prova que nunca foi registrada. Puro, sem React nem Supabase.
 */
import { edgeNames, type PatternDocument } from "@alinhavo/geometry";
import type { PendingAdjustment } from "./fitting-diary";
import { FITTING_ACTIONS, FITTING_ITEM_NOTE_MAX, FITTING_REGIONS, FITTING_SIDES } from "./fitting-requests";
import { FITTING_CRITERIA, type FittingCriterionKey } from "./fittings";
import type { FittingCheckResult, FittingItemAction, FittingItemRegion, FittingItemSide, FittingResult } from "./supabase/database.types";
import { formatCm } from "./units";

export type DraftItem = {
  key: string;
  region: FittingItemRegion | "";
  side: FittingItemSide;
  action: FittingItemAction | "";
  /** Como foi digitado; vazio = "não sei quanto". */
  cm: string;
  note: string;
  /** O id, só desta tela, de uma das fotos escolhidas. */
  photo: string | null;
  x: number | null;
  y: number | null;
  /** O ajuste anterior que este repete, por causa de um "Ainda não" (Fase 21.4). */
  previous: string | null;
};

export type FittingDraft = {
  /** O id da prova: mandar de novo o mesmo não registra duas vezes. */
  id: string;
  /** `null` = o tamanho-base do molde; `version` `null` = a versão atual. */
  size: string | null;
  version: number | null;
  washed: boolean | null;
  result: FittingResult;
  note: string;
  criteria: Partial<Record<FittingCriterionKey, string>>;
  items: DraftItem[];
  /** A conferência dos ajustes feitos: id do ajuste → resposta (Fase 21.4). */
  checks: Record<string, FittingCheckResult>;
  /** Fotos já enviadas num registro que não respondeu: o próximo que der certo apaga as que sobrarem. */
  sent: string[];
  /** Havia foto escolhida: ao recarregar, a tela avisa que precisa escolher de novo. */
  hadPhotos: boolean;
};

export const blankDraft = (id: string): FittingDraft => ({
  id,
  size: null,
  version: null,
  washed: null,
  result: "ajustar",
  note: "",
  criteria: {},
  items: [],
  checks: {},
  sent: [],
  hadPhotos: false,
});

export const blankItem = (key: string, photo: string | null = null): DraftItem => ({
  key,
  region: "",
  side: FITTING_SIDES[0]!,
  action: "",
  cm: "",
  note: "",
  photo,
  x: null,
  y: null,
  previous: null,
});

/**
 * O ajuste novo que o "Ainda não" abre, preenchido com o anterior. Sem a foto: o banco só aceita as da prova
 * nova. O da Prova 3D não tem região, e o valor dele é por borda: copiar os centímetros mudaria o sentido, então
 * o texto original vai no recado e a pessoa escolhe onde é.
 */
export function repeatItem(key: string, previous: PendingAdjustment): DraftItem {
  const item: DraftItem = { ...blankItem(key), previous: previous.id, action: previous.action };
  if (!previous.region) return { ...item, note: (previous.note ?? previous.text).slice(0, FITTING_ITEM_NOTE_MAX) };
  return {
    ...item,
    region: previous.region,
    side: previous.side ?? item.side,
    cm: previous.mm === null ? "" : formatCm(previous.mm),
    note: previous.note ?? "",
  };
}

/** Responde um ajuste feito (`null` = sem resposta). "Ainda não" abre o ajuste novo; o resto o tira. */
export function answerCheck(draft: FittingDraft, previous: PendingAdjustment, result: FittingCheckResult | null, key: string): FittingDraft {
  const checks = { ...draft.checks };
  if (result) checks[previous.id] = result;
  else delete checks[previous.id];
  let items = draft.items;
  if (result !== "ainda_nao") items = items.filter((i) => i.previous !== previous.id);
  else if (!items.some((i) => i.previous === previous.id)) items = [...items, repeatItem(key, previous)];
  return { ...draft, checks, items };
}

/**
 * O rascunho contra a lista de agora: resposta de um ajuste que outra pessoa já conferiu sai, e o ajuste novo
 * dele fica como um ajuste comum, para a pessoa decidir. `pending`: os ajustes a conferir; `null` = a leitura
 * falhou, e nada muda.
 */
export function reconcileChecks(draft: FittingDraft, pending: ReadonlySet<string> | null): { draft: FittingDraft; stale: number } {
  if (!pending) return { draft, stale: 0 };
  const gone = Object.keys(draft.checks).filter((id) => !pending.has(id));
  if (gone.length === 0) return { draft, stale: 0 };
  const checks = Object.fromEntries(Object.entries(draft.checks).filter(([id]) => pending.has(id)));
  const items = draft.items.map((i) => (i.previous && gone.includes(i.previous) ? { ...i, previous: null } : i));
  return { draft: { ...draft, checks, items }, stale: gone.length };
}

/** Cartão em que nada foi escolhido (a foto herdada do anterior não conta): não vai no registro. */
export const isBlankItem = (i: DraftItem) => !i.previous && !i.region && !i.action && !i.cm.trim() && !i.note.trim() && i.x === null;

const isBlankDraft = (d: FittingDraft) =>
  d.size === null &&
  d.version === null &&
  d.washed === null &&
  d.result === "ajustar" &&
  !d.note &&
  Object.values(d.criteria).every((v) => !v) &&
  d.items.length === 0 &&
  Object.keys(d.checks).length === 0 &&
  d.sent.length === 0 &&
  !d.hadPhotos;

// Prefixo próprio: a limpeza de rascunhos do editor apaga tudo o que começa por `alinhavo:rascunho:`.
const keyOf = (userId: string, productId: string) => `alinhavo:prova:${userId}:${productId}`;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** O armazenamento do navegador, ou null onde ele é bloqueado (só acessar já lança erro). */
function browserStore(): Store | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const text = (v: unknown) => (typeof v === "string" ? v : "");
const share = (v: unknown) => (typeof v === "number" && v >= 0 && v <= 1 ? v : null);
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | "" => (list.includes(v as T) ? (v as T) : "");

function parse(raw: string): FittingDraft | null {
  const v = JSON.parse(raw) as Record<string, unknown>;
  if (!v || typeof v.id !== "string" || !Array.isArray(v.items)) return null;
  const criteria = (v.criteria ?? {}) as Record<string, unknown>;
  return {
    id: v.id,
    size: typeof v.size === "string" ? v.size : null,
    version: typeof v.version === "number" ? v.version : null,
    washed: typeof v.washed === "boolean" ? v.washed : null,
    result: oneOf(["aprovada", "ajustar", "descartar"] as const, v.result) || "ajustar",
    note: text(v.note),
    criteria: Object.fromEntries(FITTING_CRITERIA.map((c) => [c.key, text(criteria[c.key])])),
    items: (v.items as Record<string, unknown>[]).map((i) => ({
      key: text(i.key),
      region: oneOf(FITTING_REGIONS, i.region),
      side: oneOf(FITTING_SIDES, i.side) || FITTING_SIDES[0]!,
      action: oneOf(FITTING_ACTIONS, i.action),
      cm: text(i.cm),
      note: text(i.note),
      photo: typeof i.photo === "string" ? i.photo : null,
      x: share(i.x),
      y: share(i.y),
      previous: typeof i.previous === "string" ? i.previous : null,
    })),
    checks: Object.fromEntries(
      Object.entries((v.checks ?? {}) as Record<string, unknown>).filter(
        (e): e is [string, FittingCheckResult] => e[1] === "resolveu" || e[1] === "ainda_nao",
      ),
    ),
    sent: Array.isArray(v.sent) ? v.sent.filter((p): p is string => typeof p === "string") : [],
    hadPhotos: v.hadPhotos === true,
  };
}

/**
 * O rascunho guardado, sem as fotos (elas não sobrevivem à tela recarregada). `registered`: as provas que já
 * existem; se o rascunho é de uma delas, o registro entrou e só a resposta se perdeu.
 */
export function readFittingDraft(
  userId: string,
  productId: string,
  registered: readonly string[],
  store = browserStore(),
): { draft: FittingDraft; photosLost: boolean } | null {
  try {
    const raw = store?.getItem(keyOf(userId, productId));
    if (!raw) return null;
    const draft = parse(raw);
    if (!draft || registered.includes(draft.id)) {
      store!.removeItem(keyOf(userId, productId));
      return null;
    }
    const items = draft.items.map((i) => ({ ...i, photo: null, x: null, y: null }));
    return { draft: { ...draft, items, hadPhotos: false }, photosLost: draft.hadPhotos };
  } catch {
    return null;
  }
}

/** Guarda (ou apaga, se não há nada anotado). `false` = o aparelho não deixa guardar, e a tela avisa. */
export function writeFittingDraft(userId: string, productId: string, draft: FittingDraft, store = browserStore()): boolean {
  if (!store) return false;
  try {
    if (isBlankDraft(draft)) store.removeItem(keyOf(userId, productId));
    else store.setItem(keyOf(userId, productId), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

/** Um molde que pode ter sido provado: o ligado ao produto e, com a grade em dois blocos, o outro. */
export type FittingPatternBlock = {
  patternId: string;
  /** "" sem blocos. */
  label: "" | "Bloco regular" | "Bloco plus";
  currentVersion: number;
  /** Vazios quando o molde não pôde ser lido: o tamanho vira campo livre e as regiões aparecem todas. */
  baseSize: string;
  sizes: string[];
  regions: FittingItemRegion[];
  /** Versões com encolhimento aplicado: só nelas a tela pergunta se a piloto foi lavada. */
  shrunk: number[];
};

/** As regiões que combinam com o molde; vazio = não dá para saber. "Outro lugar" é sempre oferecido. */
export function regionsFor(doc: PatternDocument): FittingItemRegion[] {
  const legs = doc.pieces.some((p) => p.placement?.leg);
  const arms = doc.pieces.some((p) => p.placement?.arm);
  const names = new Set(Object.values(edgeNames(doc)).flat());
  const top = arms || ["ombro", "decote", "cava"].some((n) => names.has(n));
  if (!legs && !top && !names.has("cintura")) return [];
  const wanted = new Set<FittingItemRegion>(["cintura", "quadril", "barra", "lateral", "outro"]);
  if (top) for (const r of ["busto", "ombro", "decote", "cava"] as const) wanted.add(r);
  if (arms) for (const r of ["manga", "punho"] as const) wanted.add(r);
  if (legs) for (const r of ["gancho", "coxa", "joelho", "boca"] as const) wanted.add(r);
  return FITTING_REGIONS.filter((r) => wanted.has(r));
}

/** O bloco do tamanho provado e a versão que vale (a escolhida, se ela existe nele; senão a atual). */
export function chosenBlock(blocks: readonly FittingPatternBlock[], draft: Pick<FittingDraft, "size" | "version">) {
  const block = blocks.find((b) => draft.size !== null && b.sizes.includes(draft.size)) ?? blocks[0];
  if (!block) return null;
  const size = draft.size ?? block.baseSize;
  const version = draft.version !== null && draft.version <= block.currentVersion ? draft.version : block.currentVersion;
  return { block, size, version, shrunk: block.shrunk.includes(version) };
}

/**
 * O que o registro leva. `paths`: para cada foto da tela, o caminho dela no bucket. Prova descartada e piloto
 * lacrada não mandam ajustes (eles continuam no rascunho). Com o lacre, "Ainda não" também não vai: o banco
 * exigiria o ajuste novo, que não dá para pedir.
 */
export function fittingFormData(
  draft: FittingDraft,
  { blocks, paths, sealed }: { blocks: readonly FittingPatternBlock[]; paths: ReadonlyMap<string, string>; sealed: boolean },
): FormData {
  const chosen = chosenBlock(blocks, draft);
  const fd = new FormData();
  fd.set("id", draft.id);
  fd.set("result", draft.result);
  fd.set("size", chosen ? chosen.size : (draft.size ?? ""));
  fd.set("note", draft.note);
  for (const { key } of FITTING_CRITERIA) fd.set(key, draft.criteria[key] ?? "");
  for (const path of paths.values()) fd.append("photos", path);
  if (chosen) {
    fd.set("pattern_id", chosen.block.patternId);
    fd.set("version", String(chosen.version));
    if (chosen.shrunk && draft.washed !== null) fd.set("washed", draft.washed ? "sim" : "nao");
  }
  const discarded = draft.result === "descartar";
  const items = sealed || discarded ? [] : draft.items.filter((i) => !isBlankItem(i));
  const checks = Object.entries(draft.checks).filter(([, result]) => discarded || !sealed || result === "resolveu");
  fd.set("checks", JSON.stringify(checks.map(([item, result]) => ({ item, result }))));
  fd.set(
    "items",
    JSON.stringify(
      items.map((i) => {
        const photo = i.photo ? paths.get(i.photo) : undefined;
        return {
          region: i.region,
          side: i.side,
          action: i.action,
          cm: i.cm,
          note: i.note,
          ...(i.previous ? { previous: i.previous } : {}),
          ...(photo ? { photo, ...(i.x !== null && i.y !== null ? { x: i.x, y: i.y } : {}) } : {}),
        };
      }),
    ),
  );
  return fd;
}
