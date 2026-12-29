/**
 * Foto de estúdio da Prova (capturas e kit na vista Tecido): a imagem é a média de vários quadros, cada um com
 * a luz num ponto diferente da caixa de luz e a câmera deslocada menos de um pixel. A média dá o que uma luz
 * grande dá: a sombra fica nítida perto de quem a faz e se abre com a distância, e o contorno sai liso.
 * Aqui ficam só as contas (onde cada quadro põe a luz e a câmera); o desenho é de `components/prova/studio-shot.ts`.
 */

/** Quadros somados numa foto. */
export const SHOT_SAMPLES = 32;

/** Quadros só com a luz ambiente (sem sombra, então poucos bastam para o contorno). */
export const AMBIENT_SAMPLES = 8;

/** Quanto tempo a cena fica parada antes de a foto começar a se formar na tela, em ms. */
export const STILL_DELAY_MS = 250;

/**
 * Quanto um ponto da roupa pode andar (mm) sem contar como movimento. A simulação segue mandando quadros depois
 * de a roupa assentar; sem isto, a foto só apareceria com ela pausada. Um ponto da imagem vale uns 2,5 mm no
 * enquadramento inicial. Medido: o jeans fica dentro disto em ~8 s e a viscose em ~18 s.
 */
export const STILL_CLOTH_MM = 0.5;

/** O mesmo com a foto já se formando ou na tela: mais folga, para ela não ir e voltar num tecido que ainda se acomoda. */
export const HOLD_CLOTH_MM = 1;

/** Se nenhum ponto andou mais que `limit` (as duas listas do mesmo tamanho). */
export function sameWithin(a: ArrayLike<number>, b: ArrayLike<number>, limit: number): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!(Math.abs(a[i]! - b[i]!) <= limit)) return false;
  return true;
}

/** Quanto a câmera pode andar (m) sem contar como movimento: o fim do amortecimento da órbita, que não se vê. */
export const STILL_TOLERANCE = 0.0002;

/** Raio da caixa de luz principal, em metros, com ela a 3,8 m da roupa. */
export const KEY_LIGHT_RADIUS = 0.55;

/** Raio da luz de cima, em metros, a 3,5 m do chão. */
export const TOP_LIGHT_RADIUS = 0.8;

export type ShotSample = {
  /** Lugar na luz principal, num disco de raio 1. */
  key: { x: number; y: number };
  /** Lugar na luz de cima, num disco de raio 1. */
  top: { x: number; y: number };
  /** Deslocamento da câmera, em pixels (−0,5 a 0,5). */
  pixel: { x: number; y: number };
};

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** Sequência R2 (Roberts): cobre o quadrado por igual com qualquer número de pontos. */
const R2_X = 0.7548776662466927;
const R2_Y = 0.5698402909980532;

const disk = (i: number, count: number, turn: number) => {
  const r = Math.sqrt((i + 0.5) / count);
  const a = i * GOLDEN_ANGLE + turn;
  return { x: r * Math.cos(a), y: r * Math.sin(a) };
};

/**
 * Os lugares de cada quadro: sempre os mesmos (a mesma roupa dá a mesma foto) e centrados, para a média não
 * mudar a direção da luz nem deslocar a imagem.
 */
export function shotSamples(count: number): ShotSample[] {
  const samples = Array.from({ length: count }, (_, i) => ({
    key: disk(i, count, 0),
    // De trás para a frente: a luz de cima e a principal não andam juntas.
    top: disk(count - 1 - i, count, 1),
    pixel: { x: ((0.5 + (i + 1) * R2_X) % 1) - 0.5, y: ((0.5 + (i + 1) * R2_Y) % 1) - 0.5 },
  }));
  for (const name of ["key", "top", "pixel"] as const) {
    const mx = samples.reduce((s, p) => s + p[name].x, 0) / count;
    const my = samples.reduce((s, p) => s + p[name].y, 0) / count;
    for (const p of samples) p[name] = { x: p[name].x - mx, y: p[name].y - my };
  }
  return samples;
}

/**
 * Direções de onde vem a luz da cúpula, uma por quadro, espalhadas por igual em volta (esfera de Fibonacci).
 * A sombra média delas diz quanto da luz ambiente chega a cada ponto.
 */
export function domeDirection(i: number, count: number): { x: number; y: number; z: number } {
  const y = 1 - (2 * i + 1) / count;
  const r = Math.sqrt(1 - y * y);
  const a = i * GOLDEN_ANGLE;
  return { x: r * Math.cos(a), y, z: r * Math.sin(a) };
}
