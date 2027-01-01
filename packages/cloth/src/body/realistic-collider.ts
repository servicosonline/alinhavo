import { newContact, type Collider, type Contact, type Vec3 } from "../collider";
import { hypot2, hypot3 } from "../hypot";
import type { Mat3, TrunkBend } from "./trunk";

/**
 * O colisor do corpo realista: tronco por seções, cabeça elipsoide e cones
 * arredondados nos membros. A simulação faz esta pergunta para quase todo
 * vértice em cada subpasso do movimento, então as contas são sobre números
 * soltos (nenhum objeto por ponto), com o que só depende da pose já pronto.
 *
 * **As contas e a ordem delas não mudam sem querer**: a roupa simulada depende
 * do último bit daqui. `realistic-collider.test.ts` confere contra a versão
 * escrita com as fórmulas de `shapes.ts`.
 *
 * Com a coluna dobrada (`bend`, só no movimento), o ponto volta ao corpo reto e
 * a pergunta é a mesma: a tabela do tronco nunca é refeita. Sem ela, as contas
 * são as de sempre.
 */

/** Harmônicos da série de cossenos do raio do tronco. */
export const HARMONICS = 16;
/** Distância entre as linhas da tabela do tronco, em mm. */
export const TABLE_STEP = 2;

/** Raio do tronco por altura: coeficientes da série (a0…aK) e o centro em Z, numa tabela a cada TABLE_STEP mm. */
export type TorsoProfile = { bottom: number; top: number; coeffs: Float64Array; centerZ: Float64Array; rows: number };

/** Longe daqui (mm) a distância é só um aviso de que está longe, sem direção. */
const FAR = 30;
/** Sobra (mm) dos atalhos: muito maior que o erro das contas, então o atalho nunca decide diferente da conta inteira. */
const SLACK = 1e-6;

/** Uma forma: a distância e a direção para fora em `out`; sem direção pela fórmula, `nx` sai NaN. */
type Shape = (x: number, y: number, z: number, out: Contact) => void;

/**
 * Distância ao tronco pela série f = ρ − R(y, φ) (φ medido de +Z para +X),
 * dividida por |∇f| como no manequim, e a direção para fora pela fórmula.
 */
export function torsoDistance(tp: TorsoProfile, shift: number): Shape {
  const W = HARMONICS + 1;
  const { bottom, top, rows, coeffs, centerZ } = tp;
  return (px, y0, pz, out) => {
    const py = y0 + shift;
    const y = Math.min(top, Math.max(bottom, py));
    // A linha da tabela em y e 1 mm acima e abaixo (para a inclinação).
    const f0 = Math.min(rows - 1, Math.max(0, (y - bottom) / TABLE_STEP));
    const i0 = Math.min(rows - 2, Math.floor(f0));
    const t0 = f0 - i0;
    const u0 = 1 - t0;
    const cz = centerZ[i0]! * u0 + centerZ[i0 + 1]! * t0;
    const dx = px;
    const dz = pz - cz;
    const rho = hypot2(dx, dz);
    const vertical = Math.max(bottom - py, py - top);
    let o0 = i0 * W;
    if (rho < 1e-6) {
      let R = coeffs[o0]! * u0 + coeffs[o0 + W]! * t0;
      for (let k = 1; k < W; k++) R += coeffs[o0 + k]! * u0 + coeffs[o0 + W + k]! * t0;
      out.distance = vertical > 0 ? vertical : Math.max(-R, vertical);
      out.nx = NaN;
      return;
    }
    const f1 = Math.min(rows - 1, Math.max(0, (y + 1 - bottom) / TABLE_STEP));
    const i1 = Math.min(rows - 2, Math.floor(f1));
    const t1 = f1 - i1;
    const u1 = 1 - t1;
    const f2 = Math.min(rows - 1, Math.max(0, (y - 1 - bottom) / TABLE_STEP));
    const i2 = Math.min(rows - 2, Math.floor(f2));
    const t2 = f2 - i2;
    const u2 = 1 - t2;
    let o1 = i1 * W;
    let o2 = i2 * W;
    const c = dz / rho;
    const s = dx / rho;
    // Chebyshev: cos(kφ) = T_k(c), sin(kφ) = s · U_{k−1}(c). As três linhas no mesmo laço.
    let R = coeffs[o0]! * u0 + coeffs[o0 + W]! * t0;
    let above = coeffs[o1]! * u1 + coeffs[o1 + W]! * t1;
    let below = coeffs[o2]! * u2 + coeffs[o2 + W]! * t2;
    let dR = 0;
    let tPrev = 1;
    let tCur = c;
    let uPrev = 0;
    let uCur = 1;
    const c2 = 2 * c;
    for (let k = 1; k < W; k++) {
      o0++;
      o1++;
      o2++;
      const a = coeffs[o0]! * u0 + coeffs[o0 + W]! * t0;
      R += a * tCur;
      dR -= k * a * s * uCur;
      above += (coeffs[o1]! * u1 + coeffs[o1 + W]! * t1) * tCur;
      below += (coeffs[o2]! * u2 + coeffs[o2 + W]! * t2) * tCur;
      const tNext = c2 * tCur - tPrev;
      const uNext = c2 * uCur - uPrev;
      tPrev = tCur;
      tCur = tNext;
      uPrev = uCur;
      uCur = uNext;
    }
    const f = rho - R;
    const k = dR / Math.max(rho, 1);
    const gx = s - k * c;
    const gz = c + k * s;
    const dRdy = (above - below) / 2;
    const czSlope = (centerZ[i1]! * u1 + centerZ[i1 + 1]! * t1 - (centerZ[i2]! * u2 + centerZ[i2 + 1]! * t2)) / 2;
    const gy = -dRdy - gz * czSlope;
    const len = Math.sqrt(gx * gx + gz * gz + gy * gy);
    const radial = f / len;
    if (vertical > 0) out.distance = radial > 0 ? hypot2(radial, vertical) : vertical;
    else out.distance = Math.max(radial, vertical);
    if (vertical > radial) {
      out.nx = NaN;
      return;
    }
    out.nx = gx / len;
    out.ny = gy / len;
    out.nz = gz / len;
  };
}

/** O tronco dobrado: a distância no corpo reto, corrigida por quanto a dobra estica ali. */
function bentTorsoDistance(tp: TorsoProfile, shift: number, bend: TrunkBend, back: (x: number, y: number, z: number) => Float64Array): Shape {
  const straight = torsoDistance(tp, 0);
  const g = new Float64Array(3);
  return (x, y, z, out) => {
    const q = back(x, y + shift, z);
    straight(q[0]!, q[1]!, q[2]!, out);
    if (Number.isNaN(out.nx)) return;
    g[0] = out.nx;
    g[1] = out.ny;
    g[2] = out.nz;
    bend.slope(q, g);
    const len = Math.sqrt(g[0]! * g[0]! + g[1]! * g[1]! + g[2]! * g[2]!);
    out.distance /= len;
    out.nx = g[0]! / len;
    out.ny = g[1]! / len;
    out.nz = g[2]! / len;
  };
}

/**
 * Limites do tronco que não dependem da pose. `radius`: o maior ρ da
 * superfície em relação ao eixo x = z = 0. Por linha da tabela, `reach` (o
 * maior raio da série) e `slope` (o maior |∇f| fora dela): a distância é pelo
 * menos (ρ − reach) ÷ slope, sem somar a série.
 */
type TorsoBounds = { radius: number; reach: Float64Array; slope: Float64Array };
const torsoBounds = new WeakMap<TorsoProfile, TorsoBounds>();

function boundsOf(tp: TorsoProfile): TorsoBounds {
  const hit = torsoBounds.get(tp);
  if (hit) return hit;
  const W = HARMONICS + 1;
  const { rows, coeffs, centerZ } = tp;
  let radius = 0;
  const sum = new Float64Array(rows); // Σ|a_k|
  const turn = new Float64Array(rows); // Σk|a_k| ≥ |dR/dφ|
  const rise = new Float64Array(rows); // ≥ |dR/dy| entre a linha e a seguinte
  const lean = new Float64Array(rows); // |dcz/dy|, idem
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < W; k++) {
      const a = Math.abs(coeffs[r * W + k]!);
      sum[r] = sum[r]! + a;
      turn[r] = turn[r]! + k * a;
      if (r + 1 < rows) rise[r] = rise[r]! + Math.abs(coeffs[(r + 1) * W + k]! - coeffs[r * W + k]!) / TABLE_STEP;
    }
    if (r + 1 < rows) lean[r] = Math.abs(centerZ[r + 1]! - centerZ[r]!) / TABLE_STEP;
    radius = Math.max(radius, sum[r]! + Math.abs(centerZ[r]!));
  }
  const reach = new Float64Array(rows);
  const slope = new Float64Array(rows);
  for (let r = 0; r + 1 < rows; r++) {
    reach[r] = Math.max(sum[r]!, sum[r + 1]!);
    const k = Math.max(turn[r]!, turn[r + 1]!) / Math.max(reach[r]!, 1);
    // A inclinação é medida 1 mm acima e abaixo: pega a linha vizinha.
    let up = 0;
    let side = 0;
    for (let n = Math.max(0, r - 1); n <= Math.min(rows - 2, r + 1); n++) {
      up = Math.max(up, rise[n]!);
      side = Math.max(side, lean[n]!);
    }
    const flat = 1 + k * k;
    slope[r] = Math.sqrt(flat + (up + Math.sqrt(flat) * side) ** 2);
  }
  const bounds = { radius, reach, slope };
  torsoBounds.set(tp, bounds);
  return bounds;
}

/** Números por cone na lista corrida (ver `packCones`). */
const CONE = 17;

/** Cada cone arredondado com o que a distância usa e a esfera em volta dele. */
function packCones(limbs: readonly { a: Vec3; b: Vec3; r1: number; r2: number }[]): Float64Array {
  const out = new Float64Array(limbs.length * CONE);
  limbs.forEach(({ a, b, r1, r2 }, i) => {
    const x = b.x - a.x;
    const y = b.y - a.y;
    const z = b.z - a.z;
    const l2 = x * x + y * y + z * z;
    const rr = r1 - r2;
    out.set(
      [
        a.x, a.y, a.z, x, y, z, l2, rr, l2 - rr * rr, 1 / l2, Math.sign(rr) * rr * rr, r1, r2,
        (a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5, hypot3(x, y, z) / 2 + Math.max(r1, r2),
      ],
      i * CONE,
    );
  });
  return out;
}

/** `sdRoundCone` (shapes.ts) sobre a lista de `packCones`. */
function coneDistance(C: Float64Array, o: number, px: number, py: number, pz: number): number {
  const bx = C[o + 3]!;
  const by = C[o + 4]!;
  const bz = C[o + 5]!;
  const l2 = C[o + 6]!;
  const a2 = C[o + 8]!;
  const il2 = C[o + 9]!;
  const x = px - C[o]!;
  const y = py - C[o + 1]!;
  const z = pz - C[o + 2]!;
  const along = x * bx + y * by + z * bz;
  const past = along - l2;
  const qx = x * l2 - bx * along;
  const qy = y * l2 - by * along;
  const qz = z * l2 - bz * along;
  const x2 = qx * qx + qy * qy + qz * qz;
  const y2 = along * along * l2;
  const z2 = past * past * l2;
  const k = C[o + 10]! * x2;
  if (Math.sign(past) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - C[o + 12]!;
  if (Math.sign(along) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - C[o + 11]!;
  return (Math.sqrt(x2 * a2 * il2) + along * C[o + 7]!) * il2 - C[o + 11]!;
}

/**
 * O corpo numa pose: `shift` é quanto o tronco desceu; a cabeça e os cones já vêm no lugar. `bend`: a coluna
 * dobrada; o centro da cabeça vem no lugar e o giro dela sai daqui.
 */
export function realisticCollider(
  tp: TorsoProfile,
  shift: number,
  head: { c: Vec3; r: Vec3 },
  limbs: readonly { a: Vec3; b: Vec3; r1: number; r2: number }[],
  bend: TrunkBend | null = null,
): Collider {
  // O atalho do tronco e a conta dele perguntam pelo mesmo ponto: a volta ao corpo reto é feita uma vez.
  const rest = new Float64Array(6);
  let lastX = NaN;
  let lastY = NaN;
  let lastZ = NaN;
  const back = (x: number, y: number, z: number): Float64Array => {
    if (x !== lastX || y !== lastY || z !== lastZ) {
      bend!.toRest(x, y, z, rest);
      lastX = x;
      lastY = y;
      lastZ = z;
    }
    return rest;
  };
  const torso = bend ? bentTorsoDistance(tp, shift, bend, back) : torsoDistance(tp, shift);
  const { radius: torsoR, reach, slope } = boundsOf(tp);
  const cones = packCones(limbs);
  const { x: hx, y: hy, z: hz } = head.c;
  const { x: hrx, y: hry, z: hrz } = head.r;
  const headR = Math.max(hrx, hry, hrz);
  const headMin = Math.min(hrx, hry, hrz);
  const turn: Mat3 | null = bend ? bend.parts[4]!.r : null;
  const headDistance = (x: number, y: number, z: number): number => {
    if (turn) {
      // A cabeça girada: o ponto volta pela transposta.
      const dx = x - hx;
      const dy = y - hy;
      const dz = z - hz;
      x = hx + turn[0] * dx + turn[3] * dy + turn[6] * dz;
      y = hy + turn[1] * dx + turn[4] * dy + turn[7] * dz;
      z = hz + turn[2] * dx + turn[5] * dy + turn[8] * dz;
    }
    const u = (x - hx) / hrx;
    const v = (y - hy) / hry;
    const w = (z - hz) / hrz;
    const k0 = hypot3(u, v, w);
    const k1 = hypot3(u / hrx, v / hry, w / hrz);
    return k1 > 0 ? (k0 * (k0 - 1)) / k1 : -headMin;
  };

  // Caixa em volta de tudo, pelas esferas de cada parte.
  const torsoY = (tp.bottom + tp.top) / 2 - shift;
  const torsoBall = hypot2(torsoR, (tp.top - tp.bottom) / 2);
  let minX = Math.min(-torsoBall, hx - headR);
  let minY = Math.min(torsoY - torsoBall, hy - headR);
  let minZ = Math.min(-torsoBall, hz - headR);
  let maxX = Math.max(torsoBall, hx + headR);
  let maxY = Math.max(torsoY + torsoBall, hy + headR);
  let maxZ = Math.max(torsoBall, hz + headR);
  if (bend) {
    // Cada seção do tronco vai com a coluna: a caixa cobre todas, com a maior volta e uma sobra para a inclinação.
    const r = torsoR * 1.1 + 20;
    for (let y = tp.bottom; y <= tp.top + 20; y += 20) {
      const c = bend.toPosed({ x: 0, y, z: 0 });
      minX = Math.min(minX, c.x - r);
      minY = Math.min(minY, c.y - shift - r);
      minZ = Math.min(minZ, c.z - r);
      maxX = Math.max(maxX, c.x + r);
      maxY = Math.max(maxY, c.y - shift + r);
      maxZ = Math.max(maxZ, c.z + r);
    }
  }
  for (let o = 0; o < cones.length; o += CONE) {
    const r = cones[o + 16]!;
    minX = Math.min(minX, cones[o + 13]! - r);
    minY = Math.min(minY, cones[o + 14]! - r);
    minZ = Math.min(minZ, cones[o + 15]! - r);
    maxX = Math.max(maxX, cones[o + 13]! + r);
    maxY = Math.max(maxY, cones[o + 14]! + r);
    maxZ = Math.max(maxZ, cones[o + 15]! + r);
  }

  // A distância do elipsoide encolhe no máximo na razão entre os eixos: além disto, a cabeça está a `near` ou mais.
  const headScale = headR / headMin;

  /** Se o tronco está com certeza a `near` mm ou mais (na dúvida, não). */
  const torsoFar = (x: number, y: number, z: number, near: number): boolean => {
    let reachable = near + SLACK;
    let py = y + shift;
    if (bend) {
      if (bend.below(x, py, z) > reachable * 1.5) return true;
      const q = back(x, py, z);
      x = q[0]!;
      py = q[1]!;
      z = q[2]!;
      // A distância é a do corpo reto dividida pelo quanto a dobra encolhe ali: o alcance cresce o mesmo tanto.
      reachable *= bend.squeeze(q);
    }
    if (tp.bottom - py > reachable || py - tp.top > reachable) return true;
    const at = Math.min(tp.top, Math.max(tp.bottom, py));
    const f = Math.min(tp.rows - 1, Math.max(0, (at - tp.bottom) / TABLE_STEP));
    const i = Math.min(tp.rows - 2, Math.floor(f));
    const t = f - i;
    const dz = z - (tp.centerZ[i]! * (1 - t) + tp.centerZ[i + 1]! * t);
    const r = reach[i]! + reachable * slope[i]!;
    return x * x + dz * dz > r * r;
  };

  /** Se a esfera (`dx, dy, dz` até o centro, raio `r`) está a `d` ou mais: |p − c| − r ≥ d, sem a raiz quando dá para saber. */
  const beyond = (dx: number, dy: number, dz: number, r: number, d: number): boolean => {
    const sq = dx * dx + dy * dy + dz * dz;
    const lim = r + d;
    const over = lim + SLACK;
    if (over <= 0 || sq > over * over) return true;
    const under = lim - SLACK;
    if (under > 0 && sq < under * under) return false;
    return hypot3(dx, dy, dz) - r >= d;
  };

  const NONE = -3;
  const TORSO = -2;
  const HEAD = -1;
  const scratch = newContact();
  const distanceTo = (part: number, x: number, y: number, z: number): number => {
    if (part >= 0) return coneDistance(cones, part, x, y, z);
    if (part === HEAD) return headDistance(x, y, z);
    torso(x, y, z, scratch);
    return scratch.distance;
  };

  const queryInto = (x: number, y: number, z: number, near: number, touch: number, out: Contact): void => {
    out.nx = 0;
    out.ny = 1;
    out.nz = 0;
    if (x < minX || x > maxX || y < minY || y > maxY || z < minZ || z > maxZ) {
      const outside = hypot3(Math.max(minX - x, 0, x - maxX), Math.max(minY - y, 0, y - maxY), Math.max(minZ - z, 0, z - maxZ));
      if (outside > FAR) {
        out.distance = outside;
        return;
      }
    }
    // A parte mais perto, na ordem tronco, cabeça e membros; a esfera de cada uma poupa a conta das que estão longe.
    let d = Infinity;
    let best = NONE;
    // Com o tronco longe com certeza, ele não precisa da conta: basta procurar quem está a menos de `near`.
    if (near <= FAR && torsoFar(x, y, z, near)) {
      d = near + SLACK;
      if (!beyond(x - hx, y - hy, z - hz, headR + d * headScale, 0)) {
        const pd = headDistance(x, y, z);
        if (pd < near) {
          // A esfera da cabeça diria "longe" e a conta diz "perto": só a pergunta inteira resolve igual.
          if (beyond(x - hx, y - hy, z - hz, headR, near - SLACK)) d = Infinity;
          else {
            d = pd;
            best = HEAD;
          }
        }
      }
    }
    if (d === Infinity) {
      torso(x, y, z, scratch);
      d = scratch.distance;
      best = TORSO;
      if (!beyond(x - hx, y - hy, z - hz, headR, d)) {
        const pd = headDistance(x, y, z);
        if (pd < d) {
          d = pd;
          best = HEAD;
        }
      }
    }
    for (let o = 0; o < cones.length; o += CONE) {
      if (beyond(x - cones[o + 13]!, y - cones[o + 14]!, z - cones[o + 15]!, cones[o + 16]!, d)) continue;
      const pd = coneDistance(cones, o, x, y, z);
      if (pd < d) {
        d = pd;
        best = o;
      }
    }
    out.distance = d;
    if (best === NONE || d > FAR || !(d < touch)) return;
    if (best === TORSO && !Number.isNaN(scratch.nx)) {
      out.nx = scratch.nx;
      out.ny = scratch.ny;
      out.nz = scratch.nz;
      return;
    }
    const e = 0.5;
    const gx = distanceTo(best, x + e, y, z) - distanceTo(best, x - e, y, z);
    const gy = distanceTo(best, x, y + e, z) - distanceTo(best, x, y - e, z);
    const gz = distanceTo(best, x, y, z + e) - distanceTo(best, x, y, z - e);
    const len = hypot3(gx, gy, gz);
    if (!(len > 1e-12)) return;
    out.nx = gx / len;
    out.ny = gy / len;
    out.nz = gz / len;
  };

  return {
    queryInto,
    query(x, y, z) {
      const c = newContact();
      queryInto(x, y, z, Infinity, Infinity, c);
      return { distance: c.distance, normal: { x: c.nx, y: c.ny, z: c.nz } };
    },
  };
}
