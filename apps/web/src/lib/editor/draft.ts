import { migratePattern, type PatternDocument } from "@alinhavo/geometry";
import { sameDocument } from "../prova/handoff";

/**
 * Rascunho automático do molde (Fase 20): as alterações por salvar ficam neste
 * navegador (localStorage) e voltam se a aba fechar, o computador travar ou a
 * pessoa sair da tela. Nada vai para o servidor. A vaga é da pessoa, do molde
 * e da versão de onde a edição partiu: salvo o molde por outro caminho, o
 * rascunho antigo não entra sozinho por cima da versão nova.
 */
const PREFIX = "alinhavo:rascunho:";
/** Rascunho esquecido some depois deste prazo. */
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export type DraftSlot = { userId: string; patternId: string; version: number };
export type Draft = { doc: PatternDocument; message: string; savedAt: number; version: number };
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

const scope = (s: DraftSlot) => `${PREFIX}${s.userId}:${s.patternId}:v`;
const keyOf = (s: DraftSlot) => `${scope(s)}${s.version}`;

/** O armazenamento do navegador, ou null onde ele é bloqueado (só acessar já lança erro). */
function browserStore(): Store | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const keys = (store: Store) => Array.from({ length: store.length }, (_, i) => store.key(i)).filter((k): k is string => !!k?.startsWith(PREFIX));

function parse(raw: string | null, version: number): Draft | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { doc: unknown; message: unknown; savedAt: unknown };
    const doc = migratePattern(v.doc);
    if (!doc || typeof v.savedAt !== "number") return null;
    return { doc, message: typeof v.message === "string" ? v.message : "", savedAt: v.savedAt, version };
  } catch {
    return null;
  }
}

/** Guarda o rascunho. `false`: sem espaço ou sem armazenamento, e a tela avisa. */
export function writeDraft(slot: DraftSlot, doc: PatternDocument, message: string, now = Date.now(), store = browserStore()): boolean {
  if (!store) return false;
  const text = JSON.stringify({ doc, message, savedAt: now });
  try {
    store.setItem(keyOf(slot), text);
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(slot: DraftSlot, store = browserStore()) {
  try {
    store?.removeItem(keyOf(slot));
  } catch {
    // Sem armazenamento, não há rascunho para apagar.
  }
}

/** Apaga o rascunho só se ele é este documento (a Prova salvou exatamente o que estava por salvar). */
export function clearDraftIfSame(slot: DraftSlot, doc: PatternDocument, store = browserStore()) {
  const draft = readDraft(slot, store);
  if (draft && sameDocument(draft.doc, doc)) clearDraft(slot, store);
}

export function readDraft(slot: DraftSlot, store = browserStore()): Draft | null {
  try {
    return parse(store?.getItem(keyOf(slot)) ?? null, slot.version);
  } catch {
    return null;
  }
}

/** O rascunho mais novo que partiu de outra versão deste molde (alguém salvou no meio do caminho). */
export function readOldDraft(slot: DraftSlot, store = browserStore()): Draft | null {
  if (!store) return null;
  try {
    const found = keys(store)
      .filter((k) => k.startsWith(scope(slot)) && k !== keyOf(slot))
      .flatMap((k) => parse(store.getItem(k), Number(k.slice(scope(slot).length))) ?? []);
    return found.sort((a, b) => b.savedAt - a.savedAt)[0] ?? null;
  } catch {
    return null;
  }
}

/** Apaga os rascunhos vencidos e os ilegíveis, de qualquer molde. */
export function pruneDrafts(now = Date.now(), store = browserStore()) {
  if (!store) return;
  try {
    for (const k of keys(store)) {
      const d = parse(store.getItem(k), 0);
      if (!d || now - d.savedAt > MAX_AGE_MS) store.removeItem(k);
    }
  } catch {
    // Só limpeza: se falhar, fica para a próxima.
  }
}

const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const dayMonth = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });

/** "às 14:32" hoje; "de 27/12 às 14:32" nos outros dias. */
export function draftTime(savedAt: number, now = Date.now()): string {
  const day = dayMonth.format(savedAt);
  return `${day === dayMonth.format(now) ? "" : `de ${day} `}às ${clock.format(savedAt)}`;
}
