// Imagens dos produtos no Stripe (página de pagamento, portal e faturas): um personagem por plano, em PNG
// quadrado sobre Papel, porque o Stripe não aceita SVG. Uso, na raiz: node marca/stripe/gerar.mjs
import { mkdirSync, readFileSync } from "node:fs";
import sharp from "sharp";

const SIZE = 1024;
const ROOM = 800; // altura e largura máximas do desenho
// A tesourinha não entra: ela é o logo, que já aparece na página de pagamento.
const IMAGES = { modelista: "modelista", confeccao: "alfaiate", estilista: "gato" };
const out = "apps/web/public/stripe";

mkdirSync(out, { recursive: true });
for (const [product, character] of Object.entries(IMAGES)) {
  const svg = readFileSync(`marca/personagens/${character}.svg`);
  const drawing = await sharp(svg, { density: 300 }).trim().resize(ROOM, ROOM, { fit: "inside" }).png().toBuffer();
  await sharp({ create: { width: SIZE, height: SIZE, channels: 3, background: "#F5EFE3" } })
    .composite([{ input: drawing, gravity: "centre" }])
    .png({ palette: true })
    .toFile(`${out}/${product}.png`);
}
