import { LineCapStyle, rgb, type PDFPage } from "pdf-lib";
import { BIRD, BIRD_IN_LOGO, LOGO_BOX, NAME, STITCH, STITCH_WIDTH } from "./brand-paths";

const INK = rgb(0x1d / 255, 0x1b / 255, 0x18 / 255);
const THREAD = rgb(0xc4 / 255, 0x3a / 255, 0x26 / 255);

/** O logo da Sartelia em vetor, com o canto de cima à esquerda em (`x`, `top`) e a altura em pontos. Devolve a largura. */
export function drawBrandLogo(page: PDFPage, x: number, top: number, height: number): number {
  const [bx, by, bw, bh] = LOGO_BOX.split(" ").map(Number) as [number, number, number, number];
  const k = height / bh;
  const ox = x - bx * k;
  const oy = top + by * k;
  const bird = { x: ox + BIRD_IN_LOGO.x * k, y: oy - BIRD_IN_LOGO.y * k, scale: BIRD_IN_LOGO.scale * k };
  page.drawSvgPath(BIRD, { ...bird, color: INK });
  page.drawSvgPath(STITCH, { ...bird, borderColor: THREAD, borderWidth: STITCH_WIDTH, borderLineCap: LineCapStyle.Round });
  page.drawSvgPath(NAME, { x: ox, y: oy, scale: k, color: INK });
  return bw * k;
}
