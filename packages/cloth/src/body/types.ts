import type { Collider } from "../collider";
import type { MeasurementReading } from "./measurements";

/**
 * Contrato comum dos corpos da Prova. O manequim procedural e, depois, o
 * corpo realista (MakeHuman, CC0) entregam a mesma coisa: o simulador e a
 * tela não sabem qual estão usando.
 *
 * Coordenadas em mm, Y para cima, chão em y = 0, frente do corpo em +Z,
 * lado esquerdo do corpo em +X.
 */
export type BodyKind = "manequim" | "makehuman";

export type BodyPose = "em-pe" | "passo" | "sentada" | "braco-dobrado" | "bracos-abertos";
export const BODY_POSES: readonly BodyPose[] = ["em-pe", "passo", "sentada", "braco-dobrado", "bracos-abertos"];

/** Malha para desenhar: x, y, z por vértice e três índices por triângulo. */
export type BodyMesh = {
  positions: Float32Array;
  indices: Uint32Array;
  /**
   * Corpo vestido (Fase 10.4): 1 nos vértices cobertos pelo body neutro, 0 na pele. Só no corpo realista;
   * calculado no corpo em pé e aplicado pelo índice, então vale em qualquer pose e no movimento.
   */
  cover?: Uint8Array;
  /**
   * Posições para desenhar com o body (a pele coberta alisada e recolhida), mesma topologia. Só para a tela:
   * as contas (folga, apoio) usam `positions`, a pele de verdade.
   */
  display?: Float32Array;
};

/** Seção do tronco numa altura: meia largura (X), meia profundidade (Z) e centro em Z. */
export type TorsoSection = { y: number; halfWidth: number; halfDepth: number; centerZ: number };

/** Pontos de referência para posicionar as partes da roupa (Passo 4). */
export type BodyLandmarks = {
  crotch: TorsoSection;
  hip: TorsoSection;
  waist: TorsoSection;
  /** Ponto mais saliente da barriga (só no corpo de gestante). */
  belly?: TorsoSection;
  bust: TorsoSection;
  shoulder: TorsoSection;
  neck: TorsoSection;
  /** Ponta dos ombros (esquerda +X, direita −X). */
  shoulderPoints: { left: Vec; right: Vec };
  /**
   * Eixo de cada perna, de cima para baixo (articulação do quadril, joelho,
   * tornozelo), com o raio nesse ponto: é onde a calça se enrola abaixo do gancho.
   */
  legs: { left: LegSample[]; right: LegSample[] };
  /**
   * Eixo de cada braço, de cima para baixo (articulação do ombro, cotovelo,
   * punho), com o raio nesse ponto: é onde a manga se enrola. Esquerdo = +X.
   */
  arms: { left: LegSample[]; right: LegSample[] };
  /** Alto da cabeça (mm), quando o corpo sabe (o corpo realista); o movimento usa para achar o ponto mais baixo ao deitar. */
  headTop?: number;
};

/** Um ponto do eixo da perna e o raio dela ali, em mm. */
export type LegSample = Vec & { r: number };

type Vec = { x: number; y: number; z: number };

/** Medida pedida × medida obtida no corpo, em mm. */
export type BodyFit = {
  reading: MeasurementReading;
  obtained: { busto: number; cintura: number; quadril: number; altura: number };
};

/** Os vértices da malha que seguem a cabeça: o índice, quanto vão com o pescoço (a cabeça inclusive) e quanto só com a cabeça. */
export type HeadFollow = { vertices: Uint32Array; neck: Float32Array; head: Float32Array };

export type Body = {
  kind: BodyKind;
  /** A pose com nome, ou "movimento" quando o corpo foi montado por ângulos. */
  pose: BodyPose | "movimento";
  mesh: BodyMesh;
  collider: Collider;
  fit: BodyFit;
  landmarks: BodyLandmarks;
  /**
   * Pontos da superfície (centro e raio), já na pose: o movimento acha por eles
   * o ponto mais baixo depois de girar o corpo (deitar). Sem eles, saem das
   * seções e das articulações (o manequim).
   */
  support?: readonly { p: Vec; r: number }[];
  /**
   * O tronco como pele que anda: leva um ponto da pose ao corpo reto e de volta. Entre duas poses, é o que diz
   * quanto a pele do tronco andou ali (`boneStep`), com a coluna girando. Sem ele, o tronco anda com o osso.
   */
  trunk?: {
    /** A coluna está dobrada nesta pose. */
    bent: boolean;
    toRest(p: Vec): Vec;
    toPosed(p: Vec): Vec;
  };
  /** Os pés quando o movimento os guia: o tornozelo, o calcanhar, a planta da frente e a ponta. A pele gira com eles (`boneStep`). */
  feet?: readonly { ankle: Vec; heel: Vec; ball: Vec; tip: Vec }[];
  /**
   * Para a cabeça olhar em volta só no desenho (a simulação não a gira): onde o pescoço e a cabeça dobram nesta
   * pose, e quanto cada vértice da malha segue cada um. Só o corpo realista.
   */
  head?: { neck: Vec; head: Vec; follow(): HeadFollow };
};
