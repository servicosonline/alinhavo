import { migratePattern, validatePattern, type PatternDocument } from "@alinhavo/geometry";

/**
 * Leva o molde do editor para a Prova pela memória da aba (sessionStorage):
 * nada vai para o servidor, e fechar a aba apaga. Cada molde tem a sua vaga
 * ("demo" no /experimentar, o id do molde no painel), e a cópia só vale para
 * a versão salva de onde a edição partiu: se o molde foi salvo de novo, a
 * Prova volta a usar a versão salva. No painel, cópia igual à versão salva
 * também não conta como alteração (`unsavedForProva`).
 */
const PREFIX = "alinhavo:prova:";

type Stored = { version: number; doc: unknown };

export function saveForProva(doc: PatternDocument, scope = "demo", version = 0) {
  try {
    sessionStorage.setItem(PREFIX + scope, JSON.stringify({ version, doc } satisfies Stored));
  } catch {
    // Sem armazenamento (modo privado restrito): a Prova usa o molde salvo.
  }
}

/** Apaga a cópia desta vaga (o molde foi salvo, ou a tela está igual à versão salva). */
export function clearForProva(scope = "demo") {
  try {
    sessionStorage.removeItem(PREFIX + scope);
  } catch {
    // Sem armazenamento, não há cópia para apagar.
  }
}

/** Texto guardado (para useSyncExternalStore comparar); null se não houver. */
export function storedForProva(scope = "demo"): string | null {
  try {
    return sessionStorage.getItem(PREFIX + scope);
  } catch {
    return null;
  }
}

/** O molde guardado para esta vaga e versão, se for válido; senão null. */
export function loadForProva(scope = "demo", version = 0): PatternDocument | null {
  return readStored(storedForProva(scope), version);
}

/**
 * As alterações por salvar que estão no texto guardado: null quando ele não
 * vale para esta versão ou tem o mesmo conteúdo que a versão salva.
 */
export function unsavedForProva(raw: string | null, version: number, saved: PatternDocument): PatternDocument | null {
  const doc = readStored(raw, version);
  return doc && !sameDocument(doc, saved) ? doc : null;
}

/**
 * Mesmo conteúdo, em qualquer ordem de campos: o documento que volta do banco
 * (jsonb) vem com as chaves em outra ordem, e campo `undefined` é campo ausente.
 */
export function sameDocument(a: PatternDocument, b: PatternDocument): boolean {
  return a === b || canonical(a) === canonical(b);
}

function canonical(doc: PatternDocument): string {
  return JSON.stringify(doc, (_key, value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)))
      : value,
  );
}

function readStored(raw: string | null, version: number): PatternDocument | null {
  if (!raw) return null;
  try {
    const stored = JSON.parse(raw) as Stored;
    if (stored.version !== version) return null;
    const doc = migratePattern(stored.doc);
    return doc && validatePattern(doc).length === 0 ? doc : null;
  } catch {
    return null;
  }
}
