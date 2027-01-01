#!/usr/bin/env node
/**
 * A coluna do "andar" e do "correr" (`src/body/trunk-data.ts`) e a de dançar,
 * acenar e agachar, com os pés (`src/body/moves-data.ts`): giro da bacia,
 * da cintura, do peito, do pescoço e da cabeça, e quanto a bacia sai do lugar.
 * Roda fora do app, uma vez. As pernas e os braços continuam os de
 * `cmu-convert.mts`; aqui vem o tronco **das mesmas capturas**, na mesma fase:
 * a abertura das pernas foi medida com o balanço desta pessoa, e trocar um sem
 * o outro faz o pé deslizar.
 *
 * Origem: CMU Graphics Lab Motion Capture Database, http://mocap.cs.cmu.edu
 * ("You may include this data in commercially-sold products, but you may not
 * resell this data directly, even in converted form"; docs/06). O 141_03 e o
 * 141_16 vêm dos arquivos originais (ASF e AMC). O 141_19 vem de uma cópia em
 * BVH convertida por terceiros, conferida contra `walk-data.ts` (que saiu do
 * original): as seis séries dos membros batem em 0,02°.
 *
 * Uso (na raiz do monorepo):
 *   node packages/cloth/scripts/trunk-convert.mts <pasta com 141.asf, 141_03.amc, 141_16.amc, 13.asf, 13_29.amc,
 *   bvh/una-dinosauria_141_19.bvh e bvh/una-dinosauria_141_12.bvh>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { rootAngles } from "../src/body/limb-fit.ts";
import { CAPTURED } from "../src/body/motion-data.ts";

type Vec3 = { x: number; y: number; z: number };
type M3 = number[]; // 3×3 por linhas
type Turn = { yaw: number; pitch: number; roll: number };
/** Um quadro: o giro de cada parte no mundo da captura, o meio dos quadris e as duas pontas de cada coxa. */
type Frame = {
  /** Tornozelo e base dos dedos. */
  feet: { right: Vec3[]; left: Vec3[] };
  parts: Turn[]; root: Vec3; thighs: { right: [Vec3, Vec3]; left: [Vec3, Vec3] } };

const PARTS = ["pelvis", "waist", "chest", "neck", "head"] as const;
const R = Math.PI / 180;
const spin: Record<string, (a: number) => M3> = {
  x: (a) => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)],
  y: (a) => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)],
  z: (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1],
};
const mul = (a: M3, b: M3): M3 => [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => a[i * 3]! * b[j]! + a[i * 3 + 1]! * b[3 + j]! + a[i * 3 + 2]! * b[6 + j]!));
const flip = (m: M3): M3 => [m[0]!, m[3]!, m[6]!, m[1]!, m[4]!, m[7]!, m[2]!, m[5]!, m[8]!];
const apply = (m: M3, v: Vec3): Vec3 => ({ x: m[0]! * v.x + m[1]! * v.y + m[2]! * v.z, y: m[3]! * v.x + m[4]! * v.y + m[5]! * v.z, z: m[6]! * v.x + m[7]! * v.y + m[8]! * v.z });
/** Euler da Acclaim (graus, x, y, z): Rz · Ry · Rx. */
const euler = (x: number, y: number, z: number) => mul(spin.z!(z * R), mul(spin.y!(y * R), spin.x!(x * R)));

// --- Leitura ------------------------------------------------------------------

/** ASF e AMC (os arquivos originais): os ossos do tronco e as coxas, por cinemática direta. */
function acclaim(asf: string, amc: string): Frame[] {
  type Bone = { dir: Vec3; length: number; C: M3; dof: string[]; children: string[] };
  const bones = new Map<string, Bone>([["root", { dir: { x: 0, y: 0, z: 0 }, length: 0, C: euler(0, 0, 0), dof: [], children: [] }]]);
  let section = "";
  let cur: Record<string, string[]> = {};
  for (const raw of asf.split(/\r?\n/)) {
    const w = raw.trim().split(/\s+/);
    if (!w[0] || w[0].startsWith("#")) continue;
    if (w[0].startsWith(":")) section = w[0];
    else if (section === ":bonedata") {
      if (w[0] === "begin") cur = {};
      else if (w[0] === "end") {
        const [x, y, z] = cur.direction!.map(Number) as [number, number, number];
        const [ax, ay, az] = cur.axis!.map(Number) as [number, number, number];
        bones.set(cur.name![0]!, { dir: { x, y, z }, length: Number(cur.length![0]), C: euler(ax, ay, az), dof: cur.dof ?? [], children: [] });
      } else cur[w[0]] = w.slice(1);
    } else if (section === ":hierarchy" && w[0] !== "begin" && w[0] !== "end") bones.get(w[0])!.children.push(...w.slice(1));
  }
  const frames: Map<string, number[]>[] = [];
  for (const raw of amc.split(/\r?\n/)) {
    const w = raw.trim().split(/\s+/);
    if (!w[0] || /^[#:]/.test(w[0])) continue;
    if (/^\d+$/.test(w[0]) && w.length === 1) frames.push(new Map());
    else frames.at(-1)!.set(w[0], w.slice(1).map(Number));
  }
  return frames.map((frame) => {
    const end = new Map<string, Vec3>();
    const rot = new Map<string, M3>();
    const [x, y, z, rx, ry, rz] = frame.get("root") as [number, number, number, number, number, number];
    const visit = (name: string, parent: M3, start: Vec3) => {
      const b = bones.get(name)!;
      const v = frame.get(name) ?? [];
      const turn = (d: string) => (b.dof.includes(d) ? (v[b.dof.indexOf(d)] ?? 0) : 0);
      const M = mul(parent, mul(b.C, mul(euler(turn("rx"), turn("ry"), turn("rz")), flip(b.C))));
      const d = apply(M, b.dir);
      const at = { x: start.x + d.x * b.length, y: start.y + d.y * b.length, z: start.z + d.z * b.length };
      end.set(name, at);
      rot.set(name, M);
      for (const c of b.children) visit(c, M, at);
    };
    const M = euler(rx, ry, rz);
    rot.set("root", M);
    for (const c of bones.get("root")!.children) visit(c, M, { x, y, z });
    const at = (n: string) => end.get(n)!;
    return {
      parts: ["root", "lowerback", "thorax", "upperneck", "head"].map((n) => rootAngles(rot.get(n)!, 0)),
      root: { x, y, z },
      feet: { right: [at("rtibia"), at("rfoot")], left: [at("ltibia"), at("lfoot")] },
      thighs: { right: [at("rhipjoint"), at("rfemur")], left: [at("lhipjoint"), at("lfemur")] },
    };
  });
}

/** BVH da mesma captura (os nomes das articulações são os da conversão). O primeiro quadro é a pose em T, que o AMC não tem. */
function bvh(text: string): Frame[] {
  type Joint = { name: string; parent: number; off: Vec3; channels: string[] };
  const joints: Joint[] = [];
  const open: number[] = [];
  const lines = text.split(/\r?\n/);
  let i = 0;
  for (; !lines[i]!.startsWith("MOTION"); i++) {
    const w = lines[i]!.trim().split(/\s+/);
    if (w[0] === "ROOT" || w[0] === "JOINT") {
      joints.push({ name: w[1]!, parent: open.at(-1) ?? -1, off: { x: 0, y: 0, z: 0 }, channels: [] });
      open.push(joints.length - 1);
    } else if (w[0] === "End") open.push(-1);
    else if (w[0] === "OFFSET" && open.at(-1) !== -1) joints.at(-1)!.off = { x: Number(w[1]), y: Number(w[2]), z: Number(w[3]) };
    else if (w[0] === "CHANNELS") joints.at(-1)!.channels = w.slice(2);
    else if (w[0] === "}") open.pop();
  }
  return lines.slice(i + 3).filter((l) => l.trim()).slice(1).map((l) => {
    const v = l.trim().split(/\s+/).map(Number);
    const P = new Map<string, Vec3>();
    const M = new Map<string, M3>();
    let k = 0;
    for (const j of joints) {
      let m: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
      const at = { ...j.off };
      for (const c of j.channels) {
        const x = v[k++]!;
        if (c.endsWith("position")) {
          if (j.parent < 0) at[c[0]!.toLowerCase() as "x" | "y" | "z"] = x;
        } else m = mul(m, spin[c[0]!.toLowerCase()]!(x * R));
      }
      const up = joints[j.parent]?.name;
      const base = up === undefined ? null : { m: M.get(up)!, p: P.get(up)! };
      const o = base ? apply(base.m, j.off) : at;
      P.set(j.name, base ? { x: base.p.x + o.x, y: base.p.y + o.y, z: base.p.z + o.z } : at);
      M.set(j.name, base ? mul(base.m, m) : m);
    }
    return {
      parts: ["Hips", "LowerBack", "Spine1", "Neck1", "Head"].map((n) => rootAngles(M.get(n)!, 0)),
      root: P.get("Hips")!,
      feet: { right: [P.get("RightFoot")!, P.get("RightToeBase")!], left: [P.get("LeftFoot")!, P.get("LeftToeBase")!] },
      thighs: { right: [P.get("RightUpLeg")!, P.get("RightLeg")!], left: [P.get("LeftUpLeg")!, P.get("LeftLeg")!] },
    };
  });
}

// --- Séries --------------------------------------------------------------------

/** Mínimos quadrados: média, cosseno e seno por harmônico, com a deriva lenta (reta) à parte (como em cmu-convert). */
function fitSeries(values: number[], period: number, harmonics: number, shift: number): number[] {
  const mid = (values.length - 1) / 2;
  const row = (i: number) => {
    const out = [1];
    for (let h = 1; h <= harmonics; h++) {
      const w = 2 * Math.PI * h * (i / period + shift);
      out.push(Math.cos(w), Math.sin(w));
    }
    out.push((i - mid) / values.length);
    return out;
  };
  const n = 2 * harmonics + 2;
  const m = Array.from({ length: n }, () => new Array<number>(n + 1).fill(0));
  values.forEach((v, i) => {
    const r = row(i);
    for (let a = 0; a < n; a++) {
      for (let b = 0; b < n; b++) m[a]![b]! += r[a]! * r[b]!;
      m[a]![n]! += r[a]! * v;
    }
  });
  for (let a = 0; a < n; a++) {
    let best = a;
    for (let b = a + 1; b < n; b++) if (Math.abs(m[b]![a]!) > Math.abs(m[best]![a]!)) best = b;
    [m[a], m[best]] = [m[best]!, m[a]!];
    for (let b = 0; b < n; b++) {
      if (b === a) continue;
      const f = m[b]![a]! / m[a]![a]!;
      for (let c = a; c <= n; c++) m[b]![c]! -= f * m[a]![c]!;
    }
  }
  return m.map((r, a) => r[n]! / r[a]!).slice(0, n - 1);
}

/** Só os harmônicos ímpares (o que troca de lado a cada passo) ou só os pares (o que se repete a cada passo). */
const keep = (series: number[], odd: boolean) => series.map((v, k) => (k === 0 ? 0 : (Math.ceil(k / 2) % 2 === 1) === odd ? v : 0));
const near = (angles: number[]) => angles.map(((prev) => (v: number) => (prev = v + 360 * Math.round((prev - v) / 360)))(angles[0]!));

/** Comprimento da perna no esqueleto 141 (fêmur e tíbia), nas unidades dele. */
const LEG = 6.168 + 7.071;
/** Quanto de cada giro fica. Quem anda segura a cabeça parada, e esta pessoa olha para os lados: pescoço pela metade, cabeça a um quarto. */
const SHARE: Record<(typeof PARTS)[number], number> = { pelvis: 1, waist: 1, chest: 1, neck: 0.5, head: 0.25 };

/**
 * As séries do tronco num trecho. `standing`: a inclinação de cada parte com a
 * pessoa em pé, descontada (o nosso corpo em pé é o zero). `relative`: os giros
 * contra o rumo da bacia, quando o clipe já vira o corpo inteiro. `height`: a
 * altura média da bacia contra a de em pé (% da perna), para o pé de apoio do
 * nosso corpo encostar no chão sem entrar nele (medido nos corpos P a plus).
 * `swing`: quanto do vaivém fica (a inclinação média fica inteira);
 * `bounce`: se a bacia sobe e desce a cada passo.
 */
function trunkSeries(frames: Frame[], period: number, front: number, standing: number[], options: { harmonics: number; relative: boolean; height: number; swing: number; bounce: boolean }) {
  const { harmonics, relative, height, swing, bounce } = options;
  const fit = (v: number[]) => fitSeries(v, period, harmonics, -front);
  const side = (q: number[]) => keep(q, true).map((v) => v * swing);
  const both = (q: number[]) => keep(q, false).map((v) => v * swing);
  const heading = near(frames.map((f) => f.parts[0]!.yaw));
  const out: Record<string, number[]> = {};
  PARTS.forEach((name, k) => {
    const share = SHARE[name];
    const yaw = near(frames.map((f) => f.parts[k]!.yaw)).map((v, i) => (relative ? v - heading[i]! : v));
    const pitch = fit(frames.map((f) => f.parts[k]!.pitch));
    const scaled = (q: number[]) => q.map((v) => v * share);
    out[`${name}Yaw`] = relative && k === 0 ? both(fit(yaw)).map(() => 0) : scaled(side(fit(yaw)));
    out[`${name}Pitch`] = scaled([pitch[0]! - standing[k]!, ...both(pitch).slice(1)]);
    out[`${name}Roll`] = scaled(side(fit(frames.map((f) => f.parts[k]!.roll))));
  });
  // Rumo da caminhada: o caminho andado no trecho. À esquerda dele, para cima e para a frente, em % da perna.
  const a = frames[0]!.root;
  const b = frames.at(-1)!.root;
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const [fx, fz] = [(b.x - a.x) / len, (b.z - a.z) / len];
  const pct = (f: (p: Vec3) => number) => frames.map(({ root }) => (f(root) / LEG) * 100);
  out.swayX = side(fit(pct((p) => p.x * fz - p.z * fx)));
  out.swayY = [height, ...both(fit(pct((p) => p.y))).slice(1).map((v) => (bounce ? v : 0))];
  out.swayZ = both(fit(pct((p) => p.x * fx + p.z * fz)));
  return out;
}

// --- Execução --------------------------------------------------------------------

const here = dirname(fileURLToPath(import.meta.url));
const dir = process.argv[2];
if (!dir) throw new Error("uso: trunk-convert.mts <pasta da CMU>");
const read = (f: string) => readFileSync(join(dir, f), "utf8");

// O 141 em pé, parado (acenando), antes de levantar o braço todo.
const still = acclaim(read("141.asf"), read("141_16.amc")).slice(24, 264);
const standing = PARTS.map((_, k) => still.reduce((acc, f) => acc + f.parts[k]!.pitch, 0) / still.length);

/** Flexão da coxa no rumo da bacia, para achar a fase 0 (a coxa direita mais à frente), como em cmu-convert. */
const flexion = (f: Frame) => {
  const [hip, knee] = f.thighs.right;
  const h = f.parts[0]!.yaw * R;
  return Math.atan2((knee.x - hip.x) * Math.sin(h) + (knee.z - hip.z) * Math.cos(h), hip.y - knee.y) / R;
};

/**
 * O andar: a média das passadas retas do trial inteiro. As pernas saem dos
 * quadros 540 a 712, mas ali a pessoa ainda vem de uma curva (o rumo vira 20°
 * nos primeiros 30 quadros), e o giro da bacia, de poucos graus, saía ao
 * contrário. Passada de `min` a `max` quadros, com o corpo virando até `turn`°.
 */
const WALK = { min: 70, max: 95, turn: 25, harmonics: 4 };
const walkFrames = bvh(read("bvh/una-dinosauria_141_19.bvh"));
/** Abertura da tesoura (coxa direita menos esquerda), suavizada: o pico marca a passada. */
const scissors = walkFrames.map((_, i) => {
  const near5 = walkFrames.slice(Math.max(0, i - 3), i + 4);
  return near5.reduce((acc, f) => acc + flexion(f) - flexion({ ...f, thighs: { ...f.thighs, right: f.thighs.left } }), 0) / near5.length;
});
const peaks = scissors.flatMap((v, i) => (v > 15 && i > 0 && i < scissors.length - 1 && scissors.slice(Math.max(0, i - 28), i + 29).every((x) => x <= v) ? [i] : []));
const evaluate = (q: number[], phase: number) => q.reduce((acc, v, k) => (k === 0 ? v : acc + v * (k % 2 ? Math.cos : Math.sin)(2 * Math.PI * Math.ceil(k / 2) * phase)), 0);
const mean = (list: number[][]) => list[0]!.map((_, k) => list.reduce((acc, q) => acc + q[k]!, 0) / list.length);
const strides = peaks.slice(1).flatMap((to, i) => {
  const from = peaks[i]!;
  const yaw = near(walkFrames.slice(from, to + 1).map((f) => f.parts[0]!.yaw));
  return to - from >= WALK.min && to - from <= WALK.max && Math.abs(yaw.at(-1)! - yaw[0]!) < WALK.turn ? [walkFrames.slice(from, to)] : [];
});
// Fase 0 = a coxa direita mais à frente (o calcanhar vai tocar o chão), como WALK_SERIES.
const thigh = mean(strides.map((f) => fitSeries(f.map(flexion), f.length, 5, 0)));
let front = 0;
for (let i = 0; i < 1000; i++) if (evaluate(thigh, i / 1000) > evaluate(thigh, front)) front = i / 1000;
const each = strides.map((f) => trunkSeries(f, f.length, front, standing, { harmonics: WALK.harmonics, relative: false, height: -0.5, swing: 1, bounce: true }));
const walk = Object.fromEntries(Object.keys(each[0]!).map((k) => [k, mean(each.map((s) => s[k]!))]));

// O ciclo de cmu-convert: de 1,05 a 1,75 s, começando no quadro 208 (1,73 s), com duas passadas dentro (42 quadros
// cada). A fase 0 é esse quadro, o primeiro da captura no clipe. O clipe toca a captura de 60 Hz como se fosse de
// 120, no dobro da velocidade: com o vaivém inteiro o tronco tremia, e o sobe e desce sacudia a calça para baixo (60 mm no corpo plus, contra 40
// sem coluna). Corrigido o ritmo, `swing` volta a 1 e `bounce`, a true.
const RUN = { from: 126, to: 210, start: 208, period: 42 };
const runFrames = acclaim(read("141.asf"), read("141_03.amc")).slice(RUN.from, RUN.to);
const run = trunkSeries(runFrames, RUN.period, (RUN.start - RUN.from) / RUN.period, standing, { harmonics: 3, relative: true, height: 0.6, swing: 0.35, bounce: false });

const block = (series: Record<string, number[]>) => Object.entries(series).map(([k, q]) => `  ${k}: [${q.map((v) => Math.round(v * 100) / 100 + 0).join(", ")}],`).join("\n");
writeFileSync(join(here, "../src/body/trunk-data.ts"), `// GERADO por scripts/trunk-convert.mts: não edite.
// A coluna no andar (141_19, média de ${strides.length} passadas retas) e no correr (141_03, 1,05 a 1,75 s) da CMU Graphics
// Lab Motion Capture Database (http://mocap.cs.cmu.edu), na mesma fase das pernas.
// Mesma regra de uso de motion-data.ts (docs/06): dentro do app, nunca como arquivo para baixar.
// Séries de Fourier: a média e, por harmônico, cosseno e seno. Giros em graus contra o corpo em pé;
// \`sway\` em % do comprimento da perna (x para a esquerda, y para cima, z para a frente).

/** Fase 0 = a coxa direita mais à frente, como WALK_SERIES. */
export const WALK_TRUNK = {
${block(walk)}
} as const;

/** Duração da passada do correr no clipe, em s. */
export const RUN_SECONDS = ${RUN.period / 120};

/** Fase 0 = o primeiro quadro capturado do clipe. O rumo da bacia fica no giro do corpo inteiro (\`root.yaw\`). */
export const RUN_TRUNK = {
${block(run)}
} as const;
`);
console.log(`gravado src/body/trunk-data.ts; ${strides.length} passadas; em pé (inclinação):`, standing.map((v) => v.toFixed(1)).join(" "));

// --- Dançar, acenar e agachar ------------------------------------------------------

/**
 * A coluna nos quadros-chave de `motion-data.ts` (os mesmos instantes, a 20 por segundo da captura lida a 120 Hz).
 * Os giros são contra o rumo da bacia, que fica no giro do corpo inteiro. `sway`: a bacia contra o meio dos pés, em %
 * da perna, no mesmo rumo. No aceno e no agachamento a pessoa não sai do lugar: os pés ficam onde estão em pé.
 * Na dança vai também o caminho de cada pé. Ela anda e vira devagar pela sala: isso sai (a média de ±0,75 s, a mesma do
 * rumo em `cmu-convert.mts`), e o que sobra é o chão do clipe.
 */
type Move = { id: string; frames: Frame[]; from: number; keys: number; smooth: number; leg: number; still: Frame[]; feet: boolean };
const squat = acclaim(read("13.asf"), read("13_29.amc"));
const dance = bvh(read("bvh/una-dinosauria_141_12.bvh"));
const wave = acclaim(read("141.asf"), read("141_16.amc"));
/** Fêmur e tíbia do sujeito 13. */
const LEG_13 = 7.61162 + 8.12393;
const DRIFT = 90;
const MOVES: Move[] = [
  { id: "dancar", frames: dance, from: 1, keys: 71, smooth: 12, leg: LEG, still, feet: true },
  { id: "acenar", frames: wave, from: 0.2, keys: 41, smooth: 6, leg: LEG, still, feet: false },
  { id: "agachar", frames: squat, from: 31.4, keys: 65, smooth: 6, leg: LEG_13, still: squat.slice(34.3 * 120, 34.7 * 120), feet: false },
];
const wrap180 = (v: number) => ((((v + 180) % 360) + 360) % 360) - 180;
const average = (rows: number[][]) => rows[0]!.map((_, k) => rows.reduce((acc, q) => acc + q[k]!, 0) / rows.length);
const SIDES = ["left", "right"] as const;
/** Vira (x, z) de `deg` graus para a direita: do mundo para o sistema que olha para esse rumo. */
const facing = (deg: number, x: number, z: number): [number, number] => {
  const [c, s] = [Math.cos(deg * R), Math.sin(deg * R)];
  return [x * c - z * s, x * s + z * c];
};
const middle = (f: Frame): [number, number] => [(f.feet.left[0]!.x + f.feet.right[0]!.x) / 2, (f.feet.left[0]!.z + f.feet.right[0]!.z) / 2];
/** O pé: inclinação (ponta para cima) e rumo, em graus. */
const footTurn = ([ankle, toe]: Vec3[]): [number, number] => {
  const d = { x: toe!.x - ankle!.x, y: toe!.y - ankle!.y, z: toe!.z - ankle!.z };
  return [Math.atan2(d.y, Math.hypot(d.x, d.z)) / R, Math.atan2(d.x, d.z) / R];
};
const moves = MOVES.map((m) => {
  const captured = CAPTURED[m.id]!;
  if (captured.length !== m.keys) throw new Error(`${m.id}: ${captured.length} quadros em motion-data.ts, ${m.keys} aqui`);
  const turns = (f: Frame) => f.parts.flatMap((p) => [wrap180(p.yaw - f.parts[0]!.yaw), p.pitch, p.roll]);
  const root = (f: Frame, origin: [number, number]) => {
    const [x, z] = facing(f.parts[0]!.yaw, f.root.x - origin[0], f.root.z - origin[1]);
    return [(x / m.leg) * 100, (f.root.y / m.leg) * 100, (z / m.leg) * 100];
  };
  const standingPose = average(m.still.map((f) => [...turns(f), ...root(f, middle(f))]));
  // O pé plano desta captura: a inclinação e a altura do meio do clipe, em que ele quase sempre está no chão (na cópia em
  // BVH o osso do pé não é o do esqueleto original, então o pé em pé da 141_16 não serve).
  const used = m.frames.slice(m.from * 120, m.from * 120 + m.keys * 6);
  const share = (v: number[], at: number) => v.sort((a, b) => a - b)[Math.floor(at * (v.length - 1))]!;
  const flatTip = SIDES.map((k) => share(used.map((f) => footTurn(f.feet[k])[0]), 0.5));
  const lowest = SIDES.map((k) => share(used.map((f) => f.feet[k][1]!.y), 0.15));
  const mids = m.frames.map(middle);
  const origins = mids.map((mid, i) => (m.feet ? (average(mids.slice(Math.max(0, i - DRIFT), i + DRIFT + 1)) as [number, number]) : mid));
  const headings = m.frames.map((f) => f.parts[0]!.yaw);
  const out = captured.map((key, n) => {
    const i = Math.round(m.from * 120) + n * 6;
    const range = Array.from({ length: 2 * m.smooth + 1 }, (_, k) => i - m.smooth + k).filter((k) => k >= 0 && k < m.frames.length);
    const q = average(range.map((k) => [...turns(m.frames[k]!), ...root(m.frames[k]!, origins[k]!)]));
    const spine = PARTS.flatMap((name, k) => [k === 0 ? 0 : q[k * 3]! * SHARE[name], (q[k * 3 + 1]! - standingPose[k * 3 + 1]!) * SHARE[name], q[k * 3 + 2]! * SHARE[name]]);
    // Em pé a bacia desta pessoa não fica em cima dos tornozelos; o nosso corpo em pé é o zero.
    const sway = [q[15]!, q[16]! - standingPose[16]!, q[17]! - standingPose[17]!];
    // O rumo do chão do clipe: o da bacia menos o giro que `motion-data.ts` dá ao corpo inteiro. Suave, para o pé parado não girar.
    const floor = average(range.map((k) => [headings[k]!]))[0]! - key[12]!;
    const feet = m.feet
      ? SIDES.flatMap((k, side) => {
          const f = m.frames[i]!.feet[k];
          const [x, z] = facing(floor, f[0]!.x - origins[i]![0], f[0]!.z - origins[i]![1]);
          const [tip, yaw] = footTurn(f);
          return [(x / m.leg) * 100, (z / m.leg) * 100, ((f[1]!.y - lowest[side]!) / m.leg) * 100, tip - flatTip[side]!, wrap180(yaw - floor)];
        })
      : [];
    return [...spine, ...sway, ...feet];
  });
  return `  ${m.id}: [${out.map((q) => `[${q.map((v) => Math.round(v * 10) / 10 + 0).join(",")}]`).join(",")}],`;
});
writeFileSync(join(here, "../src/body/moves-data.ts"), `// GERADO por scripts/trunk-convert.mts: não edite.
// A coluna do dançar (141_12), do acenar (141_16) e do agachar (13_29) da CMU Graphics Lab Motion Capture Database
// (http://mocap.cs.cmu.edu), nos mesmos quadros de motion-data.ts e com a mesma regra de uso (docs/06).
// Cada quadro: bacia, cintura, peito, pescoço e cabeça (yaw, pitch, roll contra o rumo da bacia, graus), a bacia contra
// o meio dos pés (x, y, z, % da perna) e, na dança, o pé esquerdo e o direito no chão do clipe: x, z e altura da base dos
// dedos (% da perna), inclinação contra o pé plano e rumo (graus).

export const MOVES: Readonly<Record<string, readonly (readonly number[])[]>> = {
${moves.join("\n")}
};
`);
