import { MOTIONS, type MotionId } from "@alinhavo/cloth";

/**
 * Movimento na Prova ("preparar e tocar"): o Worker calcula o movimento
 * inteiro mais devagar que o tempo real e a cena toca os quadros em volta.
 * Regras puras da tela; a simulação mora no cloth (`createMotionRun`).
 */

/** Quadros guardados por segundo (a cena toca nesta velocidade). */
export const MOTION_FPS = 30;

/** Os movimentos para o seletor, na ordem do cloth. */
export const MOTION_OPTIONS: readonly { id: MotionId; name: string; hint: string }[] = MOTIONS.map((m) => ({ id: m.id, name: m.name, hint: m.hint }));

export const motionName = (id: MotionId) => MOTION_OPTIONS.find((m) => m.id === id)?.name ?? id;

/** Junta os quadros (todos do mesmo tamanho) num bloco só, para mandar do Worker sem copiar. */
export function packFrames(frames: readonly Float32Array[]): Float32Array {
  const size = frames[0]?.length ?? 0;
  const out = new Float32Array(size * frames.length);
  frames.forEach((f, i) => {
    if (f.length !== size) throw new Error("Os quadros do movimento precisam ter o mesmo tamanho.");
    out.set(f, i * size);
  });
  return out;
}

/** O quadro `index` de um bloco de `count` quadros (vista, sem cópia). */
export function frameOf(packed: Float32Array, count: number, index: number): Float32Array {
  const size = count > 0 ? packed.length / count : 0;
  const i = Math.min(count - 1, Math.max(0, Math.floor(index)));
  return packed.subarray(i * size, (i + 1) * size);
}

/** Lugar entre dois quadros guardados: `mix` é quanto do segundo (0 a menos de 1). */
export type MotionMoment = { from: number; to: number; mix: number };

/**
 * Os dois quadros guardados do movimento em volta do instante `t` (s), em
 * volta: depois do último vem o primeiro (no looping, a pose seguinte da
 * passada; nos outros, em pé com em pé).
 */
export function motionBetween(t: number, fps: number, count: number): MotionMoment {
  if (count <= 1 || !(fps > 0)) return { from: 0, to: 0, mix: 0 };
  const at = (Math.max(0, t) * fps) % count;
  const from = Math.min(count - 1, Math.floor(at));
  return { from, to: (from + 1) % count, mix: at - from };
}

/**
 * O quadro misturado de um bloco de `count` quadros, em `out` (do tamanho de
 * um quadro). A roupa e o corpo usam o mesmo momento.
 */
export function blendFrame(packed: Float32Array, count: number, { from, to, mix }: MotionMoment, out: Float32Array): Float32Array {
  const a = frameOf(packed, count, from);
  if (mix === 0) {
    out.set(a);
    return out;
  }
  const b = frameOf(packed, count, to);
  for (let i = 0; i < out.length; i++) out[i] = a[i]! + (b[i]! - a[i]!) * mix;
  return out;
}

/**
 * Tempo mínimo (ms) entre dois desenhos do movimento: em 60, 75 e 90 Hz, todo
 * quadro da tela; em 120 e 144 Hz, um sim e um não (mais que isso não se vê e
 * custa refazer a roupa inteira).
 */
export const MOTION_DRAW_MS = 10;

/**
 * Os quadros que tocam em volta, de um movimento com trecho de looping
 * (`MotionClip.loop`). O corpo já volta à mesma pose no fim do trecho, então
 * vão os quadros dele sem o último (igual ao primeiro). A roupa não: ela ainda
 * assenta alguns mm por passada. Cada quadro dela mistura a passada do trecho
 * com a de antes, na mesma pose, e no fim chega onde o trecho começa: a
 * diferença se espalha pela volta inteira, em vez de pular na emenda.
 * Sem trecho, devolve tudo como veio.
 */
export function loopFrames(
  garment: readonly Float32Array[],
  body: readonly Float32Array[],
  loop: { from: number; to: number } | undefined,
  fps: number,
): { garment: readonly Float32Array[]; body: readonly Float32Array[] } {
  if (!loop) return { garment, body };
  const start = Math.round(loop.from * fps);
  const count = Math.round(loop.to * fps) - start;
  if (count < 1 || start < count || start + count > garment.length) return { garment, body };
  const mixed = Array.from({ length: count }, (_, i) => {
    const w = i / count;
    const now = garment[start + i]!;
    const before = garment[start + i - count]!;
    return now.map((v, k) => v * (1 - w) + before[k]! * w);
  });
  return { garment: mixed, body: body.slice(start, start + count) };
}

/** Texto do preparo ("Preparando o movimento… 40%"). */
export function motionProgressText(done: number, total: number): string {
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  return `Preparando o movimento… ${pct}%`;
}
