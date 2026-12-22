/**
 * Rugas do tecido na vista Tecido: relevo de centímetros, entre o fio (`weave.ts`) e a dobra grande
 * da simulação. **É aparência, não caimento:** o desenho não sabe onde o corpo aperta. Por isso nunca
 * aparece em Pressão, Folga e Fio, e só entra nas capturas e no vídeo se a pessoa pedir.
 *
 * Gerado aqui (sem imagem de fora), repetível nas bordas e igual em toda máquina. Valores de olho.
 */

export type WrinkleLook = {
  /** Altura de uma ruga, em mm. */
  heightMm: number;
  /** Quantas rugas num ladrilho (`WRINKLE_MM` de lado). */
  count: number;
  /** Comprimento e meia-largura de uma ruga, em mm (as duas variam em volta destes). */
  lengthMm: number;
  widthMm: number;
  /** 0 = crista redonda (malha); 1 = vinco em bico (linho). */
  crease: number;
};

/** Lado do ladrilho das rugas, em mm de tecido e em pixels. */
export const WRINKLE_MM = 500;
export const WRINKLE_SIZE = 256;

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Número de 0 a 1 que só depende dos inteiros. */
function hash(a: number, b: number, seed: number): number {
  let h = Math.imul(a + 1, 374761393) ^ Math.imul(b + 1, 668265263) ^ Math.imul(seed + 1, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const frac = (x: number) => x - Math.floor(x);
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Ruído de gradiente (−1 a 1, aproximado) com `cells` células por volta: repete em x e y de 0 a 1. */
function noise(cells: number, seed: number): (x: number, y: number) => number {
  const gx = new Float32Array(cells * cells);
  const gy = new Float32Array(cells * cells);
  for (let i = 0; i < gx.length; i++) {
    const a = hash(i % cells, Math.floor(i / cells), seed) * Math.PI * 2;
    gx[i] = Math.cos(a);
    gy[i] = Math.sin(a);
  }
  return (x, y) => {
    const px = x * cells;
    const py = y * cells;
    const x0 = Math.floor(px);
    const y0 = Math.floor(py);
    const fx = px - x0;
    const fy = py - y0;
    const left = mod(x0, cells);
    const right = mod(x0 + 1, cells);
    const low = mod(y0, cells) * cells;
    const high = mod(y0 + 1, cells) * cells;
    const a = gx[low + left]! * fx + gy[low + left]! * fy;
    const b = gx[low + right]! * (fx - 1) + gy[low + right]! * fy;
    const c = gx[high + left]! * fx + gy[high + left]! * (fy - 1);
    const d = gx[high + right]! * (fx - 1) + gy[high + right]! * (fy - 1);
    const u = fade(fx);
    const bottom = a + (b - a) * u;
    return (bottom + (c + (d - c) * u - bottom) * fade(fy)) * 1.4;
  };
}

/**
 * Altura das rugas num ladrilho de `size` × `size`, em alturas de uma ruga (1 = `heightMm`), para
 * cima e para baixo. Cada ruga é um vinco comprido, quase reto, que afina nas pontas: contorno de
 * ruído (a outra saída óbvia) fecha em curvas e vira desenho de minhoca. Por baixo, uma ondulação larga.
 */
export function wrinkleHeight(look: Omit<WrinkleLook, "heightMm">, seed: number, size = WRINKLE_SIZE): Float32Array {
  const out = new Float32Array(size * size);
  const mm = WRINKLE_MM / size;
  const swell = noise(5, seed + 6);
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) out[row * size + col] = 0.5 * swell((col + 0.5) / size, (row + 0.5) / size);
  }
  const power = 2 - 0.7 * look.crease;
  for (let k = 0; k < look.count; k++) {
    const rnd = (n: number) => hash(k, n, seed);
    // Sequência R2 (Roberts): os centros cobrem o ladrilho por igual, sem buraco nem amontoado.
    const x0 = frac(seed * 0.137 + k * 0.7548776662) * WRINKLE_MM;
    const y0 = frac(seed * 0.291 + k * 0.5698402909) * WRINKLE_MM;
    const angle = rnd(3) * Math.PI;
    const half = (look.lengthMm / 2) * (0.5 + rnd(4));
    const width = look.widthMm * (0.6 + 0.8 * rnd(5));
    // Curva leve, para um lado ou para o outro.
    const bend = (rnd(6) - 0.5) * 0.5 * half;
    const level = (0.4 + 0.6 * rnd(7)) * (rnd(8) < 0.3 ? -1 : 1);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const reach = Math.ceil((half + width * 3) / mm);
    const cx = Math.floor(x0 / mm);
    const cy = Math.floor(y0 / mm);
    for (let j = -reach; j <= reach; j++) {
      for (let i = -reach; i <= reach; i++) {
        const dx = (cx + i + 0.5) * mm - x0;
        const dy = (cy + j + 0.5) * mm - y0;
        const t = (dx * cos + dy * sin) / half;
        if (t <= -1 || t >= 1) continue;
        const taper = (1 - t * t) ** 1.5;
        const across = Math.abs(dy * cos - dx * sin - bend * t * t) / (width * (0.4 + 0.6 * taper));
        if (across > 3) continue;
        // As bordas dão a volta: o ladrilho continua repetível.
        out[mod(cy + j, size) * size + mod(cx + i, size)]! += level * taper * Math.exp(-(across ** power));
      }
    }
  }
  return out;
}

/** Força para `heightToNormal`: a inclinação de verdade de uma ruga de `heightMm` neste ladrilho. */
export function wrinkleStrength(heightMm: number, size = WRINKLE_SIZE): number {
  return heightMm / (2 * (WRINKLE_MM / size));
}
