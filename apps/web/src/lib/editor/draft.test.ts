import { addRectPiece, emptyDocument } from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { clearDraft, clearDraftIfSame, draftTime, pruneDrafts, readDraft, readOldDraft, writeDraft, type DraftSlot } from "./draft";

function memory(limit = Infinity) {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (v.length > limit) throw new Error("QuotaExceededError");
      m.set(k, v);
    },
    removeItem: (k: string) => void m.delete(k),
  };
}
const doc = addRectPiece(emptyDocument(), { name: "Frente", width: 200, height: 600, origin: { x: 0, y: 0 } }).doc;
const slot: DraftSlot = { userId: "u1", patternId: "m1", version: 3 };

describe("rascunho do molde", () => {
  it("guarda e devolve o molde e a descrição digitada", () => {
    const s = memory();
    expect(writeDraft(slot, doc, "barra +4", 1000, s)).toBe(true);
    expect(readDraft(slot, s)).toEqual({ doc, message: "barra +4", savedAt: 1000, version: 3 });
    clearDraft(slot, s);
    expect(readDraft(slot, s)).toBeNull();
  });

  it("rascunho do app antigo (formato 8, imagem dentro do acabamento) volta convertido", () => {
    const s = memory();
    const [first] = doc.pieces;
    const data = "data:image/png;base64,iVBORw0KGgo=";
    const art = { id: "A1", kind: "estampa", anchor: first!.start, offset: { x: 20, y: 20 }, width: 50, height: 50, rotation: 0, image: data };
    writeDraft(slot, { ...doc, schema: 8, pieces: [{ ...first!, finishes: [art] }] } as never, "", 1000, s);
    pruneDrafts(1000, s);
    const back = readDraft(slot, s)!.doc;
    expect(back.schema).toBe(9);
    expect(back.images).toEqual([{ id: expect.any(String), data }]);
    expect(back.pieces[0]!.finishes).toEqual([expect.objectContaining({ imageId: back.images![0]!.id })]);
  });

  it("é de uma pessoa, de um molde e de uma versão", () => {
    const s = memory();
    writeDraft(slot, doc, "", 1000, s);
    expect(readDraft({ ...slot, userId: "u2" }, s)).toBeNull();
    expect(readDraft({ ...slot, patternId: "m2" }, s)).toBeNull();
    expect(readDraft({ ...slot, version: 4 }, s)).toBeNull();
    expect(readOldDraft({ ...slot, version: 4 }, s)).toMatchObject({ version: 3 });
    expect(readOldDraft(slot, s)).toBeNull();
    expect(readOldDraft({ ...slot, userId: "u2", version: 4 }, s)).toBeNull();
  });

  it("sem espaço, avisa e deixa o rascunho anterior", () => {
    const s = memory(JSON.stringify({ doc, message: "", savedAt: 1000 }).length);
    expect(writeDraft(slot, doc, "", 1000, s)).toBe(true);
    expect(writeDraft(slot, doc, "maior que o limite", 2000, s)).toBe(false);
    expect(readDraft(slot, s)?.savedAt).toBe(1000);
  });

  it("a Prova só apaga o rascunho que ela salvou", () => {
    const s = memory();
    writeDraft(slot, doc, "", 1000, s);
    clearDraftIfSame(slot, emptyDocument(), s);
    expect(readDraft(slot, s)).not.toBeNull();
    clearDraftIfSame(slot, doc, s);
    expect(readDraft(slot, s)).toBeNull();
  });

  it("limpa os vencidos e os estragados, e não mexe em outras chaves", () => {
    const s = memory();
    const day = 24 * 60 * 60 * 1000;
    writeDraft(slot, doc, "", 0, s);
    writeDraft({ ...slot, version: 4 }, doc, "", 20 * day, s);
    s.setItem("alinhavo:rascunho:u1:m9:v1", "{quebrado");
    s.setItem("outra", "x");
    pruneDrafts(31 * day, s);
    expect(s.length).toBe(2);
    expect(s.getItem("outra")).toBe("x");
  });

  it("diz a hora de Brasília, e o dia quando não é hoje", () => {
    const t = Date.parse("2026-12-29T17:32:00Z");
    expect(draftTime(t, t + 60_000)).toBe("às 14:32");
    expect(draftTime(t, t + 24 * 60 * 60 * 1000)).toBe("de 29/12 às 14:32");
  });
});
