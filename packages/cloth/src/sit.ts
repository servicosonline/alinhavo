import type { Body, BodyLandmarks } from "./body/types";
import { easeMask, easePlanes, garmentCut, restPositions, type EaseRegion } from "./ease";
import { placeGarment, type PlacedPiece } from "./place";

/**
 * Folga sentada e o veredito "não senta" (Fase 12.14).
 *
 * Ao sentar, a volta do quadril e a do joelho dobrado crescem. A conta é a da
 * modelista: a volta da roupa **no molde** (na altura de cada região, com a
 * roupa posta no corpo em pé) contra a volta do corpo **sentado** no plano que
 * segue os ossos (`easePlanes`). Se falta pano, o tecido precisa esticar
 * `corpo ÷ roupa − 1`; a pressão é isso dividido pelo limite do tecido.
 *
 * Por que não sai da roupa simulada sentada: os corpos são rígidos, o tecido
 * fica preso na dobra da virilha e o esticamento passa de 2× o limite até numa
 * calça de tecido plano com 6 cm a mais de gancho (medido em 18/12/2026). Um
 * veredito por ali acusaria qualquer calça de tecido plano.
 *
 * O que a conta não vê: o gancho (ver `crotch.ts`), a roupa que desce para
 * ganhar volta e o quanto o corpo cede. O limiar é um valor de olho.
 */
export type SitRegion = Extract<EaseRegion, "quadril" | "coxa" | "joelho">;
const SIT_REGIONS: readonly SitRegion[] = ["quadril", "coxa", "joelho"];
/** As regiões que decidem se senta; o joelho aparece na tabela, mas não impede de sentar. */
const DECIDES: readonly SitRegion[] = ["quadril", "coxa"];

/** Acima desta fração do limite do tecido, a roupa não senta. Valor de olho, a calibrar com peça de verdade. */
export const SIT_LIMIT = 1;

/**
 * Quanto a volta vestida pode ser menor que a do molde (fração): a calça que
 * desce na cintura põe no quadril uma parte mais estreita. Medido em
 * 18/12/2026 com a roupa assentada em pé: até 6,4% descendo 7,7 cm, quase nada
 * sem descer. Se a roupa só passa do limite com essa perda, está "no limite".
 */
export const SIT_MARGIN = 0.065;

export type SitRow = {
  region: SitRegion;
  /** Volta da roupa no molde, volta do corpo sentado e a folga (mm; nos membros, a média dos dois lados). */
  garment: number;
  body: number;
  ease: number;
  /** Quanto o tecido precisa esticar para dar a volta, em fração do limite dele (0 = não precisa). */
  pressure: number;
};

export type SitReading = {
  rows: SitRow[];
  /** false = "não senta"; null = nem quadril nem coxa puderam ser medidos. */
  sits: boolean | null;
  /** As regiões que passam do limite (quadril, coxa). */
  over: SitRegion[];
  /** As que sentam pelo molde, mas passariam do limite se a roupa descesse (`SIT_MARGIN`): no limite. */
  near: SitRegion[];
};

/**
 * Maior vão sem roupa em volta do corpo (fração da volta). A roupa justa,
 * posta sem esticar, deixa um vão em cada lateral; a frente sem as costas, meia volta.
 */
const MAX_GAP = 0.45;

/** A folga sentada da roupa em prova: as partes dela em malha, com a posição, como em `placeGarment`. */
export function sitReading(standing: Body, seated: Body, pieces: readonly PlacedPiece[], fabricLimit: number): SitReading {
  // Só a frente (ou só as costas) não dá a volta no corpo: comparar com a volta inteira diria "não senta" à toa.
  const on = new Set(pieces.filter((p) => !p.placement.arm).map((p) => p.placement.side));
  if (on.has("frente") !== on.has("costas") && !on.has("esquerda") && !on.has("direita")) return { rows: [], sits: null, over: [], near: [] };
  const meshes = pieces.map((p) => p.mesh);
  const mask = easeMask(meshes, pieces.map((p) => p.placement));
  const rest = restPositions(meshes);
  const triangles: number[] = [];
  let offset = 0;
  for (const m of meshes) {
    for (const v of m.triangles) triangles.push(v + offset);
    offset += m.positions.length / 2;
  }
  const { landmarks } = standing;
  const place = (l: BodyLandmarks) => placeGarment([...pieces], l).flatMap((a) => Array.from(a));
  const onLegs = place(landmarks);
  // Quadril: só em volta do tronco. No corpo realista ele fica a 1 cm do gancho, onde a parte já estaria indo para a perna.
  const onTorso = place({ ...landmarks, crotch: { ...landmarks.crotch, y: -1e5 } });

  const up = easePlanes(standing);
  const down = easePlanes(seated);
  const need = (body: number, garment: number) => Math.max(0, body / garment - 1) / Math.max(1e-6, fabricLimit);
  const rows: SitRow[] = [];
  for (const region of SIT_REGIONS) {
    const found = up.flatMap((p) => {
      if (p.region !== region || p.body <= 0) return [];
      const body = down.find((q) => q.region === region && q.limb?.side === p.limb?.side)?.body ?? 0;
      const cut = garmentCut(region === "quadril" ? onTorso : onLegs, triangles, triangles.length / 3, rest, mask, p);
      return body > 0 && cut.length > 0 && cut.gap < MAX_GAP ? [{ body, garment: cut.length }] : [];
    });
    if (found.length === 0) continue;
    const garment = found.reduce((s, f) => s + f.garment, 0) / found.length;
    const body = found.reduce((s, f) => s + f.body, 0) / found.length;
    rows.push({ region, garment, body, ease: garment - body, pressure: need(body, garment) });
  }
  const deciding = rows.filter((r) => DECIDES.includes(r.region));
  const over = deciding.filter((r) => r.pressure > SIT_LIMIT).map((r) => r.region);
  const near = deciding.filter((r) => r.pressure <= SIT_LIMIT && need(r.body, r.garment * (1 - SIT_MARGIN)) > SIT_LIMIT).map((r) => r.region);
  return { rows, sits: deciding.length === 0 ? null : over.length === 0, over, near };
}
