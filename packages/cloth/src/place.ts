import { PAIR_SUFFIX, pairSide, type BodyAnchor, type BodyArm, type BodyLeg, type BodySide, type Piece, type PiecePlacement } from "@alinhavo/geometry";
import type { BodyLandmarks, TorsoSection } from "./body/types";
import type { Collider } from "./collider";
import type { PieceMesh } from "./mesh";

/**
 * Posição inicial das partes em volta do corpo, antes de costurar. Cada
 * parte é "enrolada" numa elipse um pouco maior que o corpo na altura de
 * cada vértice: o centro da parte fica no lado escolhido, a borda de cima na
 * altura de referência, e o comprimento ao longo da elipse é o do molde
 * (a parte começa sem esticar na horizontal).
 *
 * Coordenadas do molde: u para a direita, v para baixo, como a parte é vista
 * pelo direito do tecido. No corpo: mm, Y para cima, frente em +Z, esquerda
 * do corpo em +X. A direita de quem olha a parte é sempre o ângulo
 * decrescente na elipse.
 */

/** Folga entre o corpo e a parte na posição inicial, em mm. */
export const PLACEMENT_CLEARANCE = 25;
/** Folga a mais por camada do look, em mm: a roupa de cima começa por fora da de baixo. */
export const LAYER_CLEARANCE = 25;
/**
 * Folga até o braço das mangas de um look em camadas (alguma roupa na camada > 0), em mm. A manga é uma parte só,
 * enrolada pelo lado de fora do braço com o comprimento do molde: com LAYER_CLEARANCE a mais, ela já não dava meia
 * volta no punho (19 cm de tecido), a costura juntava as bordas sem passar por trás do braço e a manga fechava ao
 * lado dele. Vale também para a manga da roupa de baixo: a que sai do punho leva a de cima junto. A roupa sozinha
 * continua com PLACEMENT_CLEARANCE.
 */
export const LAYER_ARM_CLEARANCE = 15;

/** Ângulo (na elipse, a partir de +X para +Z) do centro de cada lado do corpo. */
const SIDE_ANGLE: Record<BodySide, number> = {
  esquerda: 0,
  frente: Math.PI / 2,
  direita: Math.PI,
  costas: -Math.PI / 2,
};

/**
 * `half`: a metade do corpo que uma parte de cortar par veste (ver
 * `pieceHalf`); ela fica entre o centro do lado e a lateral daquela metade.
 * `layer`: a camada no look (0, padrão, é a de dentro); cada camada começa
 * LAYER_CLEARANCE mm mais longe do corpo, menos as mangas (LAYER_ARM_CLEARANCE no look inteiro).
 */
export type PlacedPiece = { mesh: PieceMesh; placement: PiecePlacement; half?: BodyLeg; layer?: number };

/**
 * A metade do corpo de uma parte de cortar par ou da cópia dela: a perna ou o
 * lado (esquerda, direita) da posição ou, sem eles, a parte desenhada à
 * esquerda e o par à direita.
 * Undefined para parte inteira (sem par).
 */
export function pieceHalf(piece: Piece): BodyLeg | undefined {
  if (piece.cutPair) return pairSide(piece) ?? "esquerda";
  if (piece.id.endsWith(PAIR_SUFFIX)) return pairSide(piece) ?? "direita";
  return undefined;
}

/** Ângulo do centro da parte: o do lado, ou o meio da metade (frente/costas de par). */
function centerAngle(side: BodySide, half: BodyLeg | undefined): number {
  const base = SIDE_ANGLE[side];
  if (!half || (side !== "frente" && side !== "costas")) return base;
  const lateral = half === "esquerda" ? 0 : side === "frente" ? Math.PI : -Math.PI;
  return (base + lateral) / 2;
}

/** Faixa acima do gancho em que a parte passa do quadril para a perna, em mm. */
export const LEG_BLEND = 80;

/** Centro e raio da perna na altura y (interpola o eixo; fora dele, a ponta mais perto). */
export function legAt(landmarks: BodyLandmarks, leg: BodyLeg, y: number): { x: number; z: number; r: number } {
  const s = landmarks.legs[leg === "esquerda" ? "left" : "right"];
  if (y >= s[0]!.y) return s[0]!;
  if (y <= s.at(-1)!.y) return s.at(-1)!;
  let i = 0;
  while (y < s[i + 1]!.y) i++;
  const a = s[i]!;
  const b = s[i + 1]!;
  const t = (a.y - y) / (a.y - b.y);
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, r: a.r + (b.r - a.r) * t };
}

type Vec3 = { x: number; y: number; z: number };
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};

/**
 * Ponto do eixo da perna a `s` mm da articulação do quadril, medidos ao longo
 * do eixo (quadril → joelho → tornozelo; antes do quadril e depois do
 * tornozelo continua reto), com a direção do eixo ali e o raio da perna.
 */
export function legAxisAt(landmarks: BodyLandmarks, leg: BodyLeg, s: number): { p: Vec3; dir: Vec3; r: number } {
  const pts = landmarks.legs[leg === "esquerda" ? "left" : "right"];
  let i = 0;
  let start = 0;
  while (i < pts.length - 2) {
    const len = Math.hypot(pts[i + 1]!.x - pts[i]!.x, pts[i + 1]!.y - pts[i]!.y, pts[i + 1]!.z - pts[i]!.z);
    if (s < start + len) break;
    start += len;
    i++;
  }
  const a = pts[i]!;
  const b = pts[i + 1]!;
  const d = sub(b, a);
  const len = Math.hypot(d.x, d.y, d.z) || 1;
  const t = (s - start) / len;
  const tc = Math.min(1, Math.max(0, t));
  return { p: { x: a.x + d.x * t, y: a.y + d.y * t, z: a.z + d.z * t }, dir: unit(d), r: a.r + (b.r - a.r) * tc };
}

/**
 * Ponto do eixo do braço a `s` mm do ombro, medidos ao longo do eixo
 * (ombro → cotovelo → punho; antes do ombro e depois do punho continua reto),
 * com a direção do eixo ali e o raio do braço.
 */
export function armAt(landmarks: BodyLandmarks, arm: BodyArm, s: number): { p: Vec3; dir: Vec3; r: number } {
  const pts = landmarks.arms[arm === "esquerda" ? "left" : "right"];
  let i = 0;
  let start = 0;
  while (i < pts.length - 2) {
    const len = Math.hypot(pts[i + 1]!.x - pts[i]!.x, pts[i + 1]!.y - pts[i]!.y, pts[i + 1]!.z - pts[i]!.z);
    if (s < start + len) break;
    start += len;
    i++;
  }
  const a = pts[i]!;
  const b = pts[i + 1]!;
  const d = sub(b, a);
  const len = Math.hypot(d.x, d.y, d.z) || 1;
  const t = (s - start) / len;
  const tc = Math.min(1, Math.max(0, t));
  return { p: { x: a.x + d.x * t, y: a.y + d.y * t, z: a.z + d.z * t }, dir: unit(d), r: a.r + (b.r - a.r) * tc };
}

/**
 * Manga: a parte se enrola no braço. O alto da parte (menor v) fica no
 * ombro e desce ao longo do eixo do braço (`offset` positivo sobe); o meio
 * da parte (u) fica do lado de fora do braço e as bordas vão para baixo dele,
 * onde se costuram. No braço esquerdo, quem olha a manga de fora vê a frente
 * do corpo à esquerda: u crescente anda para trás (no direito, para a frente),
 * e a cópia do cortar par (espelhada, no outro braço) fica com a frente no lugar.
 */
function placeOnArm(mesh: PieceMesh, placement: PiecePlacement, landmarks: BodyLandmarks, clearance: number): Float64Array {
  const arm = placement.arm!;
  const side = arm === "esquerda" ? 1 : -1;
  const count = mesh.positions.length / 2;
  let uMin = Infinity;
  let uMax = -Infinity;
  let vMin = Infinity;
  for (let i = 0; i < count; i++) {
    uMin = Math.min(uMin, mesh.positions[i * 2]!);
    uMax = Math.max(uMax, mesh.positions[i * 2]!);
    vMin = Math.min(vMin, mesh.positions[i * 2 + 1]!);
  }
  const uCenter = (uMin + uMax) / 2;
  const toBack = side === 1 ? -1 : 1;
  const out = new Float64Array(count * 3);
  for (let i = 0; i < count; i++) {
    const u = mesh.positions[i * 2]!;
    const v = mesh.positions[i * 2 + 1]!;
    const { p, dir, r } = armAt(landmarks, arm, v - vMin - placement.offset);
    const R = r + clearance;
    // Para fora (do lado do braço) e para a frente, os dois de través ao eixo.
    const o0 = { x: side, y: 0, z: 0 };
    const outward = unit(sub(o0, { x: dir.x * dot(o0, dir), y: dir.y * dot(o0, dir), z: dir.z * dot(o0, dir) }));
    const f0 = { x: 0, y: 0, z: 1 };
    const fa = dot(f0, dir);
    const fo = dot(f0, outward);
    const front = unit({ x: f0.x - dir.x * fa - outward.x * fo, y: f0.y - dir.y * fa - outward.y * fo, z: f0.z - dir.z * fa - outward.z * fo });
    const psi = Math.min(Math.PI, Math.max(-Math.PI, (u - uCenter) / R));
    const c = Math.cos(psi) * R;
    const w = Math.sin(psi) * R * toBack;
    out[i * 3] = p.x + outward.x * c + front.x * w;
    out[i * 3 + 1] = p.y + outward.y * c + front.y * w;
    out[i * 3 + 2] = p.z + outward.z * c + front.z * w;
  }
  return out;
}

/**
 * Altura de cada referência no corpo. "Ombro" é o alto da linha do ombro,
 * junto do pescoço (onde pousa a alça ou a costura do ombro), e não a ponta
 * do ombro: começando mais baixo, a costura fecharia dentro do tronco.
 */
export function anchorHeight(landmarks: BodyLandmarks, anchor: BodyAnchor): number {
  switch (anchor) {
    case "ombro":
      return landmarks.neck.y;
    case "busto":
      return landmarks.bust.y;
    case "cintura":
      return landmarks.waist.y;
    case "quadril":
      return landmarks.hip.y;
  }
}

/**
 * Elipse do corpo na altura y, já com a folga. Entre as referências,
 * interpola; abaixo do quadril usa o quadril (saia e calça caem soltas em
 * volta das pernas); acima do pescoço, o pescoço.
 *
 * Entre a ponta do ombro e o pescoço, a elipse afina como o corpo: a alça
 * (no "ombro", a altura do pescoço) começa junto do pescoço e perto da alça
 * do outro lado. Com a elipse larga do ombro até lá em cima, a frente e as
 * costas da alça começavam a uns 20 cm uma da outra; a costura esticava a alça
 * por cima do ombro, ela escorregava pela descida até o braço e o top
 * assentava torto (uma alça caída, a barra inclinada).
 */
export function bodyEllipse(landmarks: BodyLandmarks, y: number, clearance = PLACEMENT_CLEARANCE) {
  const sections: TorsoSection[] = [landmarks.hip, landmarks.waist, landmarks.bust, landmarks.shoulder, landmarks.neck].sort((a, b) => a.y - b.y);
  let s: { halfWidth: number; halfDepth: number; centerZ: number };
  if (y <= sections[0]!.y) s = sections[0]!;
  else if (y >= sections.at(-1)!.y) s = sections.at(-1)!;
  else {
    let i = 0;
    while (y > sections[i + 1]!.y) i++;
    const a = sections[i]!;
    const b = sections[i + 1]!;
    const t = (y - a.y) / (b.y - a.y);
    s = {
      halfWidth: a.halfWidth + (b.halfWidth - a.halfWidth) * t,
      halfDepth: a.halfDepth + (b.halfDepth - a.halfDepth) * t,
      centerZ: a.centerZ + (b.centerZ - a.centerZ) * t,
    };
  }
  return { a: s.halfWidth + clearance, b: s.halfDepth + clearance, centerZ: s.centerZ };
}

/**
 * Ângulo na elipse (a, b) a uma distância `arc` (mm, ao longo da curva) do
 * ângulo `start`; arc positivo anda no sentido decrescente do ângulo.
 */
export function angleAtArc(a: number, b: number, start: number, arc: number): number {
  const dir = arc >= 0 ? -1 : 1;
  const target = Math.abs(arc);
  const step = 0.002;
  let phi = start;
  let walked = 0;
  while (walked < target) {
    const speed = Math.hypot(a * Math.sin(phi), b * Math.cos(phi)); // |dP/dφ|
    const ds = speed * step;
    if (walked + ds >= target) return phi + (dir * step * (target - walked)) / ds;
    walked += ds;
    phi += dir * step;
  }
  return phi;
}

/** Folga da barra até o pé e o chão na posição inicial, em mm. */
const FOOT_CLEARANCE = 6;
/** Até onde acima do tornozelo se procura o pé, em mm. */
const FOOT_REACH = 60;
/** Altura de cada dobra da sanfona da barra que sobe, em mm de tecido. */
const HEM_FOLD = 45;

/**
 * Altura em que a barra pode começar no ponto (x, z): logo acima do pé, se a
 * vertical passa por ele; senão, logo acima do chão. Descendo, o que já está
 * dentro de saída é a canela (atrás, rente à calça), não o pé. Só conta o que
 * está dentro: a barra que passa rente ao calcanhar desce por trás dele.
 */
function aboveFoot(body: Collider, x: number, z: number, ankleY: number): number {
  let clear = false;
  for (let y = ankleY + FOOT_REACH; y > FOOT_CLEARANCE; y -= 4) {
    const inside = body.query(x, y, z).distance < 0;
    if (inside && clear) return y + 4 + FOOT_CLEARANCE;
    if (!inside) clear = true;
  }
  return FOOT_CLEARANCE;
}

/**
 * Calça comprida: a barra começa por cima do peito do pé, como depois de
 * vestida, e não dentro dele. Cada coluna da perna, do joelho à barra, encurta
 * o que faltar dobrando em sanfona para fora, com o comprimento do molde: só
 * comprimido, o tecido se soltava na costura empurrando o cós uns 4 cm para
 * cima, e a calça escorregava de volta ao andar. Dentro do pé, a colisão jogava
 * cada ponto para um lado (até para baixo da sola), e a barra ficava presa e
 * esticada em volta do pé: pressão alta numa calça solta (Fase 13.12).
 */
function liftHem(out: Float64Array, landmarks: BodyLandmarks, leg: BodyLeg, body: Collider) {
  const [, knee, ankle] = landmarks.legs[leg === "esquerda" ? "left" : "right"];
  let low = Infinity;
  for (let i = 1; i < out.length; i += 3) low = Math.min(low, out[i]!);
  if (low >= ankle!.y + FOOT_REACH) return;
  for (let i = 0; i < out.length; i += 3) {
    const y = out[i + 1]!;
    if (y >= knee!.y) continue;
    const floor = aboveFoot(body, out[i]!, out[i + 2]!, ankle!.y);
    if (floor <= low) continue;
    const k = (knee!.y - floor) / (knee!.y - low);
    const lifted = floor + (y - low) * k;
    const fold = ((knee!.y - y) / HEM_FOLD) % 2;
    const bulge = Math.sqrt(1 - k * k) * HEM_FOLD * (fold < 1 ? fold : 2 - fold);
    const u = (knee!.y - lifted) / (knee!.y - ankle!.y);
    const dx = out[i]! - (knee!.x + (ankle!.x - knee!.x) * u);
    const dz = out[i + 2]! - (knee!.z + (ankle!.z - knee!.z) * u);
    const r = Math.hypot(dx, dz) || 1;
    out[i] = out[i]! + (dx / r) * bulge;
    out[i + 1] = lifted;
    out[i + 2] = out[i + 2]! + (dz / r) * bulge;
  }
}

/**
 * Posições 3D iniciais (x, y, z por vértice) de cada parte, na mesma ordem.
 * Com `placement.leg`, abaixo do gancho a parte se enrola na perna (frente
 * da perna para parte da frente, trás para a das costas), com uma transição
 * de LEG_BLEND mm acima do gancho. Com o colisor do corpo, a barra que chega
 * ao pé começa por cima dele (`liftHem`; a Prova sempre passa o colisor).
 */
export function placeGarment(pieces: PlacedPiece[], landmarks: BodyLandmarks, body?: Collider): Float64Array[] {
  const armClearance = pieces.some((p) => (p.layer ?? 0) > 0) ? LAYER_ARM_CLEARANCE : PLACEMENT_CLEARANCE;
  return pieces.map(({ mesh, placement, half, layer = 0 }) => {
    if (placement.arm) return placeOnArm(mesh, placement, landmarks, armClearance);
    const clearance = PLACEMENT_CLEARANCE + layer * LAYER_CLEARANCE;
    const count = mesh.positions.length / 2;
    let uMin = Infinity;
    let uMax = -Infinity;
    let vMin = Infinity;
    for (let i = 0; i < count; i++) {
      uMin = Math.min(uMin, mesh.positions[i * 2]!);
      uMax = Math.max(uMax, mesh.positions[i * 2]!);
      vMin = Math.min(vMin, mesh.positions[i * 2 + 1]!);
    }
    const uCenter = (uMin + uMax) / 2;
    const top = anchorHeight(landmarks, placement.anchor) + placement.offset;
    const start = centerAngle(placement.side, half);
    const crotch = landmarks.crotch.y;
    let minY = Infinity;
    for (let i = 0; i < count; i++) {
      minY = Math.min(minY, top - (mesh.positions[i * 2 + 1]! - vMin));
    }
    const leg = placement.leg ?? (half && (placement.anchor === "cintura" || placement.anchor === "quadril") && minY < crotch - 20 ? half : undefined);

    // Na perna, o centro é o meio da parte abaixo do gancho (o vinco da calça).
    let legCenter = uCenter;
    if (leg) {
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < count; i++) {
        if (top - (mesh.positions[i * 2 + 1]! - vMin) >= crotch) continue;
        lo = Math.min(lo, mesh.positions[i * 2]!);
        hi = Math.max(hi, mesh.positions[i * 2]!);
      }
      if (lo <= hi) legCenter = (lo + hi) / 2;
    }
    const legStart = placement.side === "costas" ? -Math.PI / 2 : placement.side === "esquerda" ? 0 : placement.side === "direita" ? Math.PI : Math.PI / 2;

    const [hipL, kneeL] = landmarks.legs.left;
    const dThigh = sub(kneeL!, hipL!);
    const thighForward = dThigh.z > Math.abs(dThigh.y) * 0.5;

    const out = new Float64Array(count * 3);
    for (let i = 0; i < count; i++) {
      const u = mesh.positions[i * 2]!;
      const v = mesh.positions[i * 2 + 1]!;
      let y = top - (v - vMin);
      const e = bodyEllipse(landmarks, y, clearance);
      const phi = angleAtArc(e.a, e.b, start, u - uCenter);
      let x = e.a * Math.cos(phi);
      let z = e.centerZ + e.b * Math.sin(phi);
      if (leg && y < crotch + LEG_BLEND) {
        const w = Math.min(1, (crotch + LEG_BLEND - y) / LEG_BLEND);
        if (thighForward) {
          const s = Math.max(0, landmarks.legs[leg === "esquerda" ? "left" : "right"][0]!.y - y);
          const { p, dir, r } = legAxisAt(landmarks, leg, s);
          const R = r + clearance;
          const psi = legStart - (u - legCenter) / R;
          const cPsi = Math.cos(psi);
          const sPsi = Math.sin(psi);
          const o0 = { x: 1, y: 0, z: 0 };
          const right = unit(sub(o0, { x: dir.x * dot(o0, dir), y: dir.y * dot(o0, dir), z: dir.z * dot(o0, dir) }));
          // Para a frente/cima da coxa: dir × right apontando para fora (+Y/+Z).
          const forward = unit({
            x: dir.y * right.z - dir.z * right.y,
            y: dir.z * right.x - dir.x * right.z,
            z: dir.x * right.y - dir.y * right.x,
          });
          const lx = p.x + R * (right.x * cPsi + forward.x * sPsi);
          const ly = p.y + R * (right.y * cPsi + forward.y * sPsi);
          const lz = p.z + R * (right.z * cPsi + forward.z * sPsi);
          x = x * (1 - w) + lx * w;
          y = y * (1 - w) + ly * w;
          z = z * (1 - w) + lz * w;
        } else {
          const c = legAt(landmarks, leg, y);
          const R = c.r + clearance;
          const psi = legStart - (u - legCenter) / R; // arco positivo anda para a direita de quem olha
          x = x * (1 - w) + (c.x + R * Math.cos(psi)) * w;
          z = z * (1 - w) + (c.z + R * Math.sin(psi)) * w;
        }
      } else if (!leg && thighForward && y < landmarks.hip.y) {
        // Saia/vestido na pose sentada: abaixo do quadril, acompanha o eixo da coxa.
        const s = landmarks.hip.y - y;
        const { p, dir, r } = legAxisAt(landmarks, "esquerda", s);
        const w = Math.min(1, s / LEG_BLEND);
        const f0 = { x: 0, y: 0, z: 1 };
        const fa = dot(f0, dir);
        const front = unit({ x: f0.x - dir.x * fa, y: f0.y - dir.y * fa, z: f0.z - dir.z * fa });
        // Meio das duas coxas em (0, p.y, p.z); metade da frente sobe por cima das coxas, costas desce por baixo.
        const rad = Math.sin(phi);
        const sy = p.y + (r + clearance) * front.y * rad;
        const sz = p.z + (r + clearance) * front.z * rad;
        y = y * (1 - w) + sy * w;
        z = z * (1 - w) + sz * w;
      }
      out[i * 3] = x;
      out[i * 3 + 1] = y;
      out[i * 3 + 2] = z;
    }
    // Sentada, a perna da calça segue o eixo da coxa e da canela: a conta pela vertical não vale.
    if (body && leg && !thighForward) liftHem(out, landmarks, leg, body);
    return out;
  });
}
