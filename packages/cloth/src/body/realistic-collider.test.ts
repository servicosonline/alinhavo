import { describe, expect, it } from "vitest";
import { newContact, type Vec3 } from "../collider";
import { hypot2, hypot3 } from "../hypot";
import { decodeMakeHuman } from "./makehuman";
import { MAKEHUMAN_DATA } from "./makehuman-data";
import { realisticModel } from "./realistic";
import { HARMONICS, TABLE_STEP, realisticCollider, torsoDistance } from "./realistic-collider";
import { sdEllipsoid, sdRoundCone } from "./shapes";

const model = realisticModel(decodeMakeHuman(MAKEHUMAN_DATA), { busto: 880, cintura: 720, quadril: 900, altura: 1650 });
const tp = model.torso;
const SHIFT = 12;
const head = { c: { ...model.head.c, y: model.head.c.y - SHIFT }, r: model.head.r };
const limbs = model.solid.map((c) => ({ a: { ...c.a, y: c.a.y - SHIFT }, b: { ...c.b, y: c.b.y - SHIFT }, r1: c.r1, r2: c.r2 }));

/** O tronco escrito linha a linha da tabela, como a fórmula diz. */
function torso(p: Vec3): { d: number; n: Vec3 | null } {
  const W = HARMONICS + 1;
  const row = (y: number) => {
    const f = Math.min(tp.rows - 1, Math.max(0, (y - tp.bottom) / TABLE_STEP));
    const i = Math.min(tp.rows - 2, Math.floor(f));
    return { i, t: f - i };
  };
  const centerAt = (y: number) => {
    const { i, t } = row(y);
    return tp.centerZ[i]! * (1 - t) + tp.centerZ[i + 1]! * t;
  };
  const radius = (y: number, c: number, s: number) => {
    const { i, t } = row(y);
    const coef = (k: number) => tp.coeffs[i * W + k]! * (1 - t) + tp.coeffs[(i + 1) * W + k]! * t;
    let [R, dR, tPrev, tCur, uPrev, uCur] = [coef(0), 0, 1, c, 0, 1];
    for (let k = 1; k < W; k++) {
      R += coef(k) * tCur;
      dR -= k * coef(k) * s * uCur;
      [tPrev, tCur] = [tCur, 2 * c * tCur - tPrev];
      [uPrev, uCur] = [uCur, 2 * c * uCur - uPrev];
    }
    return { R, dR };
  };
  const py = p.y + SHIFT;
  const y = Math.min(tp.top, Math.max(tp.bottom, py));
  const dz = p.z - centerAt(y);
  const rho = hypot2(p.x, dz);
  const vertical = Math.max(tp.bottom - py, py - tp.top);
  if (rho < 1e-6) return { d: vertical > 0 ? vertical : Math.max(-radius(y, 1, 0).R, vertical), n: null };
  const c = dz / rho;
  const s = p.x / rho;
  const { R, dR } = radius(y, c, s);
  const k = dR / Math.max(rho, 1);
  const gx = s - k * c;
  const gz = c + k * s;
  const gy = -((radius(y + 1, c, s).R - radius(y - 1, c, s).R) / 2) - gz * ((centerAt(y + 1) - centerAt(y - 1)) / 2);
  const len = Math.sqrt(gx * gx + gz * gz + gy * gy);
  const radial = (rho - R) / len;
  const d = vertical > 0 ? (radial > 0 ? hypot2(radial, vertical) : vertical) : Math.max(radial, vertical);
  return { d, n: vertical > radial ? null : { x: gx / len, y: gy / len, z: gz / len } };
}

/** A pergunta sem nenhum atalho: todas as partes, a direção pela diferença. */
function plain(p: Vec3): { d: number; n: Vec3 } {
  const parts: ((p: Vec3) => number)[] = [(q) => torso(q).d, (q) => sdEllipsoid(q, head.c, head.r), ...limbs.map((l) => (q: Vec3) => sdRoundCone(q, l.a, l.b, l.r1, l.r2))];
  let d = Infinity;
  let best = 0;
  parts.forEach((f, i) => {
    const v = f(p);
    if (v < d) {
      d = v;
      best = i;
    }
  });
  const own = best === 0 ? torso(p).n : null;
  if (own) return { d, n: own };
  const f = parts[best]!;
  const e = 0.5;
  const g = [
    f({ ...p, x: p.x + e }) - f({ ...p, x: p.x - e }),
    f({ ...p, y: p.y + e }) - f({ ...p, y: p.y - e }),
    f({ ...p, z: p.z + e }) - f({ ...p, z: p.z - e }),
  ] as const;
  const len = hypot3(...g);
  return { d, n: { x: g[0] / len, y: g[1] / len, z: g[2] / len } };
}

/** Pontos em volta da pele, sempre os mesmos: de encostados a 15 cm. */
function points(count: number): Vec3[] {
  let s = 11;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const P = model.rest;
  return Array.from({ length: count }, (_, i) => {
    const v = Math.floor(rnd() * (P.length / 3)) * 3;
    const r = [3, 12, 60, 300][i % 4]!;
    return { x: P[v]! + (rnd() - 0.5) * r, y: P[v + 1]! - SHIFT + (rnd() - 0.5) * r, z: P[v + 2]! + (rnd() - 0.5) * r };
  });
}

describe("colisor do corpo realista", () => {
  const collider = realisticCollider(tp, SHIFT, head, limbs);

  it("perto da pele, igual até o último bit à conta sem atalhos", () => {
    let touching = 0;
    for (const p of points(6000)) {
      const want = plain(p);
      const got = collider.query(p.x, p.y, p.z);
      // Longe da pele a esfera de cada parte decide quem é perguntado, e a distância é só um aviso.
      if (want.d > 3) {
        expect(got.distance).toBeGreaterThan(3);
        continue;
      }
      touching++;
      expect(got.distance).toBe(want.d);
      expect(got.normal).toEqual(want.n);
    }
    expect(touching).toBeGreaterThan(2000);
  });

  it("sem criar objetos, a mesma resposta no que a simulação usa", () => {
    const c = newContact();
    for (const [i, p] of points(6000).entries()) {
      const want = collider.query(p.x, p.y, p.z);
      const touch = 0.3 + (i % 5) * 0.5;
      const near = touch + 3;
      collider.queryInto!(p.x, p.y, p.z, near, touch, c);
      if (want.distance >= near) expect(c.distance).toBeGreaterThanOrEqual(near);
      else expect(c.distance).toBe(want.distance);
      if (want.distance < touch) expect({ x: c.nx, y: c.ny, z: c.nz }).toEqual(want.normal);
    }
  });

  it("no eixo do tronco não há direção pela fórmula", () => {
    const at = newContact();
    const y = (tp.bottom + tp.top) / 2;
    const row = Math.floor((y - tp.bottom) / TABLE_STEP);
    const mid = tp.bottom + row * TABLE_STEP;
    torsoDistance(tp, 0)(0, mid, tp.centerZ[row]!, at);
    expect(at.distance).toBeLessThan(-50);
    expect(at.nx).toBeNaN();
  });
});
