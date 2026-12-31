/// <reference lib="webworker" />
import { crotchSegments, garmentAtSize, migratePattern, validatePattern, type FoldLine, type GarmentFinish, type PatternDocument, type Piece, type Seam } from "@alinhavo/geometry";
import {
  bodyMisses,
  createMannequin,
  createSimulation,
  FABRICS,
  tuneFabric,
  type Fabric,
  floorCollider,
  garmentArt,
  garmentDecals,
  garmentTrim,
  garmentUv,
  meshPiece,
  pieceHalf,
  placeGarment,
  onFootTriangles,
  summarizeMaps,
  vertexClearance,
  easeMask,
  easePlanes,
  easeReadings,
  crotchReading,
  crotchSeam,
  crotchSection,
  sitReading,
  type CrotchSeam,
  type CrotchSection,
  restPositions,
  type EasePlane,
  type EaseVertexMask,
  vertexStretch,
  createMotionRun,
  decodeMakeHuman,
  mannequinBuilder,
  motionClip,
  realisticBuilder,
  realisticModel,
  refineGarment,
  refinedVertexCount,
  seamLinks,
  buildRealistic,
  bodySeat,
  seatCollider,
  type Body,
  type BodyBuilder,
  type MakeHumanAsset,
  type Collider,
  type MotionId,
  type MotionFrame,
  type MotionRun,
  type PieceMesh,
  type RefinedGarment,
  type Simulation,
  type SolverId,
} from "@alinhavo/cloth";
import {
  FINISH_ITERATIONS,
  FINISH_MESH_SPACING,
  FINISH_SOLVER,
  FINISH_TIME,
  FIRM_EDGES,
  FIRM_EDGE_VALUES,
  MAPS_EVERY,
  PROVA_ITERATIONS,
  PROVA_MESH_SPACING,
  PROVA_SEWING_TIME,
  type FabricId,
  type FromWorker,
  type MotionReadyMessage,
  type ProvaMaps,
  type ProvaPart,
  type ProvaSetup,
  type ReadyMessage,
  type ToWorker,
} from "./protocol";
import { garmentFirmEdges } from "./firm-edges";
import { buildProvaEdges } from "./edges";
import { lookSize, prefixPieces } from "./look";
import { headIsFree, type HeadLook } from "./look-around";
import { MOTION_FPS, loopFrames, packFrames } from "./motion";
import { workerFailure } from "./worker-watch";

/**
 * Worker da Prova: monta corpo, malhas e simulação fora da tela e manda as
 * posições a cada quadro (e os mapas a cada MAPS_EVERY). O cálculo pesado
 * fica no navegador do usuário, nunca no servidor. Com look, as outras
 * roupas entram na mesma simulação, cada uma na sua camada e com o seu tecido;
 * o molde em prova vem primeiro (vértices e triângulos), para o resumo e as bordas.
 */

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = (msg: FromWorker, transfer: Transferable[] = []) => scope.postMessage(msg, transfer);

type Running = {
  sim: Simulation;
  /** A malha do desenho (`refineGarment`): tudo o que vai para a tela por vértice passa por ela. */
  drawn: RefinedGarment;
  /** Espessura do tecido de cada vértice da simulação. */
  vertexThickness: Float64Array;
  body: Collider;
  /** Espessura do tecido do molde em prova (desconta da folga até o corpo). */
  thickness: number;
  fabricLimit: number;
  restArea: Float64Array;
  /** Triângulos e vértices do molde em prova (os primeiros da simulação). */
  mainTriangles: number;
  mainVertices: number;
  /** Eixos das pernas em pé (a barra pousada no pé fica fora do resumo da pressão). */
  legs: Body["landmarks"]["legs"];
  frame: number;
  /** Medidas do corpo (o movimento monta o corpo de novo em cada pose, pelo montador). */
  table: Record<string, number>;
  builder: BodyBuilder;
  /** Os obstáculos de em pé (voltam depois do movimento). */
  colliders: Collider[];
  /** Folga por região (só em pé): planos no corpo, o que é cada vértice do molde em prova, o tecido plano e as bordas. */
  ease: { body: Body; planes: EasePlane[]; mask: EaseVertexMask; rest: Float64Array; edges: { lines: Uint32Array; owner: Int32Array; t: Float64Array; gancho: number[] } } | null;
  /** Gancho (só em pé, e só se o molde tem): a costura na malha e o corte do corpo no meio. */
  crotch: { body: Body; seam: CrotchSeam; section: CrotchSection } | null;
};

let current: Running | null = null;
let running = false;
let timer: ReturnType<typeof setTimeout> | null = null;

/** Lê e confere um molde; `who` entra na mensagem de erro. */
function readDoc(raw: PatternDocument, who: string): PatternDocument {
  const doc = migratePattern(raw);
  if (!doc) throw new Error(`${who}: o molde não pôde ser lido.`);
  const erros = validatePattern(doc);
  if (erros.length > 0) throw new Error(`${who}: corrija o molde antes de provar: ${erros[0]}`);
  return doc;
}

type Wear = {
  name: string;
  main: boolean;
  pieces: Piece[];
  seams: Seam[];
  finishes: GarmentFinish[];
  /** Linha da dobra das peças abertas: a malha sai simétrica por ela. */
  foldLine: Record<string, FoldLine>;
  fabric: FabricId;
  /** Física do tecido desta roupa (o preset, ajustado pelo cadastro no molde em prova). */
  physics: Fabric;
  layer: number;
};

/** O arquivo do corpo realista, lido uma vez e só quando pedido (~600 KB, num pedaço à parte do Worker). */
let makehuman: Promise<MakeHumanAsset> | null = null;
function loadMakeHuman(): Promise<MakeHumanAsset> {
  makehuman ??= import("@alinhavo/cloth/makehuman-data").then((m) => decodeMakeHuman(m.MAKEHUMAN_DATA));
  return makehuman;
}

/** O corpo da Prova e o montador do movimento: o manequim ou o realista. */
async function makeBody(setup: ProvaSetup): Promise<{ body: Body; builder: BodyBuilder; notes: string[] }> {
  if (setup.bodyKind !== "makehuman") {
    return {
      body: createMannequin(setup.measurements, setup.pose, setup.body, setup.conditions),
      builder: mannequinBuilder(setup.measurements, setup.body ?? {}, setup.conditions ?? {}),
      notes: [],
    };
  }
  const c = setup.conditions ?? {};
  // Gestante, membro cortado e salto valem no realista.
  const model = realisticModel(await loadMakeHuman(), setup.measurements, setup.body ?? {}, setup.sex ?? "feminino", c);
  return {
    body: buildRealistic(model, setup.pose).body,
    builder: realisticBuilder(model),
    notes: [],
  };
}

/** Malha e resolvedor: os da Prévia (ao vivo) ou os do Acabamento. */
type Grade = { spacing: number; iterations: number; solver?: SolverId };
const PREVIEW: Grade = { spacing: PROVA_MESH_SPACING, iterations: PROVA_ITERATIONS };
const FINISH: Grade = { spacing: FINISH_MESH_SPACING, iterations: FINISH_ITERATIONS, solver: FINISH_SOLVER };

/** Monta corpo, malhas e simulação; devolve a simulação e o "pronto" para a tela (null se outro "init" chegou antes). */
async function build(setup: ProvaSetup, fresh: () => boolean, grade: Grade): Promise<{ run: Running; ready: ReadyMessage } | null> {
  const doc = readDoc(setup.doc, "Molde");
  if (!doc.sizes.includes(setup.size)) throw new Error(`O tamanho ${setup.size} não está na grade.`);

  const made = await makeBody(setup);
  if (!fresh()) return null;
  const body = made.body;
  const lookNotes: string[] = [...made.notes];
  const main = garmentAtSize(doc, setup.size);
  const open = new Set(setup.openZippers ?? []);
  const wears: Wear[] = [
    {
      name: "Molde em prova",
      main: true,
      pieces: main.pieces,
      seams: main.seams,
      finishes: main.finishes,
      foldLine: main.foldLine,
      fabric: setup.fabric,
      physics: tuneFabric(FABRICS[setup.fabric], setup.fabricTuning),
      layer: setup.layer ?? 0,
    },
  ];
  (setup.extras ?? []).forEach((extra, k) => {
    // Partes renomeadas: duas roupas podem ter partes com o mesmo id.
    const other = prefixPieces(readDoc(extra.doc, extra.name), `look${k + 1}:`);
    const { size, fallback } = lookSize(other, setup.size);
    if (fallback) lookNotes.push(`${extra.name} não tem o tamanho ${setup.size}: vestiu o ${size}.`);
    const g = garmentAtSize(other, size);
    wears.push({ name: extra.name, main: false, pieces: g.pieces, seams: g.seams, finishes: g.finishes, foldLine: g.foldLine, fabric: extra.fabric, physics: FABRICS[extra.fabric], layer: extra.layer });
  });

  const skipped: string[] = [];
  const meshes: PieceMesh[] = [];
  const placed: { piece: Piece; wear: Wear }[] = [];
  const seams: Seam[] = [];
  /** Também as costuras com parte sem posição: essa borda não é barra. */
  const allSeams: Seam[] = [];
  const parts: ProvaPart[] = [];
  let vertex = 0;
  let triangle = 0;
  /** Vértices do molde em prova na simulação (os primeiros). */
  let mainVertices = 0;
  for (const wear of wears) {
    const inProva = wear.pieces.filter((p) => p.placement);
    for (const p of wear.pieces) if (!p.placement && !p.internal) skipped.push(wear.main ? p.name : `${p.name} (${wear.name})`);
    if (inProva.length === 0) {
      if (wear.main) throw new Error("Nenhuma parte tem posição na Prova. Escolha o lado do corpo em cada parte, no editor.");
      lookNotes.push(`${wear.name} ficou de fora: nenhuma parte tem posição na Prova.`);
      continue;
    }
    const ids = new Set(inProva.map((p) => p.id));
    allSeams.push(...wear.seams);
    seams.push(...wear.seams.filter((s) => ids.has(s.a.piece) && ids.has(s.b.piece)));
    const firstMesh = meshes.length;
    const drawnStart = parts.reduce((sum, p) => sum + p.count, 0);
    const triStart = triangle;
    for (const piece of inProva) {
      const mesh = meshPiece(piece, { spacing: grade.spacing, mirror: wear.foldLine[piece.id] });
      meshes.push(mesh);
      placed.push({ piece, wear });
      vertex += mesh.positions.length / 2;
      triangle += mesh.triangles.length / 3;
    }
    if (wear.main) mainVertices = vertex;
    // Na malha do desenho: cada triângulo da simulação vira quatro.
    const drawnCount = meshes.slice(firstMesh).reduce((sum, m) => sum + refinedVertexCount(m), 0);
    parts.push({ name: wear.name, main: wear.main, start: drawnStart, count: drawnCount, triStart: triStart * 4, triCount: (triangle - triStart) * 4, fabric: wear.fabric, fabricLimit: wear.physics.maxStretch, thickness: wear.physics.thickness });
  }

  // Zíper aberto: só o do molde em prova, nas peças que entraram na simulação.
  const simulated = new Set(placed.filter((p) => p.wear.main).map((p) => p.piece.id));
  const openings = main.openings.filter((o) => open.has(o.finishId) && simulated.has(o.piece));

  const initial = placeGarment(
    meshes.map((mesh, i) => ({ mesh, placement: placed[i]!.piece.placement!, half: pieceHalf(placed[i]!.piece), layer: placed[i]!.wear.layer })),
    body.landmarks,
    body.collider,
  );
  const fabric = wears[0]!.physics;
  const seat = setup.pose === "sentada" ? bodySeat(body) : null;
  const colliders = [body.collider, floorCollider(0), ...(seat ? [seatCollider(seat)] : [])];
  // Bordas acabadas (cós e barras firmes): só no Acabado e só no molde em prova.
  const firmEdges = FIRM_EDGES && grade === FINISH ? garmentFirmEdges(doc, main, FIRM_EDGE_VALUES).filter((e) => simulated.has(e.piece)) : [];
  const sim = createSimulation(
    meshes.map((mesh, i) => ({ mesh, initial: initial[i], fabric: placed[i]!.wear.physics, layer: placed[i]!.wear.layer })),
    { fabric, seams, openings, firmEdges, colliders, iterations: grade.iterations, solver: grade.solver, sewingTime: PROVA_SEWING_TIME },
  );

  const links = seamLinks(new Map(meshes.map((m) => [m.pieceId, m])), sim.pieceOffset, seams, openings);
  const drawn = refineGarment(meshes, sim.pieceOffset, links);
  const vertexThickness = new Float64Array(sim.vertexCount);
  meshes.forEach((mesh, i) => {
    const from = sim.pieceOffset.get(mesh.pieceId)!;
    vertexThickness.fill(placed[i]!.wear.physics.thickness, from, from + mesh.positions.length / 2);
  });

  // Área de cada triângulo no molde, na ordem da simulação (para o resumo).
  const restArea = new Float64Array(sim.triangles.length / 3);
  let k = 0;
  let mainTriangles = 0;
  meshes.forEach((mesh, i) => {
    for (const a of mesh.restArea) restArea[k++] = a;
    if (placed[i]!.wear.main) mainTriangles += mesh.restArea.length;
  });
  const mainMeshes = meshes.filter((_, i) => placed[i]!.wear.main);
  const edges = buildProvaEdges(mainMeshes, sim.pieceOffset, main);
  // As bordas do gancho, pela costura de cada parte de baixo com o próprio par (o gancho é medido pela costura
  // dele, Fase 10.5; o centro do cós e da pala entram, 13.14).
  const crotch = crotchSegments(doc);
  const gancho = edges.list.flatMap((e, i) => (crotch[e.piece]?.[e.segment] ? [i] : []));
  // Folga por região: em pé (um corte reto em outra pose pega coxa e quadril juntos).
  const ease =
    setup.pose === "em-pe"
      ? {
          body,
          planes: easePlanes(body),
          mask: easeMask(mainMeshes, placed.filter((p) => p.wear.main).map((p) => p.piece.placement)),
          rest: restPositions(mainMeshes),
          edges: { ...edges, gancho },
        }
      : null;
  // Gancho onde assentou: as mesmas bordas (a costura de uma parte com o próprio par).
  const seam =
    setup.pose === "em-pe"
      ? crotchSeam(mainMeshes, sim.pieceOffset, (id, segment) => {
          const from = main.origin[id]?.[segment];
          const piece = main.source[id];
          return !!from && !!piece && !!crotch[piece]?.[from.segment];
        })
      : null;
  // Folga sentada: a volta do molde, com a roupa posta no corpo em pé, contra a do corpo sentado.
  const standing = setup.pose === "sentada" ? (await makeBody({ ...setup, pose: "em-pe" })).body : null;
  if (!fresh()) return null;
  const sit = standing
    ? sitReading(
        standing,
        body,
        mainMeshes.map((mesh, i) => ({ mesh, placement: placed[i]!.piece.placement!, half: pieceHalf(placed[i]!.piece) })),
        fabric.maxStretch,
      )
    : null;

  const run: Running = {
    sim,
    drawn,
    vertexThickness,
    body: body.collider,
    thickness: fabric.thickness,
    fabricLimit: fabric.maxStretch,
    restArea,
    mainTriangles,
    mainVertices,
    legs: body.landmarks.legs,
    frame: 0,
    table: setup.measurements,
    builder: made.builder,
    colliders,
    ease,
    crotch: seam ? { body, seam, section: crotchSection(body) } : null,
  };

  const finishes = wears.flatMap((w) => w.finishes);
  const ready: ReadyMessage = {
    type: "ready",
    // Com o body (corpo realista), as posições de desenho e o que ele cobre.
    body: { positions: body.mesh.display ?? body.mesh.positions, indices: body.mesh.indices, ...(body.mesh.cover ? { cover: body.mesh.cover } : {}) },
    seat,
    garment: {
      positions: drawnPositions(run),
      indices: drawn.triangles,
      uv: garmentUv(drawn.meshes, drawn.pieceOffset, drawn.vertexCount),
      trim: garmentTrim(
        drawn.meshes.map((mesh, i) => ({ mesh, piece: placed[i]!.piece })),
        drawn.pieceOffset,
        drawn.vertexCount,
        allSeams,
        openings,
      ),
    },
    skipped,
    estimated: body.fit.reading.estimated,
    misses: bodyMisses(body.fit.reading.values, body.fit.obtained),
    fabricLimit: fabric.maxStretch,
    parts,
    lookNotes,
    // As mesmas bordas, na malha do desenho (a folga usa as da simulação).
    edges: buildProvaEdges(
      drawn.meshes.filter((_, i) => placed[i]!.wear.main),
      drawn.pieceOffset,
      main,
    ),
    sit,
    // Acabamentos de todas as roupas, presos à malha (a cena os move com o tecido), e as estampas (a cena as imprime nele).
    decals: garmentDecals(finishes, drawn.meshes, drawn.pieceOffset),
    art: garmentArt(finishes, drawn.meshes, drawn.pieceOffset),
  };
  return { run, ready };
}

/** Posições da roupa para a tela: a malha do desenho, fora do corpo (o de em pé ou o do quadro do movimento). */
function drawnPositions(r: Running, body: Collider = r.body): Float32Array {
  return r.drawn.positions(r.sim.positions, body, r.vertexThickness);
}

/** Prévia: monta e manda o "pronto"; o Play vem da tela. */
async function init(setup: ProvaSetup, fresh: () => boolean) {
  const built = await build(setup, fresh, PREVIEW);
  if (!built) return;
  current = built.run;
  post(built.ready);
}

/**
 * Acabamento: monta na malha fina e simula até FINISH_TIME, um quadro por
 * vez (o Worker continua ouvindo), mandando só o andamento. No fim, a roupa
 * assentada com os mapas, num "pronto" do Acabamento.
 */
async function finish(setup: ProvaSetup) {
  const started = performance.now();
  const built = await build(setup, () => true, FINISH);
  if (!built) return;
  const r = built.run;
  const total = FINISH_TIME;
  const frame = () => {
    // Um quadro por vez (centenas de ms na malha fina): entre eles o Worker ainda ouve.
    r.sim.step();
    post({ type: "finish-progress", time: r.sim.time, total, elapsed: (performance.now() - started) / 1000 });
    if (r.sim.time < total - 1e-9) {
      setTimeout(frame, 0);
      return;
    }
    const m = maps(r);
    const positions = drawnPositions(r);
    const { type: _ready, ...rest } = built.ready;
    void _ready;
    post(
      {
        ...rest,
        type: "finish-ready",
        garment: { ...rest.garment, positions },
        maps: m,
        seamGap: r.sim.seamGap(),
        seconds: (performance.now() - started) / 1000,
      },
      [positions.buffer, m.stretch.buffer, m.clearance.buffer],
    );
  };
  frame();
}

function maps(r: Running): ProvaMaps {
  const triStretch = r.sim.triangleStretch();
  const stretch = vertexStretch(r.sim.triangles, triStretch, r.sim.vertexCount);
  // Folga só até o corpo (o chão não conta).
  const clearance = vertexClearance(r.sim.positions, [r.body], r.thickness);
  return {
    stretch: r.drawn.values(stretch),
    clearance: r.drawn.values(clearance),
    // Resumo do molde em prova: os primeiros triângulos e vértices da simulação.
    summary: summarizeMaps(
      triStretch.subarray(0, r.mainTriangles),
      r.restArea.subarray(0, r.mainTriangles),
      clearance.subarray(0, r.mainVertices),
      r.fabricLimit,
      undefined,
      onFootTriangles(r.sim.positions, r.sim.triangles, r.restArea, r.mainTriangles, r.legs),
    ),
    ease: r.ease ? easeReadings(r.ease.planes, r.ease.body, r.sim.positions, r.sim.triangles, r.mainTriangles, r.ease.rest, r.ease.mask, r.ease.edges) : [],
    crotch: r.crotch ? crotchReading(r.crotch.seam, r.crotch.section, r.crotch.body, r.sim.positions) : null,
  };
}

function tick() {
  timer = null;
  const r = current;
  if (!running || !r) return;
  r.sim.step();
  const withMaps = r.frame % MAPS_EVERY === 0 ? maps(r) : undefined;
  r.frame++;
  post({ type: "frame", positions: drawnPositions(r), time: r.sim.time, seamGap: r.sim.seamGap(), maps: withMaps });
  timer = setTimeout(tick, 0);
}

/** Preparo do movimento em andamento (um quadro por vez, para "parar" chegar no meio). */
let motionJob: { run: MotionRun; motion: MotionId; garment: Float32Array[]; body: Float32Array[]; heads: MotionFrame["head"][] } | null = null;

function stopMotion() {
  if (!motionJob) return;
  motionJob = null;
  if (timer) clearTimeout(timer);
  timer = null;
  // A roupa volta ao corpo em pé, parado.
  if (current) current.sim.setColliders(current.colliders, Infinity);
}

function motionTick() {
  timer = null;
  const job = motionJob;
  if (!job || !current) return;
  const frame = job.run.next();
  if (frame) {
    const body = frame.body.display ?? frame.body.positions;
    const garment = drawnPositions(current, frame.collider);
    job.garment.push(garment);
    job.body.push(body);
    job.heads.push(frame.head);
    // O quadro vai copiado (sem transferir): o bloco final ainda é montado com ele.
    post({
      type: "motion-progress",
      motion: job.motion,
      done: job.garment.length,
      total: job.run.frameCount,
      frame: { garment, body },
      ...(job.garment.length === 1 ? { seat: job.run.seat } : {}),
    });
    timer = setTimeout(motionTick, 0);
    return;
  }
  // Com trecho de looping (andar), só a passada que toca em volta vai para a tela.
  const played = loopFrames(job.garment, job.body, job.run.clip.loop, MOTION_FPS);
  const garment = packFrames(played.garment);
  const body = packFrames(played.body);
  const ready: MotionReadyMessage = { type: "motion-ready", motion: job.motion, fps: MOTION_FPS, frames: played.garment.length, garment, body, seat: job.run.seat };
  const look = headLook(job, played.garment);
  if (look) ready.look = look;
  motionJob = null;
  // O movimento termina em pé: a roupa continua no corpo parado.
  current.sim.setColliders(current.colliders, Infinity);
  post(ready, [garment.buffer, body.buffer]);
}

/** O que a cena precisa para a cabeça olhar em volta no trecho que toca; sem isso (outro clipe, manequim, capuz), nada. */
function headLook(job: NonNullable<typeof motionJob>, garment: readonly Float32Array[]): HeadLook | undefined {
  const { loop, look } = job.run.clip;
  if (!look || !loop) return undefined;
  const start = Math.round(loop.from * MOTION_FPS);
  const heads = garment.map((_, i) => job.heads[start + i]);
  const first = heads[0];
  if (!first || heads.some((h) => !h) || !headIsFree(garment[0]!, first.head.y)) return undefined;
  return { ...first.follow(), joints: Float32Array.from(heads.flatMap((h) => [h!.neck, h!.head].flatMap((p) => [p.x, p.y, p.z]))) };
}

function startMotion(motion: MotionId) {
  const r = current;
  if (!r) throw new Error("Monte a Prova antes do movimento.");
  stopMotion();
  running = false;
  if (timer) clearTimeout(timer);
  timer = null;
  const run = createMotionRun(r.sim, {
    clip: motionClip(motion),
    table: r.table,
    builder: r.builder,
    fixed: [floorCollider(0)],
    fps: MOTION_FPS,
  });
  motionJob = { run, motion, garment: [], body: [], heads: [] };
  motionTick();
}

/** Cada "init" ganha um número: um corpo realista que termina de carregar depois de outro "init" é descartado. */
let initSeq = 0;

const fail = (err: unknown) => {
  running = false;
  post({ type: "error", ...workerFailure(err) });
};

scope.onmessage = (e: MessageEvent<ToWorker>) => {
  const msg = e.data;
  try {
    if (msg.type === "init") {
      motionJob = null;
      running = false;
      if (timer) clearTimeout(timer);
      timer = null;
      current = null;
      const seq = ++initSeq;
      init(msg.setup, () => seq === initSeq).catch(fail);
    } else if (msg.type === "play") {
      if (!current || running || motionJob) return;
      running = true;
      tick();
    } else if (msg.type === "pause") {
      running = false;
    } else if (msg.type === "motion") {
      startMotion(msg.motion);
    } else if (msg.type === "motion-stop") {
      stopMotion();
    } else if (msg.type === "finish") {
      finish(msg.setup).catch(fail);
    }
  } catch (err) {
    fail(err);
  }
};
