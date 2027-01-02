// As imagens do logo, a partir dos SVG de marca/logo/gerar.py. Uso, na raiz:
// python marca/logo/gerar.py && node marca/logo/gerar.mjs && bash marca/pwa/gerar.sh
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const sharp = createRequire(createRequire(path.join(root, "apps/web/package.json")).resolve("next/package.json"))("sharp");
const at = (p) => path.join(root, p);
const logo = (name) => at(`marca/logo/sartelia-${name}.svg`);
const PAPEL = "#F5EFE3";
const TINTA = "#1D1B18";
/** O desenho na largura pedida, em PNG. */
const png = (name, width) => sharp(logo(name), { density: 300 }).resize({ width }).png();

// Para gráfica, redes e o painel do Stripe (fundo transparente).
for (const name of ["simbolo", "app"]) await png(name, 512).toFile(logo(name).replace(".svg", ".png"));
for (const name of ["horizontal", "horizontal-negativo"]) await png(name, 816).toFile(logo(name).replace(".svg", ".png"));

// Página de pagamento do Stripe: o app manda estes dois endereços (CHECKOUT_BRAND). Até 512 KB cada.
await png("horizontal", 816).toFile(at("apps/web/public/stripe/logo.png"));
await png("app", 512).toFile(at("apps/web/public/stripe/icone.png"));

// E-mails do login: 3x o tamanho em que aparece (143 x 36). Fundo Papel opaco: transparente, some no modo escuro.
await sharp(logo("horizontal"), { density: 300 }).resize({ height: 108 }).flatten({ background: PAPEL }).png({ palette: true }).toFile(at("apps/web/public/emails/logo.png"));

// Ícone do iPhone: quadrado cheio, porque o aparelho arredonda os cantos.
await sharp(logo("app"), { density: 300 }).resize(180, 180).flatten({ background: TINTA }).removeAlpha().png().toFile(at("apps/web/src/app/apple-icon.png"));

// favicon.ico com PNG dentro: o desenho pequeno em 16 e 32, o inteiro em 48.
const icons = await Promise.all([["app-pequeno", 16], ["app-pequeno", 32], ["app", 48]].map(async ([n, s]) => [s, await png(n, s).ensureAlpha().toBuffer()]));
const head = Buffer.alloc(6 + 16 * icons.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(icons.length, 4);
let offset = head.length;
icons.forEach(([size, data], i) => {
  const e = 6 + 16 * i;
  head.writeUInt8(size, e);
  head.writeUInt8(size, e + 1);
  head.writeUInt16LE(1, e + 4);
  head.writeUInt16LE(32, e + 6);
  head.writeUInt32LE(data.length, e + 8);
  head.writeUInt32LE(offset, e + 12);
  offset += data.length;
});
writeFileSync(at("apps/web/src/app/favicon.ico"), Buffer.concat([head, ...icons.map(([, d]) => d)]));
console.log("ok:", readFileSync(at("apps/web/src/app/favicon.ico")).length, "bytes no favicon");
