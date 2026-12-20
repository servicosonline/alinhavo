import { addRectPiece, setInternal, setPlacement } from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { EXAMPLES, exampleDocument, examplePants } from "../examples";
import { looseAlerts } from "./loose-alerts";

describe("aviso das partes fora da roupa (13.14)", () => {
  it("nenhum exemplo abre com o aviso", () => {
    for (const ex of EXAMPLES) expect(looseAlerts(exampleDocument(ex.id)), ex.id).toEqual([]);
  });

  it("o cós criado na calça avisa, primeiro pela posição e depois pela costura", () => {
    const { doc, pieceId } = addRectPiece(examplePants(), { name: "Cós", width: 800, height: 40 });
    const [a] = looseAlerts(doc);
    expect(a).toMatchObject({ kind: "sem-posicao", pieces: [{ id: pieceId, name: "Cós" }] });
    expect(a!.text).toContain("Esta parte não aparece na Prova, no desenho técnico nem na tabela de medidas");
    const placed = setPlacement(doc, pieceId, { side: "costas", anchor: "cintura", offset: 0 });
    expect(looseAlerts(placed).map((x) => x.kind)).toEqual(["sem-costura"]);
    expect(looseAlerts(setInternal(doc, pieceId, true))).toEqual([]);
  });

  it("várias partes vão num aviso só, no plural", () => {
    const one = addRectPiece(examplePants(), { name: "Cós", width: 800, height: 40 }).doc;
    const two = looseAlerts(addRectPiece(one, { name: "Pala", width: 200, height: 80 }).doc);
    expect(two).toHaveLength(1);
    expect(two[0]!.text).toMatch(/^Estas partes não aparecem/);
    expect(two[0]!.pieces.map((p) => p.name)).toEqual(["Cós", "Pala"]);
  });
});
