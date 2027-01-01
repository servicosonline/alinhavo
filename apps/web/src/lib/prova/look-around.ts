/**
 * O corpo olha em volta enquanto anda. É só desenho: a passada simulada se
 * repete com a cabeça para a frente, e aqui o pescoço e a cabeça giram num
 * ciclo mais longo, de um número inteiro de passadas. As duas voltas fecham
 * juntas, então nada pula, e o preparo do movimento não fica mais demorado.
 */

/** Quem gira e em volta de quê (mm). `joints`: por quadro, o pescoço e a cabeça (x, y, z de cada). */
export type HeadLook = { vertices: Uint32Array; neck: Float32Array; head: Float32Array; joints: Float32Array };

/** Passadas de uma volta do olhar (~8 s). */
export const LOOK_STRIDES = 6;
/** Quanto do giro sai no pescoço; o resto, na cabeça. */
const NECK_SHARE = 0.4;

/** Para onde olha (graus) na fração `turn` da volta: `yaw` para a esquerda, `pitch` para cima. Demora um pouco de cada lado. */
export function lookAt(turn: number): { yaw: number; pitch: number } {
  const w = 2 * Math.PI * turn;
  return { yaw: 19 * Math.sin(w) + 4 * Math.sin(3 * w), pitch: 1 + 6 * Math.sin(2 * w + 0.7) + 2.5 * Math.sin(w + 2) };
}

/** Roupa que sobe até a cabeça (capuz): ela não giraria junto, então o corpo segue olhando para a frente. */
export function headIsFree(garment: Float32Array, headY: number): boolean {
  for (let i = 1; i < garment.length; i += 3) if (garment[i]! > headY) return false;
  return true;
}

type Turn = readonly [number, number, number, number, number, number, number, number, number];

/** Vira para a esquerda (`yaw`) e inclina para cima (`pitch`), em graus. */
function turnOf(yaw: number, pitch: number): Turn {
  const [a, b] = [(yaw * Math.PI) / 180, (-pitch * Math.PI) / 180];
  const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
  return [ca, sa * sb, sa * cb, 0, cb, -sb, -sa, ca * sb, ca * cb];
}

/** Gira o pescoço e a cabeça do corpo desenhado (`positions`, no lugar), no momento `from`–`to` e na fração `turn` da volta. */
export function turnHead(positions: Float32Array, look: HeadLook, { from, to, mix }: { from: number; to: number; mix: number }, turn: number): void {
  const { yaw, pitch } = lookAt(turn);
  const n = turnOf(yaw * NECK_SHARE, pitch * NECK_SHARE);
  const h = turnOf(yaw * (1 - NECK_SHARE), pitch * (1 - NECK_SHARE));
  const joint = (k: number) => look.joints[from * 6 + k]! * (1 - mix) + look.joints[to * 6 + k]! * mix;
  const [nx, ny, nz] = [joint(0), joint(1), joint(2)];
  const [dx, dy, dz] = [joint(3) - nx, joint(4) - ny, joint(5) - nz];
  // A cabeça já foi levada pelo pescoço.
  const hx = nx + n[0] * dx + n[1] * dy + n[2] * dz;
  const hy = ny + n[3] * dx + n[4] * dy + n[5] * dz;
  const hz = nz + n[6] * dx + n[7] * dy + n[8] * dz;
  for (let i = 0; i < look.vertices.length; i++) {
    const o = look.vertices[i]! * 3;
    let x = positions[o]!;
    let y = positions[o + 1]!;
    let z = positions[o + 2]!;
    for (let step = 0; step < 2; step++) {
      const w = step === 0 ? look.neck[i]! : look.head[i]!;
      if (w === 0) continue;
      const m = step === 0 ? n : h;
      const px = x - (step === 0 ? nx : hx);
      const py = y - (step === 0 ? ny : hy);
      const pz = z - (step === 0 ? nz : hz);
      x += w * (m[0] * px + m[1] * py + m[2] * pz - px);
      y += w * (m[3] * px + m[4] * py + m[5] * pz - py);
      z += w * (m[6] * px + m[7] * py + m[8] * pz - pz);
    }
    positions[o] = x;
    positions[o + 1] = y;
    positions[o + 2] = z;
  }
}
