#!/usr/bin/env node
/**
 * Converte os movimentos capturados da CMU (Fase 7, M3) nos quadros-chave da
 * Prova (`src/body/motion-data.ts`). Roda fora do app, uma vez, quando a
 * escolha dos clipes mudar.
 *
 * Origem: CMU Graphics Lab Motion Capture Database, http://mocap.cs.cmu.edu.
 * Regra de uso (página inicial): "You may include this data in
 * commercially-sold products, but you may not resell this data directly, even
 * in converted form." Os clipes vão dentro do app, nunca como arquivo de
 * movimento para baixar. Lê só os arquivos ASF (esqueleto) e AMC (movimento);
 * nada vai para o app além dos ângulos já convertidos. Ver docs/06.
 *
 * Uso (na raiz do monorepo), com os arquivos de `CLIPS` numa pasta:
 *   curl -O http://mocap.cs.cmu.edu/subjects/141/141.asf   (e os .amc da lista)
 *   node packages/cloth/scripts/cmu-convert.mts <pasta>                 grava motion-data.ts e walk-data.ts
 *   node packages/cloth/scripts/cmu-convert.mts <pasta> --only correr   refaz só esse clipe em motion-data.ts; o resto do arquivo fica como está
 *   node packages/cloth/scripts/cmu-convert.mts <pasta> --inspect 141_19  mostra o trial a cada 0,25 s
 *
 * Como: cinemática direta do esqueleto da captura (as posições das
 * articulações), o sistema da bacia (pernas e o giro do corpo) e o do tórax
 * (braços), e `fitLimb` acha os nossos ângulos pela direção dos ossos.
 * Suavizado e amostrado a `KEY_HZ`; o deslocamento no chão fica de fora.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { bodyFrame, direction, fitLimb, rootAngles, toFrame, unwrapNear, type Frame, type LimbAngles } from "../src/body/limb-fit.ts";

type Vec3 = { x: number; y: number; z: number };
type M3 = number[]; // 3×3 por linhas

/**
 * Trechos usados de cada trial (s) e para qual movimento.
 * `hz`: quadros por segundo da captura (padrão 120). As do sujeito 141 são a 60: lida a 120, a
 * corrida dava 343 passos por minuto e a bacia caía no ar a 29–59 m/s²; a 60, 171 passos por
 * minuto e 7–15 m/s² (a gravidade é 9,8). Dançar e acenar ainda são lidas a 120, no dobro da velocidade.
 * `loop`: um ciclo começando em `from`, com o fim achado entre `min` e `max` s
 * depois (a pose mais parecida com a do começo), repetido `times` vezes.
 * `inPlace`: o rumo lento sai (a pessoa anda em curva na captura); fica só o balanço.
 * Deitar e sentar não vêm daqui (ficam os clipes escritos à mão em
 * motion.ts). Correr vem da 141_03, não da 141_01: aquela é um arranque de
 * poucos passos,
 * e a barra da calça entrava ~9 mm na canela em todo o clipe.
 * na captura de deitar a pessoa ajoelha e dobra a cintura, e o nosso tronco é
 * uma peça só; o sentar da 141 (141_17, "Sit on Stool") é num banquinho alto,
 * com os pés embaixo do assento, e a prova de calça pede a cadeira (90°).
 */
type ClipSpec = { id: string; trial: string; note: string; hz?: number; from: number; to?: number; loop?: { min: number; max: number; times: number }; inPlace?: boolean; smooth?: number; legNeutral?: "mean" };
const CLIPS: ClipSpec[] = [
  // O andar não é um trecho: é uma passada periódica (`WALK`, no fim do arquivo).
  // Corrida firme de 2,1 a 3,5 s: duas passadas de 0,7 s por ciclo. Suavizada em ±12 quadros (±0,2 s): sem isso, lida a 120 Hz, 6,7% da calça ficava mais de 3 mm dentro do corpo realista.
  { id: "correr", trial: "141_03", note: "Run", hz: 60, from: 2.1, loop: { min: 1.1, max: 1.7, times: 2 }, inPlace: true, legNeutral: "mean", smooth: 12 },
  // Na dança o cotovelo vai de esticado a todo dobrado (mãos nos ombros) em meio segundo: suavizado ±100 ms.
  { id: "dancar", trial: "141_12", note: "Dance, Twist", from: 1.0, to: 4.5, inPlace: true, smooth: 12 },
  { id: "acenar", trial: "141_16", note: "Wave Hello", from: 0.2, to: 2.2, inPlace: true },
  { id: "agachar", trial: "13_29", note: "jumping jacks, side twists, bend over, squats", from: 31.4, to: 34.6 },
];

/**
 * Abertura das pernas de cada pessoa em pé, medida na captura (média das duas
 * pernas paradas, no sistema em pé): descontada e trocada pela do nosso em pé
 * (2°), senão as pernas cruzam ou abrem.
 *   141: 141_16 de 0 a 2,5 s (em pé acenando): −3°.  13: 13_29 em 31,5 e 34,5 s (em pé, antes e depois do agachamento): 1,5°.
 * Nos ciclos de andar e correr (`legNeutral: "mean"`) o neutro é a média da
 * passada: na captura o pé cai embaixo do centro do corpo (as coxas fecham ~5°
 * a partir de um quadril largo), e o nosso quadril já é estreito, com as coxas
 * encostadas; fechar mais prendia a calça entre as pernas.
 */
const LEG_NEUTRAL: Record<string, number> = { "141": -3, "13": 1.5 };
/** Quadros do fim do ciclo misturados no começo dele, para a emenda não pular. */
const LOOP_BLEND = 18;
const REST_LEG_ABDUCTION = 2;

/** Limites do nosso corpo: o braço fora do tronco (como o em pé, 14°), cotovelo e joelho de 0 a 150°. */
const LIMITS = { armAbduction: [10, 200], elbow: [0, 150], legAbduction: [-10, 45], legFlexion: [-40, 130], knee: [0, 150] } as const;

const FPS = 120;
const KEY_HZ = 20;
const SMOOTH = 6; // quadros para cada lado na média móvel (±50 ms)
/** Janela (quadros, para cada lado) da média do rumo que sai nos clipes no lugar. */
const HEADING_WINDOW = 90;

// ---------------------------------------------------------------------------
// ASF / AMC
// ---------------------------------------------------------------------------

type Bone = { name: string; dir: Vec3; length: number; C: M3; Cinv: M3; dof: string[]; children: string[] };

const R = Math.PI / 180;
function rx(a: number): M3 { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; }
function ry(a: number): M3 { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; }
function rz(a: number): M3 { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; }
function mul(a: M3, b: M3): M3 {
  const o: number[] = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(a[i * 3]! * b[j]! + a[i * 3 + 1]! * b[3 + j]! + a[i * 3 + 2]! * b[6 + j]!);
  return o;
}
const T = (m: M3): M3 => [m[0]!, m[3]!, m[6]!, m[1]!, m[4]!, m[7]!, m[2]!, m[5]!, m[8]!];
const apply = (m: M3, v: Vec3): Vec3 => ({ x: m[0]! * v.x + m[1]! * v.y + m[2]! * v.z, y: m[3]! * v.x + m[4]! * v.y + m[5]! * v.z, z: m[6]! * v.x + m[7]! * v.y + m[8]! * v.z });
/** Euler da Acclaim (graus, x, y, z): Rz · Ry · Rx. */
const euler = (x: number, y: number, z: number) => mul(rz(z * R), mul(ry(y * R), rx(x * R)));

function readAsf(text: string) {
  const bones = new Map<string, Bone>();
  const lines = text.split(/\r?\n/);
  let section = "";
  let cur: Partial<Bone> & { axis?: number[] } = {};
  const rootChildren: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith(":")) { section = line.split(/\s+/)[0]!; continue; }
    const w = line.split(/\s+/);
    if (section === ":bonedata") {
      if (w[0] === "begin") cur = { dof: [], children: [] };
      else if (w[0] === "name") cur.name = w[1];
      else if (w[0] === "direction") cur.dir = { x: +w[1]!, y: +w[2]!, z: +w[3]! };
      else if (w[0] === "length") cur.length = +w[1]!;
      else if (w[0] === "axis") cur.axis = [+w[1]!, +w[2]!, +w[3]!];
      else if (w[0] === "dof") cur.dof = w.slice(1);
      else if (w[0] === "end") {
        const C = euler(cur.axis![0]!, cur.axis![1]!, cur.axis![2]!);
        bones.set(cur.name!, { name: cur.name!, dir: cur.dir!, length: cur.length!, C, Cinv: T(C), dof: cur.dof!, children: [] });
      }
    } else if (section === ":hierarchy") {
      if (w[0] === "begin" || w[0] === "end") continue;
      const [parent, ...kids] = w;
      if (parent === "root") rootChildren.push(...kids);
      else bones.get(parent!)!.children.push(...kids);
    }
  }
  return { bones, rootChildren };
}

function readAmc(text: string): Map<string, number[]>[] {
  const frames: Map<string, number[]>[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith(":")) continue;
    if (/^\d+$/.test(line)) { frames.push(new Map()); continue; }
    const w = line.split(/\s+/);
    frames.at(-1)!.set(w[0]!, w.slice(1).map(Number));
  }
  return frames;
}

/** Onde termina cada osso (as articulações) e o giro de cada osso, no mundo da captura. */
function forward(skel: ReturnType<typeof readAsf>, frame: Map<string, number[]>) {
  const out = new Map<string, Vec3>();
  const rot = new Map<string, M3>();
  const r = frame.get("root")!;
  const rootPos = { x: r[0]!, y: r[1]!, z: r[2]! };
  const rootM = euler(r[3]!, r[4]!, r[5]!); // eixo da raiz é 0 0 0
  out.set("root", rootPos);
  rot.set("root", rootM);
  const visit = (name: string, parentM: M3, start: Vec3) => {
    const b = skel.bones.get(name)!;
    const v = frame.get(name) ?? [];
    const a = { rx: 0, ry: 0, rz: 0 } as Record<string, number>;
    b.dof.forEach((d, i) => (a[d] = v[i] ?? 0));
    const M = mul(parentM, mul(b.C, mul(euler(a.rx!, a.ry!, a.rz!), b.Cinv)));
    const d = apply(M, b.dir);
    const end = { x: start.x + d.x * b.length, y: start.y + d.y * b.length, z: start.z + d.z * b.length };
    out.set(name, end);
    rot.set(name, M);
    for (const c of b.children) visit(c, M, end);
  };
  for (const c of skel.rootChildren) visit(c, rootM, rootPos);
  return { joints: out, rot };
}

// ---------------------------------------------------------------------------
// Os nossos ângulos
// ---------------------------------------------------------------------------

type Raw = { arms: [LimbAngles, LimbAngles]; legs: [LimbAngles, LimbAngles]; root: { yaw: number; pitch: number; roll: number }; height: number };

const REST_ARM: LimbAngles = { abduction: 14, flexion: 0, bend: 8 };
const REST_LEG: LimbAngles = { abduction: 2, flexion: 0, bend: 0 };

/**
 * O rumo vem do giro da raiz (a bacia; na pose de repouso do esqueleto é a
 * identidade: em pé, esquerda em +X, frente em +Z). Braços e pernas são
 * medidos num sistema EM PÉ que só acompanha esse rumo (Y para cima), e o
 * clipe não leva a inclinação nem o balanço da bacia (pitch e roll ficam 0):
 * o nosso tronco é uma peça só que gira em volta do chão, então 9° de balanço
 * da bacia levavam a cintura ~140 mm para o lado a cada passo e a calça
 * entrava no corpo. Assim a direção dos membros no mundo fica a da captura e o
 * tronco fica reto. (Medir no tórax também não dava: ele soma ~9° para o lado
 * nas costas, e o braço direito saía sempre ~17° mais aberto.)
 */
const asFrame = (m: M3) => m as unknown as Frame;
/** Sistema em pé virado para `yaw` graus (a mesma Ry de `rootMatrix`). */
function upright(yaw: number): Frame {
  const c = Math.cos(yaw * R), s = Math.sin(yaw * R);
  return [c, 0, s, 0, 1, 0, -s, 0, c];
}

function convert(skel: ReturnType<typeof readAsf>, frameList: Map<string, number[]>[]): Raw[] {
  const out: Raw[] = [];
  let heading: number | null = null;
  let prev: Raw | null = null;
  for (const f of frameList) {
    const { joints: p, rot } = forward(skel, f);
    const g = (n: string) => p.get(n)!;
    const pelvis = asFrame(rot.get("root")!);
    const raw0 = rootAngles(pelvis, 0);
    if (heading === null) heading = raw0.yaw;
    const body = upright(raw0.yaw);
    const root = rootAngles(pelvis, heading);
    if (prev) root.yaw = unwrapNear(root.yaw, prev.root.yaw);
    const limb = (frame: Frame, side: 1 | -1, a: string, b: string, c: string, hinge: "elbow" | "knee", before: LimbAngles) =>
      fitLimb(side, toFrame(frame, direction(g(a), g(b))), toFrame(frame, direction(g(b), g(c))), hinge, before);
    const arms: [LimbAngles, LimbAngles] = [
      limb(body, 1, "lclavicle", "lhumerus", "lradius", "elbow", prev?.arms[0] ?? REST_ARM),
      limb(body, -1, "rclavicle", "rhumerus", "rradius", "elbow", prev?.arms[1] ?? REST_ARM),
    ];
    const legs: [LimbAngles, LimbAngles] = [
      limb(body, 1, "lhipjoint", "lfemur", "ltibia", "knee", prev?.legs[0] ?? REST_LEG),
      limb(body, -1, "rhipjoint", "rfemur", "rtibia", "knee", prev?.legs[1] ?? REST_LEG),
    ];
    prev = { arms, legs, root, height: g("root").y };
    out.push(prev);
  }
  return out;
}

const flat = (r: Raw) => [
  ...r.arms.flatMap((a) => [a.abduction, a.flexion, a.bend]),
  ...r.legs.flatMap((l) => [l.abduction, l.flexion, l.bend]),
  r.root.yaw, r.root.pitch, r.root.roll,
];

function smooth(rows: number[][], k: number): number[][] {
  return rows.map((_, i) => {
    const lo = Math.max(0, i - k), hi = Math.min(rows.length - 1, i + k);
    const acc = rows[i]!.map(() => 0);
    for (let j = lo; j <= hi; j++) rows[j]!.forEach((v, c) => (acc[c]! += v));
    return acc.map((v) => v / (hi - lo + 1));
  });
}

// ---------------------------------------------------------------------------

const dir = process.argv[2];
if (!dir) {
  console.error("uso: node cmu-convert.mts <pasta com .asf/.amc> [--inspect <trial>]");
  process.exit(1);
}
const load = (trial: string, skeleton: string) => {
  const skel = readAsf(readFileSync(join(dir, `${skeleton}.asf`), "utf8"));
  return convert(skel, readAmc(readFileSync(join(dir, `${trial}.amc`), "utf8")));
};

const inspect = process.argv.indexOf("--inspect");
if (inspect > 0) {
  const trial = process.argv[inspect + 1]!;
  const rows = load(trial, trial.split("_")[0]!);
  const f1 = (n: number) => n.toFixed(0).padStart(5);
  console.log(`${trial}: ${rows.length} quadros (${(rows.length / FPS).toFixed(1)} s)`);
  console.log("    t   alt |  yaw pitch roll | bE abd  flx cot | bD abd  flx cot | pE abd  flx jlh | pD abd  flx jlh");
  const every = Number(process.argv[inspect + 2] ?? FPS / 4);
  for (let i = 0; i < rows.length; i += every) {
    const r = rows[i]!;
    const l = (a: LimbAngles) => `${f1(a.abduction)}${f1(a.flexion)}${f1(a.bend)}`;
    console.log(`${(i / FPS).toFixed(2).padStart(5)} ${f1(r.height)} |${f1(r.root.yaw)}${f1(r.root.pitch)}${f1(r.root.roll)} |${l(r.arms[0])} |${l(r.arms[1])} |${l(r.legs[0])} |${l(r.legs[1])}`);
  }
  process.exit(0);
}

const here = dirname(fileURLToPath(import.meta.url));
const r1 = (n: number) => Math.round(n * 10) / 10;
const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));
const dist = (p: number[], q: number[]) => p.slice(0, 13).reduce((acc, v, i) => acc + (v - q[i]!) ** 2, 0);
const body: string[] = [];
const at = process.argv.indexOf("--only");
const only = at > 0 ? process.argv[at + 1] : null;
if (only !== null && !CLIPS.some((c) => c.id === only)) throw new Error(`clipe desconhecido: ${only}`);
for (const c of CLIPS) {
  if (only !== null && c.id !== only) continue;
  const hz = c.hz ?? FPS;
  const skeleton = c.trial.split("_")[0]!;
  const rows = smooth(load(c.trial, skeleton).map(flat), c.smooth ?? SMOOTH);
  if (c.inPlace) {
    // Tira o rumo lento (a média em volta), fica o balanço do corpo.
    const w = HEADING_WINDOW;
    const yaw = rows.map((r) => r[12]!);
    rows.forEach((r, i) => {
      const lo = Math.max(0, i - w), hi = Math.min(yaw.length - 1, i + w);
      let sum = 0;
      for (let j = lo; j <= hi; j++) sum += yaw[j]!;
      r[12] = yaw[i]! - sum / (hi - lo + 1);
    });
  }
  const a = Math.round(c.from * hz);
  let frames: number[][];
  let span: string;
  if (c.loop) {
    let b = a + Math.round(c.loop.min * hz);
    for (let i = b; i <= Math.min(rows.length - 1, a + Math.round(c.loop.max * hz)); i++) if (dist(rows[i]!, rows[a]!) < dist(rows[b]!, rows[a]!)) b = i;
    const cycle = rows.slice(a, b).map((r) => r.slice());
    // Emenda: o fim do ciclo vai chegando à pose do começo (o que sobra da diferença some até a última pose).
    const n = LOOP_BLEND;
    const gap = rows[b]!.map((v, k) => v - cycle[0]![k]!);
    for (let i = 0; i < n; i++) {
      const w = (i + 1) / (n + 1);
      cycle[cycle.length - n + i]!.forEach((_, k, row) => (row[k] = row[k]! - gap[k]! * w));
    }
    // Começa no quadro do ciclo mais perto da pose em pé (flexão e dobradiças): a entrada a partir dela fica suave.
    const fromRest = (r: number[]) => [1, 2, 4, 5, 7, 8, 10, 11].reduce((acc, k) => acc + (r[k]! - (k === 2 || k === 5 ? 8 : 0)) ** 2, 0);
    let start = 0;
    cycle.forEach((r, i) => { if (fromRest(r) < fromRest(cycle[start]!)) start = i; });
    const turned = [...cycle.slice(start), ...cycle.slice(0, start)];
    frames = Array.from({ length: c.loop.times }, () => turned).flat();
    span = `ciclo de ${c.from} a ${(b / hz).toFixed(2)} s, começando em ${((a + start) / hz).toFixed(2)} s, ${c.loop.times} vezes`;
  } else {
    frames = rows.slice(a, Math.min(rows.length, Math.round(c.to! * hz) + 1));
    span = `${c.from} a ${c.to} s`;
  }
  const yaw0 = frames[0]![12]!;
  const legNeutral = c.legNeutral === "mean" ? frames.reduce((acc, r) => acc + r[6]! + r[9]!, 0) / (2 * frames.length) : LEG_NEUTRAL[skeleton]!;
  const keys: number[][] = [];
  for (let i = 0; i < frames.length; i += hz / KEY_HZ) {
    const v = frames[i]!.slice();
    for (const k of [0, 3]) {
      v[k] = clamp(v[k]!, LIMITS.armAbduction);
      v[k + 2] = clamp(v[k + 2]!, LIMITS.elbow);
    }
    for (const k of [6, 9]) {
      v[k] = clamp(v[k]! - legNeutral + REST_LEG_ABDUCTION, LIMITS.legAbduction);
      v[k + 1] = clamp(v[k + 1]!, LIMITS.legFlexion);
      v[k + 2] = clamp(v[k + 2]!, LIMITS.knee);
    }
    v[12] = v[12]! - yaw0; // o clipe começa de frente
    v[13] = 0; // sem inclinação nem balanço da bacia (ver `upright`)
    v[14] = 0;
    keys.push(v.map(r1));
  }
  body.push(`  // ${c.trial} (${c.note}): ${span}; neutro das pernas ${legNeutral.toFixed(1)}°.\n  ${c.id}: ${JSON.stringify(keys)},`);
}
const file = `// GERADO por scripts/cmu-convert.mts: não edite.
// Movimentos capturados da CMU Graphics Lab Motion Capture Database (http://mocap.cs.cmu.edu):
// "You may include this data in commercially-sold products, but you may not resell this data
// directly, even in converted form." Dentro do app, nunca como arquivo para baixar (docs/06).
// Origem (sujeito_trial) e trecho de cada clipe abaixo. Cada quadro (a ${KEY_HZ} por segundo):
// braço esquerdo e direito (abertura, flexão, cotovelo), perna esquerda e direita
// (abertura, flexão, joelho) e o giro do corpo (yaw, pitch, roll), em graus.

export const CAPTURE_HZ = ${KEY_HZ};

export const CAPTURED: Readonly<Record<string, readonly (readonly number[])[]>> = {
${body.join("\n")}
};
`;
const target = join(here, "../src/body/motion-data.ts");
if (only !== null) {
  // Só as duas linhas do clipe (a origem e os quadros).
  const before = readFileSync(target, "utf8");
  const lines = new RegExp(`  // [^\\n]*\\n  ${only}: [^\\n]*`);
  if (!lines.test(before)) throw new Error(`${only} não está em motion-data.ts`);
  writeFileSync(target, before.replace(lines, () => body[0]!));
  console.log(`gravado ${only} em src/body/motion-data.ts`);
  process.exit(0);
}
writeFileSync(target, file);
console.log("gravado src/body/motion-data.ts");

// ---------------------------------------------------------------------------
// Andar: uma passada periódica (looping sem emenda)
// ---------------------------------------------------------------------------

/**
 * Trecho reto e regular da 141_19, em quadros da captura. Ela é a 60 Hz, não a
 * 120: a passada tem 82 a 84 quadros, que a 120 dariam 0,7 s (quase o dobro do
 * ritmo de quem anda; o banco do KIT, que espelha a CMU, lista registros do 141 a 60 Hz).
 */
const WALK = { trial: "141_19", from: 540, to: 712, hz: 60, minPeriod: 78, maxPeriod: 88, harmonics: 5 };

/** Mínimos quadrados: média, cosseno e seno por harmônico, com a deriva lenta (reta) à parte. */
function fitSeries(values: number[], period: number, harmonics: number, shift: number): { series: number[]; error: number } {
  const mid = (values.length - 1) / 2;
  const row = (i: number) => {
    const out = [1];
    for (let h = 1; h <= harmonics; h++) { const w = 2 * Math.PI * h * (i / period + shift); out.push(Math.cos(w), Math.sin(w)); }
    out.push((i - mid) / values.length);
    return out;
  };
  const n = 2 * harmonics + 2;
  const m = Array.from({ length: n }, () => new Array<number>(n + 1).fill(0));
  values.forEach((v, i) => { const r = row(i); for (let a = 0; a < n; a++) { for (let b = 0; b < n; b++) m[a]![b]! += r[a]! * r[b]!; m[a]![n]! += r[a]! * v; } });
  for (let a = 0; a < n; a++) {
    let best = a;
    for (let b = a + 1; b < n; b++) if (Math.abs(m[b]![a]!) > Math.abs(m[best]![a]!)) best = b;
    [m[a], m[best]] = [m[best]!, m[a]!];
    for (let b = 0; b < n; b++) if (b !== a) { const f = m[b]![a]! / m[a]![a]!; for (let c = a; c <= n; c++) m[b]![c]! -= f * m[a]![c]!; }
  }
  const x = m.map((r, a) => r[n]! / r[a]!);
  const error = values.reduce((acc, v, i) => acc + (row(i).reduce((s, q, k) => s + q * x[k]!, 0) - v) ** 2, 0);
  return { series: x.slice(0, n - 1), error };
}

const walkRows = load(WALK.trial, WALK.trial.split("_")[0]!).map(flat).slice(WALK.from, WALK.to);
const column = (k: number) => walkRows.map((r) => r[k]!);
let period = WALK.minPeriod;
let least = Infinity;
for (let p = WALK.minPeriod; p <= WALK.maxPeriod; p += 0.25) {
  const error = [7, 8, 10, 11, 1, 4].reduce((acc, k) => acc + fitSeries(column(k), p, WALK.harmonics, 0).error, 0);
  if (error < least) { least = error; period = p; }
}
// Fase 0 = a coxa direita mais à frente (o calcanhar vai tocar o chão).
const evaluate = (q: number[], phase: number) => q.reduce((acc, v, k) => (k === 0 ? v : acc + v * (k % 2 ? Math.cos : Math.sin)(2 * Math.PI * Math.ceil(k / 2) * phase)), 0);
const thigh = fitSeries(column(10), period, WALK.harmonics, 0).series;
let front = 0;
for (let i = 0; i < 1000; i++) if (evaluate(thigh, i / 1000) > evaluate(thigh, front)) front = i / 1000;
// O lado direito e o esquerdo meia passada depois, na média: os dois lados iguais.
const both = (right: number, left: number) => {
  const a = fitSeries(column(right), period, WALK.harmonics, -front).series;
  const b = fitSeries(column(left), period, WALK.harmonics, -front + 0.5).series;
  return a.map((v, k) => (v + b[k]!) / 2);
};
const legOpen = both(9, 6);
legOpen[0] = REST_LEG_ABDUCTION; // o neutro das pernas é o do nosso corpo em pé (ver LEG_NEUTRAL)
const PARTS: [string, number[]][] = [["armAbduction", both(3, 0)], ["shoulder", both(4, 1)], ["elbow", both(5, 2)], ["legAbduction", legOpen], ["thigh", both(10, 7)], ["knee", both(11, 8)]];
const seconds = period / WALK.hz;
writeFileSync(join(here, "../src/body/walk-data.ts"), `// GERADO por scripts/cmu-convert.mts: não edite.
// Andar: CMU Graphics Lab Motion Capture Database, ${WALK.trial} (Walk), quadros ${WALK.from} a ${WALK.to} a ${WALK.hz} Hz.
// Mesma regra de uso de motion-data.ts (docs/06): dentro do app, nunca como arquivo para baixar.
// Uma passada em série de Fourier: a média e, por harmônico, cosseno e seno (graus).
// Fase 0 = a coxa direita mais à frente; o lado esquerdo é o mesmo meia passada depois.

/** Duração da passada na captura, em s. */
export const WALK_SECONDS = ${seconds.toFixed(3)};

export const WALK_SERIES = {
${PARTS.map(([name, q]) => `  ${name}: [${q.map((v) => Math.round(v * 100) / 100).join(", ")}],`).join("\n")}
} as const;
`);
console.log(`gravado src/body/walk-data.ts (passada de ${seconds.toFixed(2)} s)`);
