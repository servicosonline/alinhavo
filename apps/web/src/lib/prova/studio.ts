/**
 * Estúdio da Prova (vista Tecido): fundo com sombra projetada, luz de lado e a opção "só a peça".
 * Aqui ficam as escolhas e as contas puras (desenho do fundo, enquadramento), sem three e sem DOM;
 * o palco (`components/prova/stage.ts`) as usa. É só apresentação: não muda a simulação nem os
 * mapas, e as vistas Pressão, Folga e Fio ficam com a luz neutra de sempre, para a cor ser lida igual.
 */

import type { SkinToneId } from "./skin";

export type BackdropId = "liso" | "persiana" | "folhagem";
export type BackdropTone = "areia" | "cinza" | "petroleo" | "grafite";

export type StudioSettings = {
  backdrop: BackdropId;
  tone: BackdropTone;
  /** De onde vem a luz, em graus a partir da câmera (negativo = esquerda de quem olha). */
  lightSide: number;
  /** Esconde o corpo e o banco: só a roupa. */
  garmentOnly: boolean;
  /** Força das rugas do tecido (0 = sem). Aparência, não caimento. */
  wrinkles: number;
  /** As rugas também nas capturas, no kit e no vídeo (o que pode ir para a cliente). */
  wrinklesInShots: boolean;
  /** Tom da pele do corpo realista (`lib/prova/skin.ts`). */
  skin: SkinToneId;
};

export const WRINKLE_LEVELS: { value: number; name: string }[] = [
  { value: 0, name: "Sem rugas" },
  { value: 1, name: "Naturais" },
  { value: 1.8, name: "Marcadas" },
];

/** Força das rugas neste desenho: nas fotos e no vídeo, só se a pessoa pediu; sem estúdio (vistas de mapa), nunca. */
export function shownWrinkles(settings: StudioSettings | null, shooting: boolean): number {
  if (!settings || (shooting && !settings.wrinklesInShots)) return 0;
  return settings.wrinkles;
}

export const BACKDROPS: { id: BackdropId; name: string }[] = [
  { id: "persiana", name: "Sombra de persiana" },
  { id: "folhagem", name: "Sombra de folhagem" },
  { id: "liso", name: "Parede lisa" },
];

/** Cor da parede no lado iluminado (sRGB). */
export const BACKDROP_TONES: { id: BackdropTone; name: string; hex: string }[] = [
  { id: "areia", name: "Areia", hex: "#d8cbb6" },
  { id: "cinza", name: "Cinza", hex: "#a9aaa9" },
  { id: "petroleo", name: "Petróleo", hex: "#54707a" },
  { id: "grafite", name: "Grafite", hex: "#4a4a4c" },
];

export const LIGHT_SIDE_MAX = 80;

export const STUDIO_DEFAULT: StudioSettings = { backdrop: "persiana", tone: "cinza", lightSide: -55, garmentOnly: false, wrinkles: 1, wrinklesInShots: false, skin: "media" };

/** Lado do desenho do fundo, em pixels: a sombra é desfocada, a placa de vídeo amplia sem perda. */
export const BACKDROP_SIZE = 256;

/** Quanto a sombra projetada escurece a parede (0 a 1). */
const SHADOW_DEPTH = 0.32;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Luz da persiana (0 = sombra, 1 = luz) em (x, y) de 0 a 1, y para baixo: faixas inclinadas dentro de uma janela. */
function blinds(x: number, y: number): number {
  const v = y - 0.28 * x;
  const phase = v * 9 - Math.floor(v * 9);
  const slat = smoothstep(0.04, 0.32, phase) * (1 - smoothstep(0.58, 0.86, phase));
  // O montante da janela, e a borda dela sumindo aos poucos.
  const post = 1 - 0.85 * (1 - smoothstep(0.012, 0.035, Math.abs(x + 0.12 * y - 0.6)));
  const inside = smoothstep(-0.05, 0.22, x) * (1 - smoothstep(0.85, 1.1, x));
  return slat * post * (0.35 + 0.65 * inside);
}

type Leaf = { x: number; y: number; ux: number; uy: number; length: number; width: number };

/** Folhas de duas palmas que entram pelos cantos; fixas (o mesmo desenho sempre). */
const LEAVES: readonly Leaf[] = (() => {
  const out: Leaf[] = [];
  const frond = (x0: number, y0: number, x1: number, y1: number, bend: number, size: number) => {
    const n = 9;
    const dx = x1 - x0;
    const dy = y1 - y0;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const lift = bend * 4 * t * (1 - t);
      const x = x0 + dx * t - dy * lift;
      const y = y0 + dy * t + dx * lift;
      const angle = Math.atan2(dy + dx * bend * 4 * (1 - 2 * t), dx - dy * bend * 4 * (1 - 2 * t));
      const length = size * (0.45 + 0.55 * Math.sin(Math.PI * (0.15 + 0.8 * t)));
      for (const side of [-1, 1]) {
        const a = angle + side * (1.15 - 0.55 * t);
        out.push({ x, y, ux: Math.cos(a), uy: Math.sin(a), length, width: length * 0.075 });
      }
    }
  };
  frond(-0.15, 0.16, 0.4, 0.4, -0.16, 0.3);
  frond(1.12, 0.1, 0.58, 0.5, 0.18, 0.34);
  frond(0.95, 1.1, 0.72, 0.62, -0.12, 0.24);
  return out;
})();

/** Luz da folhagem em (x, y): 0 atrás de uma folha, 1 fora; a borda fica mais mole na ponta da folha. */
function foliage(x: number, y: number): number {
  let light = 1;
  for (const l of LEAVES) {
    const px = x - l.x;
    const py = y - l.y;
    const along = (px * l.ux + py * l.uy) / l.length;
    if (along < -0.4 || along > 1.4) continue;
    // Fora das pontas, a distância até a ponta (a folha termina redonda, não cortada).
    const beyond = Math.max(0, -along, along - 1) * l.length;
    const across = Math.hypot(px * l.uy - py * l.ux, beyond);
    const t = clamp01(along);
    const half = l.width * Math.sin(Math.PI * (0.12 + 0.84 * t));
    const soft = 0.014 + 0.026 * t;
    light *= 1 - 0.92 * (1 - smoothstep(half - soft, half + soft, across)) * (1 - 0.45 * t);
  }
  return light;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Onde o chão do estúdio acaba e começa a curva da parede, atrás do corpo, em metros: além da sombra mais longa dele (~3 m). */
const FLOOR_END = 3.4;
/** Altura da curva entre o chão e a parede, em metros. */
const FLOOR_CURVE = 0.8;
/** Quanto o chão, que recebe a luz de cima, é mais claro que a parede. */
const FLOOR_LIGHT = 0.1;
/** Quanto o encontro dos dois escurece. */
const FLOOR_CORNER = 0.07;
/** A câmera nunca é tratada como mais baixa que isto, em metros. */
const MIN_EYE = 0.05;

/** De onde a câmera vê o chão. `behind`: do olho até o corpo, na horizontal (m); `pitch`: quanto olha para baixo (rad). */
export type FloorView = { eye: number; behind: number; pitch: number; /** Vertical, em graus. */ fov: number; aspect: number };

/**
 * O que não muda com a câmera, dois valores por ponto (primeira linha embaixo): a luz da parede (mais clara do lado
 * da luz, escura nos cantos) e a da janela (0 = sombra, 1 = luz).
 */
export function backdropShade({ backdrop, lightSide }: Pick<StudioSettings, "backdrop" | "lightSide">, size = BACKDROP_SIZE): Float32Array {
  const side = lightSide / LIGHT_SIDE_MAX;
  const out = new Float32Array(size * size * 2);
  for (let row = 0; row < size; row++) {
    const y = 1 - (row + 0.5) / size;
    for (let col = 0; col < size; col++) {
      const x = (col + 0.5) / size;
      // Com a luz da direita, a sombra vem espelhada.
      const sx = side > 0 ? 1 - x : x;
      const falloff = 1 + 0.16 * side * (x - 0.5) * 2 - 0.1 * (y - 0.4);
      const corner = 1 - 0.3 * smoothstep(0.35, 0.8, Math.hypot(x - 0.5, y - 0.5));
      const i = (row * size + col) * 2;
      out[i] = falloff * corner;
      out[i + 1] = backdrop === "persiana" ? blinds(sx, y) : backdrop === "folhagem" ? foliage(sx, y) : 1;
    }
  }
  return out;
}

/**
 * Quanto uma linha do fundo (`y` de 0 a 1, para baixo) é chão: 0 = parede, 1 = chão, no meio a curva. A parede
 * gira com a câmera, que não tomba: o encontro dos dois é sempre uma linha horizontal na tela.
 */
export function floorAt(view: FloorView, y: number): number {
  const eye = Math.max(MIN_EYE, view.eye);
  const down = view.pitch + Math.atan(((y - 0.5) * 2 * Math.tan((view.fov * Math.PI) / 360)) / coverRepeat(view.aspect).y);
  const far = view.behind + FLOOR_END;
  return smoothstep(Math.atan2(eye - FLOOR_CURVE, far + FLOOR_CURVE), Math.atan2(eye, far), down);
}

/**
 * O fundo inteiro (RGBA 8 bits, sRGB, primeira linha embaixo, como a DataTexture lê): a parede na cor
 * escolhida, mais clara do lado da luz e escura nos cantos, com a sombra projetada por cima. Com `view`, a
 * parede faz a curva e vira chão, liso: listras da janela espremidas no horizonte confundiam a roupa. `shade` é o `backdropShade` destas escolhas.
 */
export function backdropPixels(
  settings: Pick<StudioSettings, "backdrop" | "tone" | "lightSide">,
  size = BACKDROP_SIZE,
  view: FloorView | null = null,
  shade = backdropShade(settings, size),
  out = new Uint8Array(size * size * 4),
) {
  const [r, g, b] = hexToRgb(BACKDROP_TONES.find((t) => t.id === settings.tone)!.hex);
  for (let row = 0; row < size; row++) {
    const floor = view ? floorAt(view, 1 - (row + 0.5) / size) : 0;
    const lit = (1 + FLOOR_LIGHT * floor) * (1 - FLOOR_CORNER * 4 * floor * (1 - floor));
    const depth = SHADOW_DEPTH * (1 - floor);
    for (let col = 0; col < size; col++) {
      const at = row * size + col;
      const k = shade[at * 2]! * lit * (1 - depth * (1 - shade[at * 2 + 1]!));
      const i = at * 4;
      out[i] = Math.min(255, Math.round(r * k));
      out[i + 1] = Math.min(255, Math.round(g * k));
      out[i + 2] = Math.min(255, Math.round(b * k));
      out[i + 3] = 255;
    }
  }
  return out;
}

/** Trecho do fundo quadrado que cobre uma tela desta proporção sem esticar (como `background-size: cover`). */
export function coverRepeat(aspect: number): { x: number; y: number } {
  return aspect >= 1 ? { x: 1, y: 1 / aspect } : { x: aspect, y: 1 };
}

/** Folga em volta da peça enquadrada. */
const FRAME_MARGIN = 1.18;
/** Folga em volta do corpo inteiro nas fotos e no vídeo: o pé e a sombra dele no chão aparecem. */
export const BODY_FRAME_MARGIN = 1.08;

/**
 * Distância da câmera (do meio da peça) para ela caber na tela. `radius` é meia largura vista de
 * qualquer lado, `halfHeight` meia altura, na mesma unidade; `fov` vertical em graus.
 */
export function frameDistance(radius: number, halfHeight: number, fov: number, aspect: number, margin = FRAME_MARGIN): number {
  const tan = Math.tan((fov * Math.PI) / 360);
  return radius + margin * Math.max(halfHeight / tan, radius / (tan * aspect));
}
