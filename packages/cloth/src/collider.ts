/** Vetor 3D, em mm. */
export type Vec3 = { x: number; y: number; z: number };

/**
 * Obstáculo para o tecido: diz a distância com sinal até a superfície
 * (positiva fora, negativa dentro) e a direção para fora. Os corpos da Prova
 * (manequim, e depois o realista) implementam esta mesma interface.
 *
 * Contrato:
 * - Perto da superfície (até TRUSTED_CLEARANCE_MM), a distância informada
 *   passa da real em no máximo MAX_OVERESTIMATE vezes. É o que o simulador
 *   usa para não perguntar de novo por um vértice enquanto ele não anda essa
 *   folga (nunca confia em mais que TRUSTED_CLEARANCE_MM).
 * - Mais longe, a distância só serve para saber que está longe: pode ser um
 *   limite inferior da real (ex.: distância à caixa envolvente) ou uma
 *   estimativa que cresce mais rápido que a real (o manequim, sobre os
 *   ombros, chega a 5× a 30 mm). Teste no manequim em `body.test.ts`.
 * - A direção só precisa estar certa perto da superfície (no contato).
 */
export type Collider = {
  query(x: number, y: number, z: number): { distance: number; normal: Vec3 };
  /**
   * Obstáculo que se move (o corpo no movimento): quanto a superfície perto do
   * ponto anda num subpasso, em mm. O atrito mede o deslize do tecido em
   * relação a ela; sem isso, a pele que anda arrasta o tecido para trás (a
   * calça descia a cada passada). Ausente = parado. Com `out`, a resposta pode
   * ser esse mesmo objeto, reaproveitado.
   */
  surfaceStep?(x: number, y: number, z: number, out?: Vec3): Vec3;
  /**
   * A mesma pergunta de `query` sem criar objetos, para o laço da simulação:
   * a resposta vai para `out`. Só o que quem pergunta usa precisa sair exato:
   * a distância quando é menor que `near` (daí para cima, qualquer valor de
   * `near` em diante) e a direção quando a distância é menor que `touch`.
   * Nesses casos, os números são os de `query`, até o último bit.
   */
  queryInto?(x: number, y: number, z: number, near: number, touch: number, out: Contact): void;
};

/** Resposta de `queryInto`, reaproveitada de uma pergunta para a outra. */
export type Contact = { distance: number; nx: number; ny: number; nz: number };

export const newContact = (): Contact => ({ distance: 0, nx: 0, ny: 1, nz: 0 });

/** Pergunta por `queryInto`; o obstáculo que não tem responde por `query`. */
export function queryContact(collider: Collider, x: number, y: number, z: number, near: number, touch: number, out: Contact): void {
  if (collider.queryInto) {
    collider.queryInto(x, y, z, near, touch, out);
    return;
  }
  const { distance, normal } = collider.query(x, y, z);
  out.distance = distance;
  out.nx = normal.x;
  out.ny = normal.y;
  out.nz = normal.z;
}

/** Até onde (mm além da espessura) o simulador confia na distância para pular perguntas. */
export const TRUSTED_CLEARANCE_MM = 3;

/** Quanto a distância informada pode passar da real perto da superfície (o manequim chega a ~1,32 sobre os ombros). */
export const MAX_OVERESTIMATE = 1.5;

const UP: Vec3 = { x: 0, y: 1, z: 0 };

function normalize(x: number, y: number, z: number): Vec3 {
  const len = Math.hypot(x, y, z);
  return len > 1e-12 ? { x: x / len, y: y / len, z: z / len } : UP;
}

export function sphereCollider(center: Vec3, radius: number): Collider {
  return {
    query(x, y, z) {
      const dx = x - center.x;
      const dy = y - center.y;
      const dz = z - center.z;
      return { distance: Math.hypot(dx, dy, dz) - radius, normal: normalize(dx, dy, dz) };
    },
  };
}

/** Cápsula: segmento de `a` a `b` com raio. Boa para braços, pernas e tronco. */
export function capsuleCollider(a: Vec3, b: Vec3, radius: number): Collider {
  const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const len2 = ab.x * ab.x + ab.y * ab.y + ab.z * ab.z;
  return {
    query(x, y, z) {
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * ab.x + (y - a.y) * ab.y + (z - a.z) * ab.z) / len2)) : 0;
      const dx = x - (a.x + ab.x * t);
      const dy = y - (a.y + ab.y * t);
      const dz = z - (a.z + ab.z * t);
      return { distance: Math.hypot(dx, dy, dz) - radius, normal: normalize(dx, dy, dz) };
    },
  };
}

/** Chão: plano horizontal na altura `y` (o tecido fica acima). */
export function floorCollider(y = 0): Collider {
  return {
    query: (_x, py) => ({ distance: py - y, normal: UP }),
    queryInto(_x, py, _z, _near, _touch, out) {
      out.distance = py - y;
      out.nx = UP.x;
      out.ny = UP.y;
      out.nz = UP.z;
    },
  };
}
