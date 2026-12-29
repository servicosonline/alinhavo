/**
 * Foto de estúdio da Prova (capturas e kit na vista Tecido): a imagem é a média de vários quadros, cada um com
 * a luz num ponto diferente da caixa de luz e a câmera deslocada menos de um pixel. A média dá o que uma luz
 * grande dá: a sombra fica nítida perto de quem a faz e se abre com a distância, e o contorno sai liso.
 * Aqui ficam só as contas (onde cada quadro põe a luz e a câmera); o desenho é de `components/prova/studio-shot.ts`.
 */

/** Quadros somados numa foto. */
export const SHOT_SAMPLES = 32;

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
