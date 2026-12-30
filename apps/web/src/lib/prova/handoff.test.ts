import { migratePattern, movePoint, type PatternDocument } from "@alinhavo/geometry";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exampleDocument } from "../examples";
import { clearForProva, loadForProva, sameDocument, saveForProva, storedForProva, unsavedForProva } from "./handoff";

/** Como o documento volta do `jsonb`: mesmas informações, chaves em outra ordem (por tamanho, depois por letra). */
function fromJsonb<T>(value: T): T {
  if (Array.isArray(value)) return value.map(fromJsonb) as T;
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1))
      .map(([k, v]) => [k, fromJsonb(v)]),
  ) as T;
}

/** Uma alteração de verdade: o primeiro ponto da primeira parte anda 1 mm. */
function edited(doc: PatternDocument): PatternDocument {
  const piece = doc.pieces[0]!;
  const [id, point] = Object.entries(piece.points)[0]!;
  return movePoint(doc, piece.id, id, { x: point.x + 1, y: point.y });
}

const doc = exampleDocument("calca");
const saved = fromJsonb(doc);

const PNG = "data:image/png;base64,iVBORw0KGgo=";
/** Molde no formato 8, como o app antigo guardava: a imagem dentro do acabamento. */
function printedV8() {
  const base = doc;
  const [first, ...rest] = base.pieces;
  const at = { anchor: first!.start, offset: { x: 20, y: 20 }, width: 50, height: 50, rotation: 0 };
  return { ...base, schema: 8, pieces: [{ ...first!, finishes: [{ id: "A1", kind: "estampa", ...at, image: PNG }] }, ...rest] };
}

beforeEach(() => {
  const items = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("alterações por salvar na Prova", () => {
  it("cópia igual à versão salva não conta, mesmo com as chaves na ordem do banco", () => {
    saveForProva(doc, "m1", 3);
    expect(JSON.stringify(doc)).not.toBe(JSON.stringify(saved));
    expect(unsavedForProva(storedForProva("m1"), 3, saved)).toBeNull();
  });

  it("alteração de verdade continua contando", () => {
    const changed = edited(doc);
    saveForProva(changed, "m1", 3);
    expect(unsavedForProva(storedForProva("m1"), 3, saved)).toEqual(JSON.parse(JSON.stringify(changed)));
  });

  it("cópia de outra versão, inválida ou ausente não conta", () => {
    saveForProva(edited(doc), "m1", 2);
    expect(unsavedForProva(storedForProva("m1"), 3, saved)).toBeNull();
    expect(unsavedForProva("{", 3, saved)).toBeNull();
    expect(unsavedForProva(JSON.stringify({ version: 3, doc: { schema: 9 } }), 3, saved)).toBeNull();
    expect(unsavedForProva(null, 3, saved)).toBeNull();
  });

  it("alteração guardada pelo app antigo (formato 8) entra convertida, com a arte", () => {
    sessionStorage.setItem("alinhavo:prova:m1", JSON.stringify({ version: 3, doc: printedV8() }));
    const kept = unsavedForProva(storedForProva("m1"), 3, saved)!;
    expect(kept.schema).toBe(9);
    expect(kept.images).toEqual([{ id: expect.any(String), data: PNG }]);
    expect(kept.pieces[0]!.finishes).toEqual([expect.objectContaining({ imageId: kept.images![0]!.id })]);
    // A mesma versão, lida do banco no formato antigo, não conta como alteração.
    expect(unsavedForProva(storedForProva("m1"), 3, migratePattern(fromJsonb(printedV8()))!)).toBeNull();
  });

  it("apagar tira só a cópia daquele molde", () => {
    saveForProva(doc, "m1", 3);
    saveForProva(doc, "m2", 1);
    clearForProva("m1");
    expect(storedForProva("m1")).toBeNull();
    expect(loadForProva("m2", 1)).not.toBeNull();
  });

  it("sameDocument: campo undefined é campo ausente, e a ordem das listas importa", () => {
    expect(sameDocument({ ...doc, shrinkage: undefined }, doc)).toBe(true);
    expect(sameDocument({ ...doc, pieces: [...doc.pieces].reverse() }, doc)).toBe(false);
  });
});
