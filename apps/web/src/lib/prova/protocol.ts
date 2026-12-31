import type { HeadLook } from "./look-around";
import type { BodyConditions, BodyKind, BodyMiss, BodyOverrides, BodyPose, BodySex, CrotchReading, Decal, EaseReading, FabricPreset, FabricTuning, GarmentArt, GarmentTrim, MapSummary, MotionId, Seat, SitReading, SolverId } from "@alinhavo/cloth";
import type { PatternDocument } from "@alinhavo/geometry";
import type { ProvaEdges } from "./edges";
import type { LookExtra } from "./look";

/**
 * Mensagens entre a tela da Prova e o Worker que simula. Só dados
 * serializáveis; posições vão em Float32Array transferido (sem cópia).
 */

/** Preset de tecido da Prova (a biblioteca do cloth). */
export type FabricId = FabricPreset;
export type PoseId = BodyPose;

export type ProvaSetup = {
  doc: PatternDocument;
  size: string;
  /** Medidas da tabela para o tamanho (nome → mm). */
  measurements: Record<string, number>;
  fabric: FabricId;
  /** Ajuste do tecido cadastrado (gramatura, espessura, elasticidade, caimento) sobre o preset do molde em prova. */
  fabricTuning?: FabricTuning;
  pose: PoseId;
  /** Medidas do corpo trocadas na tela, por cima da tabela (o manequim ajustado). */
  body?: BodyOverrides;
  /** Condições do corpo (membro cortado, gestante, salto). Gestante vale nos dois corpos; membro e salto, só no manequim. */
  conditions?: BodyConditions;
  /** Corpo: o manequim (padrão) ou o realista (MakeHuman, ajustado às medidas). */
  bodyKind?: BodyKind;
  /** Base do corpo realista (padrão: feminino). */
  sex?: BodySex;
  /** Camada do molde em prova no look (0, padrão, é a de dentro). */
  layer?: number;
  /** Outras roupas do look, cada uma com o seu tecido e a sua camada. */
  extras?: LookExtra[];
  /** Zíperes abertos do molde em prova (ids dos acabamentos): o trecho de cada um fica sem costurar. */
  openZippers?: string[];
};

/** Uma roupa na Prova: os vértices dela (início e quantidade, na numeração da simulação) e o tecido. */
export type ProvaPart = {
  name: string;
  /** O molde em prova (o que se ajusta); as outras são do look. */
  main: boolean;
  start: number;
  count: number;
  /** Triângulos dela (início e quantidade, na ordem do `indices` da roupa): cada roupa tem o material do seu tecido. */
  triStart: number;
  triCount: number;
  fabric: FabricId;
  /** Esticamento máximo do tecido desta roupa (fração), o vermelho do mapa de pressão. */
  fabricLimit: number;
  /** Espessura do tecido desta roupa, em mm (a da borda desenhada). */
  thickness: number;
};

export type ToWorker =
  | { type: "init"; setup: ProvaSetup }
  | { type: "play" }
  | { type: "pause" }
  /** Prepara o movimento a partir da roupa como está (assentada em pé). A simulação para enquanto isso. */
  | { type: "motion"; motion: MotionId }
  /** Para de preparar (o que já foi feito se perde). */
  | { type: "motion-stop" }
  /**
   * Acabamento (o botão Acabar): monta a roupa na malha fina e simula até
   * `FINISH_TIME` sem mandar quadro, só o andamento; no fim, `finish-ready`.
   * Roda num Worker só para ele (cancelar = encerrar o Worker).
   */
  | { type: "finish"; setup: ProvaSetup };

/** Andamento do Acabamento: tempo simulado de quanto, e quanto de relógio já passou (s). */
export type FinishProgressMessage = { type: "finish-progress"; time: number; total: number; elapsed: number };

/**
 * O Acabamento pronto: a roupa na malha fina, já assentada (o `garment.positions`
 * é a posição final), com tudo o que sai da malha (bordas, acabamentos, UV,
 * roupas) e os mapas. Mesma forma do `ready`, mais os mapas e quanto levou.
 */
export type FinishReadyMessage = Omit<ReadyMessage, "type"> & {
  type: "finish-ready";
  maps: ProvaMaps;
  /** Maior vão ainda aberto nas costuras no fim, em mm. */
  seamGap: number;
  /** Quanto o cálculo levou, em s (relógio do Worker). */
  seconds: number;
};

/**
 * Andamento do preparo do movimento, com o último quadro pronto (roupa e corpo,
 * mm, como no `motion-ready`): a cena mostra o movimento se formando enquanto
 * ele é preparado. `seat`: o banco do "sentar", no primeiro quadro.
 */
export type MotionProgressMessage = {
  type: "motion-progress";
  motion: MotionId;
  done: number;
  total: number;
  frame?: { garment: Float32Array; body: Float32Array };
  seat?: Seat | null;
};

/**
 * O movimento pronto para tocar: os quadros da roupa e do corpo, cada um num
 * bloco só (`frames` quadros seguidos, x, y, z por vértice, mm). O corpo tem a
 * mesma topologia do `ready`. `seat`: o banco do "sentar" (mm), para desenhar.
 */
export type MotionReadyMessage = {
  type: "motion-ready";
  motion: MotionId;
  fps: number;
  frames: number;
  garment: Float32Array;
  body: Float32Array;
  seat: Seat | null;
  /** O corpo olha em volta enquanto o movimento toca (`turnHead`): só no andar, no corpo realista e sem capuz. */
  look?: HeadLook;
};

export type ReadyMessage = {
  type: "ready";
  /** `cover`: o body neutro do corpo realista (1 = coberto), por vértice; sem ele, o corpo todo é pele. */
  body: { positions: Float32Array; indices: Uint32Array; cover?: Uint8Array };
  /** O banco quando a pose é "sentada" (mm), para desenhar; null nas outras poses. */
  seat?: Seat | null;
  /** `uv`: lugar de cada vértice no tecido plano, em mm (u na trama, v no fio; `garmentUv`). `trim`: emendas e bordas livres, só para o desenho (`garmentTrim`). */
  garment: { positions: Float32Array; indices: Uint32Array; uv: Float32Array; trim: GarmentTrim };
  /** Partes que ficaram de fora (sem posição na Prova). */
  skipped: string[];
  /** Medidas que o corpo estimou (não vieram da tabela). */
  estimated: string[];
  /** Voltas em que o corpo não chegou à medida pedida (corpo realista num plus grande). */
  misses: BodyMiss[];
  /** Esticamento máximo do tecido do molde em prova (fração), o vermelho do mapa de pressão. */
  fabricLimit: number;
  /** As roupas, na ordem da simulação: o molde em prova primeiro, depois as do look. */
  parts: ProvaPart[];
  /** Avisos do look (ex.: roupa sem o tamanho, que vestiu o base dela). */
  lookNotes: string[];
  /** Acabamentos com volume (pesponto, zíper, etiqueta, bordado, pedraria) presos à malha da roupa. */
  decals: Decal[];
  /** Estampas, que a tela imprime no tecido: as partes na malha e cada arte no tecido plano. */
  art: GarmentArt;
  /** Bordas do molde em prova ligadas aos segmentos do molde (para clicar e ajustar). */
  edges: ProvaEdges;
  /** Folga sentada e o veredito (Fase 12.14), pelo molde em prova; null fora da pose sentada. */
  sit: SitReading | null;
};

/** Mapas por vértice e resumo para a leitura em texto. */
export type ProvaMaps = {
  /** Esticamento por vértice (fração: 0,05 = 5%). */
  stretch: Float32Array;
  /** Folga até o corpo por vértice, em mm. */
  clearance: Float32Array;
  /** Resumo só do molde em prova (o look entra nas cores, não no texto). */
  summary: MapSummary;
  /**
   * Folga por região do molde em prova, em mm (volta da roupa no molde menos a
   * do corpo; `crossings` aponta para `ReadyMessage.edges.list`). Só em pé.
   */
  ease: EaseReading[];
  /** Gancho do molde em prova, em mm: comprimento contra o corpo e altura. Só em pé; null sem gancho. */
  crotch: CrotchReading | null;
};

export type FrameMessage = {
  type: "frame";
  positions: Float32Array;
  /** Tempo simulado, em s. */
  time: number;
  /** Maior vão ainda aberto nas costuras, em mm. */
  seamGap: number;
  /** A cada MAPS_EVERY quadros (calcular a folga custa mais que o quadro). */
  maps?: ProvaMaps;
};

/** De quantos em quantos quadros os mapas são recalculados. */
export const MAPS_EVERY = 6;

export type FromWorker =
  | ReadyMessage
  | FrameMessage
  | MotionProgressMessage
  | MotionReadyMessage
  | FinishProgressMessage
  | FinishReadyMessage
  /** `retry`: a falha foi do navegador, não do molde; tentar de novo pode resolver. */
  | { type: "error"; message: string; retry?: boolean };

/** Parâmetros da simulação da Prova (ver testes de place.test.ts no cloth). */
export const PROVA_MESH_SPACING = 30;
export const PROVA_ITERATIONS = 2;
/** Fase de costura (s): a gravidade só entra com as costuras fechadas (ver garments.test.ts no cloth). */
export const PROVA_SEWING_TIME = 2;

/**
 * Acabamento (Onda 2, decisão em `docs/13-medida-do-solver.md`): malha de 15 mm
 * e 8 iterações com o λ guardado (`xpbd-lambda`), que não endurece com as
 * iterações e dá o mesmo tecido em qualquer malha a partir de 15 mm. A Prévia
 * continua em PROVA_MESH_SPACING × PROVA_ITERATIONS com o `xpbd`.
 */
export const FINISH_MESH_SPACING = 15;
export const FINISH_ITERATIONS = 8;
/**
 * O Acabado trata o cós e as barras como bordas acabadas, mais firmes que o tecido solto
 * (`firm-edges.ts`; ligado em 30/12/2026, decisão do Paulo). Sem isso, a calça de jeans com elastano caía
 * até o chão no manequim. Supõe firme toda cintura solta, também a de elástico ou ribana, que o molde não diz.
 */
export const FIRM_EDGES: boolean = true;
/** Cós: até 2% de esticamento, em 4 cm. Barra: 2 vezes a flexão, o mínimo de duas camadas. */
export const FIRM_EDGE_VALUES = { waistMaxStretch: 0.02, waistWidthMm: 40, hemBend: 2 };
export const FINISH_SOLVER: SolverId = "xpbd-lambda";
/** Tempo simulado do Acabamento (s): a fase de costura e o assentamento. */
export const FINISH_TIME = 6;
