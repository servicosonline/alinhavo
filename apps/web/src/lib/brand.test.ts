import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../../../..");
const DIRS = ["apps/web/src", "supabase/functions", ...readdirSync(path.join(ROOT, "packages")).map((p) => `packages/${p}/src`)];
const THIS = path.join("lib", "brand.test.ts");

/**
 * O nome antigo não volta (docs/23-plano-troca-de-nome.md). Vale só com maiúscula: "alinhavo" em minúsculas é o
 * ponto de costura, os pacotes `@alinhavo/*` e as chaves internas. Os cabeçalhos X-Alinhavo-* continuam saindo
 * junto com os novos, para quem já integrou os webhooks.
 */
describe("nome do produto", () => {
  it("nenhuma tela, arquivo gerado ou texto diz o nome antigo", () => {
    const found: string[] = [];
    for (const dir of DIRS) {
      for (const file of readdirSync(path.join(ROOT, dir), { recursive: true, encoding: "utf8" })) {
        if (!/\.(tsx?|css|svg|txt)$/.test(file) || file.endsWith(THIS)) continue;
        readFileSync(path.join(ROOT, dir, file), "utf8")
          .split("\n")
          .forEach((line, i) => {
            if (/alinhavo/i.test(line.replace(/X-Alinhavo-/g, "").replace(/alinhavo/g, ""))) found.push(`${dir}/${file}:${i + 1}`);
          });
      }
    }
    expect(found).toEqual([]);
  }, 30_000);
});
