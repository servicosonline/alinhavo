import type { FabricId } from "./protocol";
import type { WrinkleLook } from "./wrinkles";

/**
 * Aparência de cada tecido na Prova: trama (relevo e cor dos fios), brilho e
 * tamanho real do ladrilho. Tudo gerado aqui, sem imagem de fora (sem
 * licença e sem download). Os valores são de olho, como os presets da
 * simulação: a calibrar com tecido de verdade.
 *
 * O ladrilho da trama vai no UV da roupa, que está em mm no tecido plano
 * (`garmentUv`): `tileMm` é quanto tecido real um ladrilho cobre, e os fios
 * saem alinhados ao fio do molde.
 *
 * A trama está no tamanho de verdade (a malha tem ~14 colunas por cm): aparece
 * de perto e some de longe, como no tecido. Não a engrosse para aparecer de
 * longe: ali quem faz o tecido são as rugas (`wrinkles.ts`) e a cor, que leva o mesclado (fiapos ao longo do
 * fio e manchas leves, num ladrilho de 40–60 cm deslocado por parte, para não
 * se repetir à vista), que é o que faz o tecido parecer tecido na distância
 * da Prova.
 */

export type WeaveKind = "tela" | "sarja" | "jersey" | "canelado";

export type FabricLook = {
  weave: WeaveKind;
  /** Lado do ladrilho da trama, em mm de tecido. */
  tileMm: number;
  /** Fios (ou colunas de malha) por ladrilho, em cada direção. */
  threads: number;
  /** Força do relevo (1 = o fio com a altura de verdade, `THREAD_RELIEF`). */
  normalScale: number;
  /** Quanto cada fio engrossa e afina (0 = fio de máquina, 1 = fio rústico). */
  irregular: number;
  /** Quanto a trama clareia onde aparece (jeans: urdume índigo, trama crua). */
  weftTone?: number;
  /** Rugas de aparência (só na vista Tecido). */
  wrinkle: WrinkleLook;
  roughness: number;
  /** Brilho aveludado das fibras (0 a 1), visto de raspão. */
  sheen: number;
  sheenRoughness: number;
  /** Lado do ladrilho do mesclado, em mm de tecido. */
  heatherMm: number;
  /** Fiapos (fios de tom diferente) por ladrilho do mesclado, na trama. */
  heatherStreaks: number;
  /** Quanto o mesclado escurece a cor no ponto mais escuro (0 a 1). No jeans, o índigo irregular. */
  heather: number;
  /** Fração de luz que atravessa o tecido (0 = opaco, 1 = transparente). Só chiffon, linho fino e viscose. */
  transmission?: number;
  /** Distância em mm para a luz perder metade da intensidade dentro do tecido (espessura óptica). */
  attenuationDistance?: number;
  /** Cor da luz após atravessar o tecido (hex). Tinge a translucidez com a cor do próprio tecido. */
  attenuationColor?: string;
};

export const FABRIC_LOOK: Record<FabricId, FabricLook> = {
  // Brilho (sheen) pequeno e por tecido, mais fosco na lã e no algodão grosso, mais liso na seda e na viscose
  // (faixas da receita de material de tecido para three.js da pesquisa: sheen 0,5–1, rugosidade do brilho 0,28–0,82).
  // Mesclado em ladrilho de 40–60 cm, até 8% de escurecimento: em 8 cm e até 24% ele virava listras.
  planoLeve: { weave: "tela", tileMm: 16.8, threads: 48, normalScale: 0.55, irregular: 0.35, roughness: 0.82, sheen: 0.6, sheenRoughness: 0.6, heatherMm: 500, heatherStreaks: 250, heather: 0.025, wrinkle: { heightMm: 1.3, count: 80, lengthMm: 120, widthMm: 9, crease: 0.5 } },
  malha: { weave: "jersey", tileMm: 16.8, threads: 24, normalScale: 0.8, irregular: 0.3, roughness: 0.9, sheen: 0.7, sheenRoughness: 0.55, heatherMm: 500, heatherStreaks: 220, heather: 0.035, wrinkle: { heightMm: 2, count: 46, lengthMm: 170, widthMm: 15, crease: 0.1 } },
  jeans: { weave: "sarja", tileMm: 20, threads: 40, normalScale: 0.9, irregular: 0.45, weftTone: 0.5, roughness: 0.93, sheen: 0.5, sheenRoughness: 0.75, heatherMm: 600, heatherStreaks: 300, heather: 0.08, wrinkle: { heightMm: 2, count: 26, lengthMm: 150, widthMm: 16, crease: 0.35 } },
  // Biblioteca (nov/2026): também de olho, a calibrar.
  tricoline: { weave: "tela", tileMm: 13.44, threads: 48, normalScale: 0.5, irregular: 0.3, roughness: 0.8, sheen: 0.55, sheenRoughness: 0.55, heatherMm: 500, heatherStreaks: 250, heather: 0.02, wrinkle: { heightMm: 1.3, count: 90, lengthMm: 115, widthMm: 8, crease: 0.65 } },
  viscose: { weave: "tela", tileMm: 14.4, threads: 48, normalScale: 0.4, irregular: 0.3, roughness: 0.65, sheen: 0.8, sheenRoughness: 0.38, heatherMm: 500, heatherStreaks: 200, heather: 0.015, transmission: 0.2, attenuationDistance: 3, attenuationColor: "#f5f0e8", wrinkle: { heightMm: 1.9, count: 50, lengthMm: 190, widthMm: 13, crease: 0.15 } },
  linho: { weave: "tela", tileMm: 22.4, threads: 32, normalScale: 0.9, irregular: 0.8, roughness: 0.92, sheen: 0.55, sheenRoughness: 0.7, heatherMm: 400, heatherStreaks: 260, heather: 0.06, transmission: 0.3, attenuationDistance: 5, attenuationColor: "#f0e8d8", wrinkle: { heightMm: 1.6, count: 120, lengthMm: 120, widthMm: 7.5, crease: 0.85 } },
  crepe: { weave: "tela", tileMm: 15.36, threads: 48, normalScale: 0.9, irregular: 0.9, roughness: 0.88, sheen: 0.65, sheenRoughness: 0.5, heatherMm: 400, heatherStreaks: 200, heather: 0.025, wrinkle: { heightMm: 1.1, count: 60, lengthMm: 130, widthMm: 11, crease: 0.15 } },
  chiffon: { weave: "tela", tileMm: 14.4, threads: 48, normalScale: 0.35, irregular: 0.25, roughness: 0.6, sheen: 0.9, sheenRoughness: 0.3, heatherMm: 500, heatherStreaks: 150, heather: 0.01, transmission: 0.6, attenuationDistance: 2, attenuationColor: "#fff8f0", wrinkle: { heightMm: 1.2, count: 48, lengthMm: 180, widthMm: 12, crease: 0.1 } },
  sarja: { weave: "sarja", tileMm: 16.8, threads: 40, normalScale: 0.8, irregular: 0.35, roughness: 0.9, sheen: 0.55, sheenRoughness: 0.72, heatherMm: 500, heatherStreaks: 250, heather: 0.045, wrinkle: { heightMm: 1.7, count: 44, lengthMm: 140, widthMm: 12, crease: 0.5 } },
  jeansElastano: { weave: "sarja", tileMm: 18, threads: 40, normalScale: 0.85, irregular: 0.4, weftTone: 0.5, roughness: 0.92, sheen: 0.5, sheenRoughness: 0.72, heatherMm: 600, heatherStreaks: 300, heather: 0.07, wrinkle: { heightMm: 1.7, count: 30, lengthMm: 150, widthMm: 15, crease: 0.3 } },
  ribana: { weave: "canelado", tileMm: 19.2, threads: 24, normalScale: 0.9, irregular: 0.25, roughness: 0.9, sheen: 0.7, sheenRoughness: 0.55, heatherMm: 500, heatherStreaks: 220, heather: 0.03, wrinkle: { heightMm: 1.3, count: 36, lengthMm: 160, widthMm: 14, crease: 0.05 } },
  moletom: { weave: "jersey", tileMm: 19, threads: 20, normalScale: 0.75, irregular: 0.45, roughness: 0.95, sheen: 0.75, sheenRoughness: 0.8, heatherMm: 400, heatherStreaks: 200, heather: 0.05, wrinkle: { heightMm: 2.2, count: 26, lengthMm: 180, widthMm: 22, crease: 0 } },
};

/** Lado padrão do ladrilho, em pixels. */
export const WEAVE_SIZE = 512;

/** Altura do fio ÷ largura dele. */
export const THREAD_RELIEF = 0.35;

/** Quanto o vão entre os fios escurece a cor. */
const THREAD_CAVITY = 0.4;

/** Força para `heightToNormal`: a inclinação de verdade do fio com `THREAD_RELIEF`. */
export function weaveStrength(threads: number, size = WEAVE_SIZE): number {
  return (THREAD_RELIEF * size) / threads / 2;
}

/** Lado do ladrilho do mesclado, em pixels (~1 mm por pixel num ladrilho de 50 cm). */
export const HEATHER_SIZE = 512;

/**
 * Cor do brilho (sheen) a partir da cor do tecido, em RGB linear: a cor
 * clareada (`SHEEN_LIGHTEN` do caminho até o branco) vezes `SHEEN_GAIN`. Com
 * o branco de antes o brilho virava uma borda leitosa em todo tecido.
 */
export const SHEEN_LIGHTEN = 0.25;
export const SHEEN_GAIN = 0.62;

export function sheenTint(linear: readonly [number, number, number]): [number, number, number] {
  return linear.map((c) => (c + (1 - c) * SHEEN_LIGHTEN) * SHEEN_GAIN) as [number, number, number];
}

const fract = (x: number) => x - Math.floor(x);
const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Perfil de um fio redondo: 1 no meio, 0 nas bordas (x de 0 a 1 dentro do fio). */
const thread = (x: number) => Math.sin(Math.PI * Math.min(1, Math.max(0, x)));

/**
 * Altura (0 a 1) e onde a trama aparece (0 a 1) num ladrilho de `size` ×
 * `size` pixels, repetível nas quatro bordas (só funções periódicas no
 * ladrilho). Linha `y` cresce no fio (urdume, v do UV); coluna `x`, na trama.
 */
export function weaveTile(kind: WeaveKind, threads: number, size = WEAVE_SIZE, irregular = 0): { height: Float32Array; weft: Float32Array } {
  const height = new Float32Array(size * size);
  const weft = new Float32Array(size * size);
  // Grossura de cada fio ao longo dele (1 = cheia): urdume (coluna, v) e trama (linha, u).
  const along = (seed: number) => {
    const out = new Float32Array(threads * size);
    for (let t = 0; t < threads; t++)
      for (let p = 0; p < size; p++) out[t * size + p] = 1 - irregular * 0.7 * (0.4 * hash(t, 5, seed) + 0.6 * loopNoise((p + 0.5) / size, 7, t, seed));
    return out;
  };
  const warpSize = along(31);
  const fillSize = along(47);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const u = ((px + 0.5) / size) * threads;
      const v = ((py + 0.5) / size) * threads;
      const i = py * size + px;
      const col = Math.floor(u);
      const row = Math.floor(v);
      if (kind === "jersey" || kind === "canelado") {
        // Colunas de laçadas em V, uma encaixada na outra: em cada metade da coluna, pernas inclinadas
        // que sobem do meio para fora (contínuo entre colunas e entre carreiras).
        const a = Math.abs(fract(u) - 0.5) * 2;
        const leg = thread(fract(v * 1.5 - 0.8 * a)) ** 0.7;
        // Perna redonda, com sulco no meio e na borda da coluna.
        const round = 0.25 + 0.75 * thread(a) ** 0.6;
        // Canelado 1 × 1: uma coluna para fora, outra para dentro.
        const rib = kind === "canelado" ? 0.5 + 0.5 * Math.cos(Math.PI * (u - 0.5)) : 1;
        height[i] = leg * round * warpSize[col * size + py]! * (0.25 + 0.75 * rib);
        continue;
      }
      // Fio do urdume (corre em v) e fio da trama (corre em u): quem fica por cima?
      const warpUp = kind === "tela" ? mod(col + row, 2) === 0 : mod(col - row, 4) !== 0;
      const warp = thread(fract(u)) * warpSize[col * size + py]!;
      const fill = thread(fract(v)) * fillSize[row * size + px]!;
      const top = warpUp ? warp : fill;
      const under = warpUp ? fill : warp;
      height[i] = 0.35 + 0.65 * top - 0.15 * under * (1 - top);
      weft[i] = warpUp ? 0 : fill;
    }
  }
  return { height, weft };
}

/**
 * Tom de cada ponto da trama, no canal alfa do mapa de normais: o vão entre os
 * fios escurece e a trama do jeans clareia. Guardado em volta da média (128 =
 * a cor do tecido), então a cor média não muda e, de longe, o tom some.
 */
export function writeWeaveTone(normal: Uint8Array, tile: { height: Float32Array; weft: Float32Array }, weftTone = 0): void {
  const n = tile.height.length;
  const tone = new Float32Array(n);
  let mean = 0;
  for (let i = 0; i < n; i++) {
    tone[i] = THREAD_CAVITY * tile.height[i]! + weftTone * tile.weft[i]!;
    mean += tone[i]! / n;
  }
  for (let i = 0; i < n; i++) normal[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, 0.5 + (tone[i]! - mean) / 2)) * 255);
}

/**
 * Mapa de normais (RGBA 8 bits, espaço tangente, Y verde para cima) a partir
 * da altura, com vizinhos que dão a volta na borda (o ladrilho continua
 * repetível). `strength`: quanto o relevo inclina a normal. A linha cresce com
 * o v do UV, como a `DataTexture` lê (sem virar a imagem).
 */
export function heightToNormal(height: Float32Array, size: number, strength: number): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const h = (x: number, y: number) => height[mod(y, size) * size + mod(x, size)]!;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
      const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      out[i] = Math.round((-dx / len * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round((-dy / len * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }
  return out;
}

/** Número de 0 a 1 que só depende dos inteiros (o mesmo em toda máquina). */
function hash(a: number, b: number, seed: number): number {
  let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Interpolação suave entre nós (cosseno), para o ruído não ter quinas. */
const smooth = (a: number, b: number, t: number) => a + (b - a) * (0.5 - 0.5 * Math.cos(Math.PI * t));

/**
 * Ruído de valor 1D repetível: `knots` nós por volta, sorteados por (linha, nó).
 * `x` de 0 a 1 percorre a volta inteira.
 */
function loopNoise(x: number, knots: number, line: number, seed: number): number {
  const p = fract(x) * knots;
  const k = Math.floor(p);
  return smooth(hash(line, mod(k, knots), seed), hash(line, mod(k + 1, knots), seed), p - k);
}

/** Nós das manchas largas do mesclado, por volta, em cada direção. */
const BLOTCH = 4;

/**
 * Mesclado (RGBA 8 bits, multiplica a cor do tecido): fiapos que correm no
 * fio (`streaks` colunas, cada uma com o tom variando devagar ao longo dela)
 * e manchas largas. Repetível nas quatro bordas. Branco = a cor do tecido
 * como está; `strength` é quanto o ponto mais escuro escurece.
 */
export function heatherColor(size: number, streaks: number, strength: number, seed = 1): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const n = (x: number, y: number) => hash(mod(x, BLOTCH), mod(y, BLOTCH) + 101, seed);
  for (let py = 0; py < size; py++) {
    const v = (py + 0.5) / size;
    for (let px = 0; px < size; px++) {
      const u = (px + 0.5) / size;
      const col = Math.floor(u * streaks);
      // Cada coluna tem um tom próprio, que muda devagar ao longo do fio (6 nós por volta).
      const streak = hash(col, 999, seed) * 0.5 + loopNoise(v + hash(col, 7, seed), 6, col, seed) * 0.5;
      // Manchas: ruído 2D repetível.
      const bx = u * BLOTCH;
      const by = v * BLOTCH;
      const x0 = Math.floor(bx);
      const y0 = Math.floor(by);
      const top = smooth(n(x0, y0), n(x0 + 1, y0), bx - x0);
      const bottom = smooth(n(x0, y0 + 1), n(x0 + 1, y0 + 1), bx - x0);
      const blotch = smooth(top, bottom, by - y0);
      const c = 1 - strength * (0.65 * streak + 0.35 * blotch);
      const g = Math.round(c * 255);
      const i = (py * size + px) * 4;
      out[i] = g;
      out[i + 1] = g;
      out[i + 2] = g;
      out[i + 3] = 255;
    }
  }
  return out;
}
