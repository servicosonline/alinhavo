import type { RenderQuality } from "./quality";
import type { StudioSettings } from "./studio";

/**
 * A pele do corpo realista na vista Tecido: os tons, de onde sai a cor de cada um e o desenho dos poros.
 * Contas puras; quem pinta é `components/prova/skin-shader.ts`. É só aparência: o corpo, a roupa e as medidas não mudam.
 */

export type SkinToneId = "neutra" | "clara" | "media" | "escura";

/**
 * Os tons oferecidos, com os nomes das fotos de catálogo (`SKIN_TONES` em `lib/ai/catalog-photo.ts`). `melanin`:
 * quanto de luz a melanina tira no verde (0 = nada). Conjunto provisório: quais tons oferecer é decisão do Paulo.
 */
export const SKIN_LOOKS: { id: SkinToneId; name: string; melanin: number | null }[] = [
  { id: "clara", name: "Pele clara", melanin: 0.25 },
  { id: "media", name: "Pele morena", melanin: 0.65 },
  { id: "escura", name: "Pele negra", melanin: 2 },
  { id: "neutra", name: "Neutra (manequim)", melanin: null },
];

/**
 * Se a pele nova vai também para as capturas, o kit, os vídeos e o link de aprovação. Decisão do Paulo, ainda não
 * tomada: até lá, o que pode chegar à cliente sai com o corpo neutro de sempre.
 */
export const REAL_SKIN_IN_SHOTS: boolean = false;

/** O tom à vista neste desenho, ou null para o corpo neutro: só no estúdio (vista Tecido), em "alta". */
export function shownSkin(settings: StudioSettings | null, quality: RenderQuality, shooting: boolean): SkinToneId | null {
  if (!settings || quality !== "alta" || settings.skin === "neutra" || (shooting && !REAL_SKIN_IN_SHOTS)) return null;
  return settings.skin;
}

export type Rgb = [number, number, number];

/** A pele sem melanina nem sangue (cor linear). De olho. */
const BASE: Rgb = [0.85, 0.7, 0.59];
/** Quanto a melanina tira de cada cor contra o verde: a curva de absorção dela, λ^−3,33 (Jacques, 2013), em 610, 545 e 460 nm. */
export const MELANIN: Rgb = [0.69, 1, 1.76];
/** O mesmo para o sangue, que tira muito verde e quase nada de vermelho. Valores arredondados. */
export const BLOOD: Rgb = [0.1, 1, 0.55];
/** O sangue de uma pele descansada. */
const RESTING_BLOOD = 0.25;
/** O pouco de luz que volta sem entrar na pele: sem ele a pele negra perdia o azul e ficava laranja. */
const SURFACE = 0.038;

/** A cor (linear) de uma pele com esta melanina: a luz que sobra depois de atravessá-la (Beer-Lambert). */
export function skinColor(melanin: number, blood = RESTING_BLOOD): Rgb {
  return BASE.map((c, k) => SURFACE + c * Math.exp(-melanin * MELANIN[k]! - blood * BLOOD[k]!)) as Rgb;
}

/** Quanto a luz se espalha por dentro (0 a 1): a melanina segura parte dela. */
export const skinScatter = (melanin: number) => 1 / (1 + 0.45 * melanin);

/** Lado do cubo de ruído e quantas células de poro cabem nele. */
export const NOISE_SIZE = 48;
const CELLS = 9;

function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Um cubo que se repete sem emenda, dois valores por ponto (0 a 255): a altura da pele de perto (as ilhas
 * separadas por linhas finas, algumas com um poro no encontro) e um ruído macio, das manchas de cor e do brilho.
 */
export function skinNoise(size = NOISE_SIZE): Uint8Array<ArrayBuffer> {
  const next = random(20261231);
  const seeds = Float32Array.from({ length: CELLS ** 3 * 3 }, () => next());
  const pore = Float32Array.from({ length: CELLS ** 3 }, () => 0.35 + 0.65 * next());
  /** A célula de −1 a CELLS, dando a volta. */
  const wrap = Int32Array.from({ length: CELLS + 2 }, (_, i) => (i - 1 + CELLS) % CELLS);
  // O ruído macio: três grades, da mais larga (com mais peso) à mais fina. Os pesos por eixo são os mesmos nos três.
  const lattice = [4, 8, 16].map((n) => ({
    n,
    v: Float32Array.from({ length: n ** 3 }, () => next()),
    share: 4 / n / 1.75,
    low: Int32Array.from({ length: size }, (_, i) => Math.floor((i / size) * n)),
    mix: Float32Array.from({ length: size }, (_, i) => smoothstep(0, 1, ((i / size) * n) % 1)),
  }));
  const soft = (x: number, y: number, z: number) => {
    let sum = 0;
    for (const { n, v, share, low, mix } of lattice) {
      const [x0, y0, z0, fx, fy, fz] = [low[x]!, low[y]! * n, low[z]! * n * n, mix[x]!, mix[y]!, mix[z]!];
      const [x1, y1, z1] = [(x0 + 1) % n, (y0 + n) % (n * n), (z0 + n * n) % n ** 3];
      const row = (o: number) => v[o + x0]! * (1 - fx) + v[o + x1]! * fx;
      const near = row(z0 + y0) * (1 - fy) + row(z0 + y1) * fy;
      sum += share * (near * (1 - fz) + (row(z1 + y0) * (1 - fy) + row(z1 + y1) * fy) * fz);
    }
    return sum;
  };
  const out = new Uint8Array(size ** 3 * 2);
  let o = 0;
  for (let zi = 0; zi < size; zi++) {
    for (let yi = 0; yi < size; yi++) {
      for (let xi = 0; xi < size; xi++) {
        const x = (xi / size) * CELLS;
        const y = (yi / size) * CELLS;
        const z = (zi / size) * CELLS;
        const cx = Math.floor(x);
        const cy = Math.floor(y);
        const cz = Math.floor(z);
        let d1 = 9;
        let d2 = 9;
        let deep = 0;
        for (let k = -1; k <= 1; k++) {
          for (let j = -1; j <= 1; j++) {
            const row = (wrap[cz + k + 1]! * CELLS + wrap[cy + j + 1]!) * CELLS;
            for (let i = -1; i <= 1; i++) {
              const id = row + wrap[cx + i + 1]!;
              const dx = cx + i + seeds[id * 3]! - x;
              const dy = cy + j + seeds[id * 3 + 1]! - y;
              const dz = cz + k + seeds[id * 3 + 2]! - z;
              const d = dx * dx + dy * dy + dz * dz;
              if (d < d1) {
                d2 = d1;
                d1 = d;
                deep = pore[id]!;
              } else if (d < d2) d2 = d;
            }
          }
        }
        const close = Math.sqrt(d1);
        const line = smoothstep(0, 0.35, Math.sqrt(d2) - close);
        const pit = 1 - deep * (1 - smoothstep(0.08, 0.34, close));
        out[o++] = Math.round(255 * line * pit);
        out[o++] = Math.round(255 * soft(xi, yi, zi));
      }
    }
  }
  return out;
}
