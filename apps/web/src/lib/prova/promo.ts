/**
 * Vídeo de divulgação da Prova (redes, site): a volta 360° calculada quadro a quadro, com desfoque leve, sombra
 * suave, poeira na luz e acabamento de cor. É peça de propaganda: a cor muda, então ele nunca entra em captura,
 * kit, prova virtual ou link de aprovação. Aqui ficam só as contas; o desenho é de `Stage.film` e
 * `components/prova/promo-video.ts`.
 */
import { videoFileName } from "./video";

/** Por que não dá para montar o vídeo agora, para a tela; null = dá. */
export function promoBlock({ view, quality, busy, ready }: { view: string; quality: string; busy: boolean; ready: boolean }): string | null {
  if (!ready) return "Espere a roupa ficar pronta.";
  if (view !== "tecido") return "Troque para a vista Tecido.";
  if (quality !== "alta") return "Precisa da qualidade Alta, num computador.";
  if (busy) return "Espere terminar o que está sendo calculado.";
  return null;
}

/** "divulgacao-…": outro nome que o do vídeo da aprovação, para um não ser enviado pelo outro. */
export const promoFileName = (name: string, size: string, type: string) => videoFileName(name, size, type).replace(/^.*?-360/, "divulgacao");

/** Múltiplos de 16, o bloco do H.264: com 1080 de largura sobrava um fio verde na borda. */
export const PROMO_WIDTH = 960;
export const PROMO_HEIGHT = 1280;
export const PROMO_BITRATE = 8_000_000;
/** Desenhos somados em cada quadro. Com 8, a sombra comprida no chão saía riscada. */
export const PROMO_SAMPLES = 16;
/** Quanto do tempo do quadro o obturador fica aberto: meio quadro, o do cinema. Mais que isso esconde o caimento. */
export const PROMO_SHUTTER = 0.5;

/** Os instantes somados num quadro, em fração dele (0 a `PROMO_SHUTTER`), fora de ordem: nenhum lado pesa mais. */
export function shutterTimes(count: number, shutter = PROMO_SHUTTER): number[] {
  // Passo primo com a contagem, perto da razão áurea: passa por todos uma vez.
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  let step = Math.max(1, Math.round(count * 0.618));
  while (gcd(step, count) !== 1) step++;
  return Array.from({ length: count }, (_, i) => ((((i * step) % count) + 0.5) / count) * shutter);
}

/** Os dois quadros guardados do movimento em volta do instante `t` (s) e quanto do segundo; depois do último vem o primeiro. */
export function motionBetween(t: number, fps: number, count: number): { from: number; to: number; mix: number } {
  if (count <= 1 || !(fps > 0)) return { from: 0, to: 0, mix: 0 };
  const at = (Math.max(0, t) * fps) % count;
  const from = Math.min(count - 1, Math.floor(at));
  return { from, to: (from + 1) % count, mix: at - from };
}

/** Grãos de poeira na cena. */
export const DUST_COUNT = 140;

export type DustGrain = { x: number; y: number; z: number; /** Diâmetro em metros (já fora de foco). */ size: number; /** 0 a 1. */ glow: number };

const TAU = Math.PI * 2;
/** Número fixo por grão e canal, de 0 a 1 (o mesmo vídeo sempre). */
const seed = (i: number, channel: number) => {
  const s = Math.sin(i * 127.1 + channel * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * Um grão em `phase` (0 a 1, o vídeo inteiro), em metros, no sistema da câmera: X para a direita, Z para ela. Só
 * anda em voltas inteiras, então o vídeo emenda. Sempre atrás do corpo: na frente, o grão pareceria fiapo no tecido.
 */
export function dustGrain(i: number, phase: number): DustGrain {
  const drift = (channel: number, turns: number) => Math.sin(TAU * (phase * turns + seed(i, channel)));
  return {
    x: (seed(i, 0) - 0.5) * 3.6 + 0.12 * drift(3, 1),
    y: 0.1 + seed(i, 1) * 2.4 + 0.09 * drift(4, 1) + 0.02 * drift(5, 2),
    z: -0.8 - seed(i, 2) * 2 + 0.1 * drift(6, 1),
    size: 0.006 + 0.016 * seed(i, 7) ** 3,
    // Acende e apaga ao girar na luz.
    glow: (0.25 + 0.75 * seed(i, 8)) * (0.55 + 0.45 * drift(9, 1 + Math.floor(seed(i, 10) * 3))),
  };
}
