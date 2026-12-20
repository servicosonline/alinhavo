/**
 * Prova virtual no diário (Fase 10.3): a rodada feita na Prova 3D vira uma
 * entrada do diário do produto, com as capturas, a configuração da Prova e as
 * notas dos 6 critérios. Não conta no limite de 3 provas físicas e não serve
 * para lacrar (isso é do banco: tabela própria). Puro: sem React nem Supabase.
 */

import { EASE_REGION_PT, type BodyKind, type BodyPose, type BodySex, type CrotchReading, type EaseReading } from "@alinhavo/cloth";
import { formatCm } from "../units";
import { crotchNote, signedCm } from "./sit";
import { bodyKindName } from "./body-kind";
import { clothStateText, readClothState, type ClothState } from "./cloth-state";
import { POSE_NAME, heelName } from "./poses";
import { videoExtension } from "./video";

/** Até 4 capturas por rodada (as da Prova). */
export const VIRTUAL_FITTING_MAX_PHOTOS = 4;
export const VIRTUAL_FITTING_BUCKET = "provas-virtuais";
/** Vídeo 360° da rodada (Fase 10.5): bucket próprio, até 10 MB (`VIDEO_MAX_BYTES`). */
export const VIRTUAL_FITTING_VIDEO_BUCKET = "provas-virtuais-video";

/** Configuração da Prova guardada com a rodada (só para mostrar; textos já prontos). */
export type VirtualFittingSetup = {
  body: BodyKind;
  sex: BodySex;
  pose: BodyPose;
  /** Nome do tecido como a Prova mostrou. */
  fabric: string;
  /** Salto em mm (0 = descalço). */
  heel: number;
  /** Quantas medidas do corpo foram trocadas na tela (por cima da tabela). */
  changed: number;
  /** Alguma medida do corpo era estimativa (Fase 12.15); as rodadas antigas não dizem. */
  estimated?: boolean;
  /** Volta da barriga em mm (gestante). */
  belly?: number;
  /** Quantos membros com corte. */
  limbsCut?: number;
  /** Outras roupas do look por cima ou por baixo. */
  look?: number;
  /** Lavagem do jeans, pelo nome. */
  wash?: string;
  /** Peça antes ou depois de lavar (Fase 13.7); só com o encolhimento aplicado no molde. */
  cloth?: ClothState;
};

const POSES = Object.keys(POSE_NAME) as BodyPose[];
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const count = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.min(Math.round(v), max) : 0);

/** Lê a configuração gravada sem confiar nela: o que não reconhece vira o padrão ou some. */
export function readVirtualSetup(raw: unknown): VirtualFittingSetup {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const setup: VirtualFittingSetup = {
    body: o.body === "makehuman" ? "makehuman" : "manequim",
    sex: o.sex === "masculino" ? "masculino" : "feminino",
    pose: POSES.includes(o.pose as BodyPose) ? (o.pose as BodyPose) : "em-pe",
    fabric: text(o.fabric, 80) ?? "tecido não informado",
    heel: count(o.heel, 300),
    changed: count(o.changed, 15),
  };
  if (o.estimated === true) setup.estimated = true;
  const belly = count(o.belly, 3000);
  if (belly) setup.belly = belly;
  const limbs = count(o.limbsCut, 4);
  if (limbs) setup.limbsCut = limbs;
  const look = count(o.look, 10);
  if (look) setup.look = look;
  const wash = text(o.wash, 40);
  if (wash) setup.wash = wash;
  const cloth = readClothState(o.cloth);
  if (cloth) setup.cloth = cloth;
  return setup;
}

/** "Tamanho M · molde v4 · Realista feminino · Em pé · Linho · 2 medidas trocadas · …" */
export function virtualSetupText(setup: VirtualFittingSetup, size: string | null, version: number): string {
  const body = setup.body === "makehuman" ? `${bodyKindName(setup.body)} ${setup.sex}` : bodyKindName(setup.body);
  const parts = [size ? `Tamanho ${size}` : null, `molde v${version}`, body, POSE_NAME[setup.pose], setup.fabric];
  if (setup.cloth) parts.push(clothStateText(setup.cloth));
  if (setup.wash) parts.push(`lavagem ${setup.wash.toLowerCase()}`);
  if (setup.estimated) parts.push("corpo estimado");
  if (setup.changed) parts.push(setup.changed === 1 ? "1 medida trocada" : `${setup.changed} medidas trocadas`);
  if (setup.belly) parts.push(`gestante (barriga ${formatCm(setup.belly)} cm)`);
  if (setup.limbsCut) parts.push(setup.limbsCut === 1 ? "1 membro com corte" : `${setup.limbsCut} membros com corte`);
  if (setup.heel) parts.push(heelName(setup.heel).toLowerCase());
  if (setup.look) parts.push(setup.look === 1 ? "look com mais 1 roupa" : `look com mais ${setup.look} roupas`);
  return parts.filter(Boolean).join(" · ");
}

const SEGMENT = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PHOTO = new RegExp(`^(${SEGMENT})/(${SEGMENT})/[A-Za-z0-9_-]{1,64}\\.(jpg|png)$`);

/** Caminho válido de captura no bucket `provas-virtuais` deste produto (a mesma regra da política do banco). */
export function isVirtualFittingPhotoPath(path: string, orgId: string, productId: string): boolean {
  const m = PHOTO.exec(path);
  return !!m && m[1] === orgId && m[2] === productId;
}

/** Caminho do vídeo da rodada: `<org>/<produto>/<rodada>/video.mp4|webm` (o mesmo que o banco confere). */
export function virtualFittingVideoPath(orgId: string, productId: string, fittingId: string, type: string): string {
  return `${orgId}/${productId}/${fittingId}/video.${videoExtension(type)}`;
}

const VIDEO = new RegExp(`^(${SEGMENT})/(${SEGMENT})/(${SEGMENT})/video\\.(mp4|webm)$`);

/** Caminho válido do vídeo desta rodada no bucket `provas-virtuais-video`. */
export function isVirtualFittingVideoPath(path: string, orgId: string, productId: string, fittingId: string): boolean {
  const m = VIDEO.exec(path);
  return !!m && m[1] === orgId && m[2] === productId && m[3] === fittingId;
}

/** Caminho da captura nova: `<org>/<produto>/<id>.jpg|png`. */
export function virtualFittingPhotoPath(orgId: string, productId: string, id: string, png: boolean): string {
  return `${orgId}/${productId}/${id.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64)}.${png ? "png" : "jpg"}`;
}

/**
 * Nota de folga sugerida pela leitura da Prova (10.2): "Folga na Prova: Quadril +2,1 cm · Joelho +14,1 cm".
 * Até 300 caracteres (o limite da nota); sem leitura, vazia.
 */
export function easeNoteFrom(readings: readonly EaseReading[], crotch: CrotchReading | null = null): string {
  if (readings.length === 0) return "";
  const items = readings.map((r) =>
    r.below !== undefined
      ? `${EASE_REGION_PT[r.region]} assentou ${formatCm(Math.round(r.below))} cm abaixo da cintura`
      : `${EASE_REGION_PT[r.region]} ${signedCm(r.ease)} cm`,
  );
  if (crotch) items.push(crotchNote(crotch));
  let out = `Folga na Prova: ${items.join(" · ")}`;
  while (out.length > 300 && items.length > 1) {
    items.pop();
    out = `Folga na Prova: ${items.join(" · ")}`;
  }
  return out.slice(0, 300);
}
