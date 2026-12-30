// Personagens dos e-mails do login: PNG, porque Gmail e Outlook não mostram SVG.
// Uso, na raiz do projeto: node marca/emails/gerar.mjs [pasta dos SVG]
// Fundo Papel opaco: transparente, o traço some no modo escuro. 3x a altura em que aparece (112 px).
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const sharp = createRequire(createRequire(path.join(root, "apps/web/package.json")).resolve("next/package.json"))("sharp");
const from = process.argv[2] ?? path.join(root, "marca/personagens");
const HEIGHT = 112;

for (const name of ["modelista", "alfaiate", "tesourinha", "garca", "gato"]) {
  const drawing = await sharp(path.join(from, `${name}-pequeno.svg`), { density: 144 }).trim().toBuffer();
  const out = path.join(root, "apps/web/public/emails", `${name}.png`);
  const { width, height, size } = await sharp(drawing)
    .resize({ height: HEIGHT * 3 }).flatten({ background: "#f5efe3" }).png({ palette: true }).toFile(out);
  console.log(name, `${Math.round((width * HEIGHT) / height)}x${HEIGHT}`, size);
}
