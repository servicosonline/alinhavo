import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Todo molde lido do banco passa por `migratePattern`: versão gravada nunca é reescrita, então a tabela guarda todos os formatos. */
const SRC = join(__dirname, "..");
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/\.test\.|database\.types/.test(f));
/** `.from("pattern_versions")` com a coluna `document` inteira (não um campo dela, como `document->sizes`). */
const READ = /from\("pattern_versions"\)\s*\.select\(\s*"([^"]*)"/g;
const readsDocument = (text: string) => [...text.matchAll(READ)].some((m) => m[1]!.split(",").some((c) => c.trim() === "document" || c.trim() === "*"));

describe("leitura do molde", () => {
  const readers = files.filter((f) => readsDocument(readFileSync(join(SRC, f), "utf8")));

  it("quem lê o documento do banco o converte", () => {
    // Trava do próprio teste: se a busca deixar de achar os leitores, ele não vale nada.
    expect(readers.length).toBeGreaterThanOrEqual(8);
    // A Prova passa os moldes do look por `lookOptionsFrom`, que converte cada um; o molde dela, ali mesmo.
    expect(readers.filter((f) => !readFileSync(join(SRC, f), "utf8").includes("migratePattern("))).toEqual([]);
  });

  it("nenhuma tela junta o documento por dentro de outra tabela", () => {
    const nested = files.filter((f) => /pattern_versions(![\w]+)?\([^)]*\bdocument\b/.test(readFileSync(join(SRC, f), "utf8")));
    expect(nested).toEqual([]);
  });
});
