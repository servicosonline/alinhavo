/**
 * O caminho dos pés na caminhada. As pernas do corpo realista são guiadas pelo
 * pé, e não por ângulos: o calcanhar toca o chão, o pé assenta e anda para trás
 * na velocidade da passada (parado no chão de quem anda), o calcanhar sobe com
 * os dedos no chão e a perna volta à frente perto da outra. O quadril e o
 * joelho saem disso em cada corpo (`realistic.ts`), então o pé pisa certo em
 * qualquer medida.
 *
 * Os números são os da marcha comum (apoio em 62% da passada, os dois pés no
 * chão por 12% dela duas vezes), escritos à mão na fase da captura do tronco. Por
 * ângulos, como a captura foi convertida, os pés abriam até 20 cm do centro e
 * o de apoio, sempre plano, flutuava 4 cm quando o calcanhar devia subir.
 */

/**
 * Um pé: `x` é a distância do centro contra a de em pé (1 = a mesma), `y` e `z`
 * quanto ele sobe e vai à frente, em % do comprimento da perna, contra em pé.
 * `pitch`: a inclinação do pé em graus, a ponta para cima; negativa, o calcanhar
 * sobe com a planta da frente parada. `toe`: a dos dedos. `yaw`: para onde ele
 * aponta, contra em pé. `orbit`: o caminho girado em volta do eixo do corpo, em
 * graus: quando o corpo inteiro vira (`root.yaw`), o contrário disso deixa o pé
 * parado no chão. `knee`: quanto o joelho abre para fora, em graus.
 */
export type FootPath = { x: number; y: number; z: number; pitch: number; toe: number; yaw?: number; orbit?: number; knee?: number };

/** O pé plano no lugar dele em pé. */
export const FOOT_STANDING: FootPath = { x: 1, y: 0, z: 0, pitch: 0, toe: 0 };

/** Fase (a de `WALK_SERIES`) em que o calcanhar direito toca o chão. */
const CONTACT = 0.12;
/** Fração da passada em que o pé está no chão. */
const STANCE = 0.62;
/** Comprimento da passada (dois passos), em % da perna. */
export const STRIDE = 118;
/** Velocidade do pé ao tocar o chão, contra a do chão: inteira, ele passava 3% da perna do ponto antes de voltar, e o joelho travava reto. */
const RETRACT = 0.35;
/** Onde o pé toca o chão, à frente do lugar dele em pé, em % da perna. */
const REACH = 32;
/** Distância do pé ao centro, contra a de em pé. */
const WIDTH = 0.55;
/** Quanto a planta sai do chão no meio do balanço, em % da perna. */
const LIFT = 3.6;
/**
 * Altura da bacia contra a de em pé, em % da perna, ao longo de um passo (0 e 1 = um calcanhar tocando o chão).
 * Tirada do joelho de apoio, que na marcha comum chega quase reto, dobra uns 17° ao receber o peso e volta a
 * quase reto: mais baixa que isto a pessoa andaria agachada; mais alta, o pé não chegaria ao chão.
 */
const HIP: readonly (readonly [number, number])[] = [
  [0, -3.7],
  [0.12, -2.8],
  [0.3, -1.75],
  [0.5, -1.3],
  [0.66, -1.45],
  [0.84, -2.5],
  [1, -3.7],
];

/** Inclinação do pé ao longo da passada, a partir do toque do calcanhar. */
const PITCH: readonly (readonly [number, number])[] = [
  [0, 16],
  [0.08, 0],
  [0.3, 0],
  [0.4, -8],
  [0.5, -24],
  [0.61, -45],
  [0.7, -36],
  [0.82, -6],
  [0.93, 14],
  [1, 16],
];

const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Curva periódica pelos pontos, sem passar deles (tangente zero onde vira). */
function periodic(keys: readonly (readonly [number, number])[], at: number): number {
  const n = keys.length - 1;
  let k = 0;
  while (k < n - 1 && keys[k + 1]![0] <= at) k++;
  const width = (i: number) => keys[((i + n) % n) + 1]![0] - keys[(i + n) % n]![0];
  const rise = (i: number) => (keys[((i + n) % n) + 1]![1] - keys[(i + n) % n]![1]) / width(i);
  const tangent = (i: number) => {
    const [a, b] = [rise(i - 1), rise(i)];
    if (a * b <= 0) return 0;
    const [w0, w1] = [2 * width(i) + width(i - 1), width(i) + 2 * width(i - 1)];
    return (w0 + w1) / (w0 / a + w1 / b);
  };
  const h = width(k);
  const u = (at - keys[k]![0]) / h;
  const [u2, u3] = [u * u, u * u * u];
  return (2 * u3 - 3 * u2 + 1) * keys[k]![1] + (u3 - 2 * u2 + u) * h * tangent(k) + (3 * u2 - 2 * u3) * keys[k + 1]![1] + (u3 - u2) * h * tangent(k + 1);
}

/** O pé numa fração da passada contada do toque do calcanhar dele. */
function foot(at: number): FootPath {
  const pitch = periodic(PITCH, at);
  if (at < STANCE) return { x: WIDTH, y: 0, z: REACH - STRIDE * at, pitch, toe: Math.max(0, pitch) };
  // No ar: sai na velocidade do chão, sem tranco, e chega já voltando, mais devagar (`RETRACT`).
  const swing = 1 - STANCE;
  const u = (at - STANCE) / swing;
  const [u2, u3] = [u * u, u * u * u];
  const from = REACH - STRIDE * STANCE;
  const z = (2 * u3 - 3 * u2 + 1) * from + (3 * u2 - 2 * u3) * REACH - STRIDE * swing * (u3 - 2 * u2 + u + RETRACT * (u3 - u2));
  return { x: WIDTH, y: LIFT * Math.sin(Math.PI * u) ** 2, z, pitch, toe: pitch >= 0 ? pitch : pitch * 0.35 * smooth(u / 0.4) };
}

const wrap = (v: number) => ((v % 1) + 1) % 1;

/** Os pés (esquerdo, direito) numa fase da passada. */
export const walkFeet = (phase: number): [FootPath, FootPath] => [foot(wrap(phase - CONTACT - 0.5)), foot(wrap(phase - CONTACT))];

/** Altura da bacia numa fase da passada: a mesma curva nos dois passos. */
export const walkHipHeight = (phase: number): number => periodic(HIP, wrap(2 * (phase - CONTACT)));
