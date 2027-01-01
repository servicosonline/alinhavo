import * as THREE from "three";
import type { Decal, GarmentArt, GarmentTrim, Seat } from "@alinhavo/cloth";
import { artSheetSide } from "@/lib/prova/art-sheet";
import { frontmostLine, nearestLine } from "@/lib/prova/edges";
import { LOOK_STRIDES, turnHead, type HeadLook } from "@/lib/prova/look-around";
import { blendFrame, MOTION_DRAW_MS, motionBetween, type MotionMoment } from "@/lib/prova/motion";
import type { ProvaPart } from "@/lib/prova/protocol";
import type { RenderQuality } from "@/lib/prova/quality";
import { PROMO_SAMPLES } from "@/lib/prova/promo";
import { turntableAngle, turntablePosition } from "@/lib/prova/video";
import { HOLD_CLOTH_MM, sameWithin, STILL_CLOTH_MM } from "@/lib/prova/shot";
import { BODY_FRAME_MARGIN, frameDistance, type StudioSettings } from "@/lib/prova/studio";
import { DecalLayer } from "./decal-layer";
import { grainGridTexture } from "./grain-texture";
import { Dust } from "./dust";
import { jpegBlob, recordFrames } from "./promo-video";
import { ArtPainter, bodyMesh, disposeMesh, garmentGroups, garmentMesh, liftGarment, paintGarment, seatMesh, setGarmentQuality, Stage } from "./stage";

/**
 * Cena 3D da Prova de um tamanho: corpo, roupa, bordas clicáveis e capturas.
 * As posições chegam em mm (Y para cima); o palco (`Stage`) trabalha em metros.
 * Sem React: a página cria, alimenta e descarta.
 */
export class ProvaScene {
  private stage: Stage;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: Stage["controls"];
  private world: THREE.Group;
  private body: THREE.Mesh | null = null;
  private garment: THREE.Mesh | null = null;
  /** Acabamentos sobre a roupa (pesponto, zíper, etiqueta, bordado, pedraria). */
  private decals: DecalLayer | null = null;
  /** Posições da roupa como a simulação mandou (sem o afastamento visual). */
  private raw: Float32Array | null = null;
  /** Movimento tocando: os quadros, quando começou, quando foi desenhado e o último mostrado (na "leve"); e o corpo e a roupa parados, para voltar. */
  private motion: {
    garment: Float32Array;
    body: Float32Array;
    frames: number;
    fps: number;
    start: number;
    drawn: number;
    last: number;
    /** O quadro misturado que está na tela (reaproveitado). */
    blendGarment: Float32Array;
    blendBody: Float32Array;
    restBody: Float32Array | null;
    restGarment: Float32Array | null;
    look?: HeadLook;
  } | null = null;
  /** O banco da pose sentada ou do movimento "sentar". */
  private seat: THREE.Mesh | null = null;
  /** O banco da pose parada (voltando quando um movimento para). */
  private restSeat: Seat | null = null;
  private edgeLines: Uint32Array = new Uint32Array(0);
  private edgeOwner: Int32Array = new Int32Array(0);
  private selected: number | null = null;
  private highlight: THREE.Group | null = null;
  private pick: ((owner: number | null) => void) | null = null;
  private pointerStart: { x: number; y: number } | null = null;
  private raycaster = new THREE.Raycaster();
  /** Grade do fio (vista "Fio"), criada na primeira vez que aparece. */
  private grainTexture: THREE.Texture | null = null;
  private quality: RenderQuality = "alta";
  /** Roupas da malha atual e a cor do tecido (para refazer os materiais ao trocar a qualidade). */
  private readonly art: ArtPainter;
  private parts: readonly ProvaPart[] = [];
  private color = "#ffffff";
  /** Última pintura (para repintar depois de refazer os materiais). */
  private lastPaint: { colors: Float32Array | null; grain: boolean } = { colors: null, grain: false };
  /** Foto do tecido pedida (para ignorar uma carga que chegou atrasada). */
  private photoKey = "";
  /** "Só a peça": o corpo e o banco não são desenhados. */
  private garmentOnly = false;

  constructor(container: HTMLElement) {
    this.stage = new Stage(container, "Prova 3D: a roupa no manequim", { lockHorizontal: true });
    this.renderer = this.stage.renderer;
    this.scene = this.stage.scene;
    this.camera = this.stage.camera;
    this.controls = this.stage.controls;
    this.world = this.stage.world;
    this.stage.contactCasters = () => [this.body, this.garment, this.seat].filter((m) => m !== null);
    this.art = new ArtPainter(
      this.stage,
      () => this.garment,
      () => artSheetSide(this.quality, false),
    );

    // Clique (sem arrastar) escolhe a borda; arrastar continua girando a câmera.
    const canvas = this.renderer.domElement;
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointerup", this.onPointerUp);
  }

  private replace(old: THREE.Mesh | null, next: THREE.Mesh): THREE.Mesh {
    if (old) {
      this.world.remove(old);
      disposeMesh(old);
    }
    this.world.add(next);
    return next;
  }

  /** Volta a câmera ao enquadramento inicial (depois de mover com o dedo para o lado). */
  resetView() {
    if (this.garmentOnly && this.garment) this.frameGarment();
    else this.stage.resetView();
  }

  /** Estúdio da vista Tecido (fundo, luz e "só a peça"); null = luz neutra e o corpo à vista. */
  setStudio(settings: StudioSettings | null) {
    this.stage.setStudio(settings);
    const only = settings?.garmentOnly ?? false;
    if (only === this.garmentOnly) return;
    this.garmentOnly = only;
    this.showBody();
    this.resetView();
  }

  private showBody() {
    this.stage.touch();
    if (this.body) this.body.visible = !this.garmentOnly;
    if (this.seat) this.seat.visible = !this.garmentOnly;
  }

  /** O meio da roupa e a distância em que ela cabe inteira, em metros, de qualquer lado. */
  private garmentFrame(aspect: number) {
    if (!this.garment) return null;
    this.world.updateMatrixWorld();
    this.garment.geometry.computeBoundingBox();
    const box = this.garment.geometry.boundingBox!.clone().applyMatrix4(this.garment.matrixWorld);
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.x, size.z) / 2;
    return { look: box.getCenter(new THREE.Vector3()), distance: frameDistance(radius, size.y / 2, this.camera.fov, aspect) };
  }

  private frameGarment() {
    const frame = this.garmentFrame(this.camera.aspect);
    if (!frame) return;
    // Mantém o lado de onde se olha.
    const angle = Math.atan2(this.camera.position.x - this.controls.target.x, this.camera.position.z - this.controls.target.z);
    this.controls.target.copy(frame.look);
    this.camera.position.set(frame.look.x + Math.sin(angle) * frame.distance, frame.look.y + 0.12, frame.look.z + Math.cos(angle) * frame.distance);
    this.controls.update();
  }

  /** O corpo da cabeça ao chão, com a roupa e o banco, de qualquer lado: o pé cortado tirava a sombra dele da foto. */
  private bodyFrame(aspect: number) {
    const box = new THREE.Box3(new THREE.Vector3(), new THREE.Vector3());
    this.world.updateMatrixWorld();
    for (const mesh of [this.body, this.garment, this.seat]) {
      if (!mesh) continue;
      mesh.geometry.computeBoundingBox();
      box.union(mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld));
    }
    // A câmera gira em volta do eixo do corpo, não do meio da caixa.
    const radius = Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z, 0.2);
    const look = new THREE.Vector3(0, (box.min.y + box.max.y) / 2, 0);
    return { look, distance: frameDistance(radius, (box.max.y - box.min.y) / 2, this.camera.fov, aspect, BODY_FRAME_MARGIN), height: look.y + 0.2 };
  }

  /** Enquadramento das capturas e do vídeo: o corpo inteiro ou, em "só a peça", a roupa. */
  private shotFrame(aspect: number): { look: THREE.Vector3; distance: number; height: number } {
    if (!this.garmentOnly) return this.bodyFrame(aspect);
    const frame = this.garmentFrame(aspect);
    if (!frame) return { look: new THREE.Vector3(0, 0.95, 0), distance: 3.1, height: 1.15 };
    frame.look.x = 0;
    frame.look.z = 0;
    return { ...frame, height: frame.look.y + 0.12 };
  }

  private showSeat(seat: Seat | null) {
    this.stage.touch();
    if (this.seat) {
      this.world.remove(this.seat);
      disposeMesh(this.seat);
      this.seat = null;
    }
    if (seat) {
      this.seat = seatMesh(seat);
      this.seat.visible = !this.garmentOnly;
      this.world.add(this.seat);
    }
  }

  setBody(positions: Float32Array, indices: Uint32Array, seat: Seat | null = null, cover?: Uint8Array) {
    this.stopMotion(false);
    this.restSeat = seat;
    this.showSeat(seat);
    this.body = this.replace(this.body, bodyMesh(positions, indices, this.stage.skin, cover));
    this.showBody();
  }

  /**
   * Toca o movimento em volta (quadros da roupa e do corpo, mm, como o Worker
   * mandou). A roupa e o corpo voltam como estavam em `stopMotion`.
   */
  playMotion(m: { garment: Float32Array; body: Float32Array; frames: number; fps: number; seat: Seat | null; look?: HeadLook }) {
    this.stopMotion();
    if (m.frames < 1 || !this.garment) return;
    const bodyPos = this.body?.geometry.getAttribute("position") as THREE.BufferAttribute | undefined;
    this.motion = {
      ...m,
      start: performance.now(),
      drawn: -Infinity,
      last: -1,
      blendGarment: new Float32Array(m.garment.length / m.frames),
      blendBody: new Float32Array(m.body.length / m.frames),
      restBody: bodyPos ? Float32Array.from(bodyPos.array as Float32Array) : null,
      restGarment: this.raw ? Float32Array.from(this.raw) : null,
    };
    this.showSeat(m.seat);
    this.stage.animate = () => this.motionTick();
  }

  /**
   * Um quadro do movimento enquanto ele é preparado (mm, como o Worker mandou):
   * a roupa e o corpo vão para ele, sem tocar. O primeiro guarda a roupa e o
   * corpo parados, que voltam em `stopMotion` (ou quando o movimento pronto toca).
   */
  previewMotion(garment: Float32Array, body: Float32Array, seat?: Seat | null) {
    if (!this.garment) return;
    if (!this.motion) {
      const bodyPos = this.body?.geometry.getAttribute("position") as THREE.BufferAttribute | undefined;
      this.motion = {
        garment: new Float32Array(0),
        body: new Float32Array(0),
        frames: 0,
        fps: 0,
        start: 0,
        drawn: -Infinity,
        last: -1,
        blendGarment: new Float32Array(0),
        blendBody: new Float32Array(0),
        restBody: bodyPos ? Float32Array.from(bodyPos.array as Float32Array) : null,
        restGarment: this.raw ? Float32Array.from(this.raw) : null,
      };
    }
    if (seat !== undefined) this.showSeat(seat);
    this.updateGarment(garment);
    this.setBodyPositions(body);
  }

  /** Para o movimento. `restore`: a roupa e o corpo voltam a como estavam antes de tocar. */
  stopMotion(restore = true) {
    const m = this.motion;
    this.motion = null;
    this.stage.animate = null;
    this.showSeat(restore ? this.restSeat : null);
    if (!m || !restore) return;
    if (m.restBody) this.setBodyPositions(m.restBody);
    if (m.restGarment) this.updateGarment(m.restGarment);
  }

  /** Se um movimento está tocando. */
  get playingMotion() {
    return this.motion !== null;
  }

  private motionTick() {
    const m = this.motion;
    if (!m) return;
    const now = performance.now();
    const t = (now - m.start) / 1000;
    const moment = motionBetween(t, m.fps, m.frames);
    // Na "leve", os quadros como foram guardados: misturar dobra as contas por segundo.
    if (this.quality === "leve") {
      if (moment.from === m.last) return;
      moment.mix = 0;
    } else if (now - m.drawn < MOTION_DRAW_MS) return;
    m.drawn = now;
    m.last = moment.from;
    this.showMoment(moment, t);
  }

  /** A roupa e o corpo do movimento no mesmo momento; a cabeça olha em volta numa volta mais longa, pelo tempo `t` (s). */
  private showMoment(moment: MotionMoment, t: number) {
    const m = this.motion;
    if (!m) return;
    this.updateGarment(blendFrame(m.garment, m.frames, moment, m.blendGarment));
    const body = blendFrame(m.body, m.frames, moment, m.blendBody);
    if (m.look) turnHead(body, m.look, moment, (t * m.fps) / (m.frames * LOOK_STRIDES));
    this.setBodyPositions(body);
  }

  /** Novas posições do corpo, mesma topologia (o movimento). */
  private setBodyPositions(positions: Float32Array) {
    const attr = this.body?.geometry.getAttribute("position") as THREE.BufferAttribute | undefined;
    if (!this.body || !attr || attr.array.length !== positions.length) return;
    this.stage.touch();
    (attr.array as Float32Array).set(positions);
    attr.needsUpdate = true;
    this.body.geometry.computeVertexNormals();
    this.body.geometry.computeBoundingSphere();
  }

  /**
   * `uv`: lugar de cada vértice no tecido plano, em mm; `parts`: as roupas
   * (cada uma com o material do seu tecido); `art`: as estampas (`lib/prova/live-art.ts`).
   */
  setGarment(positions: Float32Array, indices: Uint32Array, color: string, decals: readonly Decal[], uv: Float32Array, parts: readonly ProvaPart[], trim: GarmentTrim, art: GarmentArt) {
    this.stopMotion(false);
    this.parts = parts;
    this.color = color;
    const first = !this.garment;
    const groups = garmentGroups(this.stage.fabrics, parts, indices.length / 3, color, this.quality);
    this.garment = this.replace(this.garment, garmentMesh(positions, indices, groups, uv, this.quality, trim));
    this.art.paint(art);
    if (this.decals) {
      this.world.remove(this.decals.group);
      this.decals.dispose();
    }
    this.decals = new DecalLayer(decals, () => this.stage.touch());
    this.world.add(this.decals.group);
    this.decals.update(this.garment);
    this.raw = positions;
    this.updateHighlight();
    if (first && this.garmentOnly) this.frameGarment();
  }

  /**
   * Cores por vértice (mapa de pressão ou folga, 3 floats por vértice); null
   * volta à cor do tecido. `grain` mostra a grade do fio no lugar das cores.
   */
  setMapColors(colors: Float32Array | null, fabricColor: string, grain = false) {
    const before = this.lastPaint;
    this.lastPaint = { colors, grain };
    // A lavagem repinta a cada mapa novo: a mesma cor não tira da tela a foto da cena parada.
    const same = before.colors && colors ? sameWithin(before.colors, colors, 0.002) : before.colors === colors;
    if (!same || before.grain !== grain || this.color !== fabricColor) this.stage.touch();
    if (!this.garment) return;
    this.color = fabricColor;
    if (grain && !this.grainTexture) this.grainTexture = grainGridTexture(this.renderer.capabilities.getMaxAnisotropy());
    paintGarment(this.garment, colors, fabricColor, grain ? this.grainTexture : null);
  }

  /** As estampas mudaram (a pessoa mexe nelas no molde): a roupa e a simulação ficam como estão. */
  setArt(art: GarmentArt) {
    this.art.update(art);
  }

  /** As estampas são da vista Tecido: nas de mapa a arte cobriria as cores. */
  setArtVisible(visible: boolean) {
    this.stage.fabrics.setArtVisible(visible);
    this.stage.touch();
  }

  /**
   * Qualidade do desenho: sombra e pixels no palco, materiais refeitos na
   * roupa (quem chama repinta a vista depois).
   */
  setQuality(quality: RenderQuality) {
    if (quality === this.quality) return;
    this.quality = quality;
    this.stage.setQuality(quality);
    this.rebuildMaterials();
    this.art.paint();
  }

  private rebuildMaterials() {
    this.stage.touch();
    if (!this.garment) return;
    const old = this.garment.material;
    const groups = garmentGroups(this.stage.fabrics, this.parts, this.garment.geometry.index!.count / 3, this.color, this.quality);
    this.garment.material = groups.map((g) => g.material);
    for (const m of Array.isArray(old) ? old : [old]) m.dispose();
    setGarmentQuality(this.garment, this.quality);
  }

  /**
   * Foto do tecido cadastrado no molde em prova: `cm` é a largura real que a
   * foto mostra (o UV da roupa está em mm de tecido, então ela se repete a cada
   * `cm` × 10 mm, no fio). null volta ao mesclado do preset.
   */
  setFabricPhoto(photo: { dataUrl: string; cm: number } | null) {
    const key = photo ? `${photo.cm}:${photo.dataUrl.length}:${photo.dataUrl.slice(-32)}` : "";
    if (key === this.photoKey) return;
    this.photoKey = key;
    const apply = (texture: THREE.Texture | null) => {
      this.stage.fabrics.setPhoto(texture);
      this.rebuildMaterials();
      if (this.garment) paintGarment(this.garment, this.lastPaint.colors, this.color, this.lastPaint.grain ? this.grainTexture : null);
    };
    if (!photo) return apply(null);
    new THREE.TextureLoader().load(photo.dataUrl, (texture) => {
      if (this.photoKey !== key) return texture.dispose();
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      const mm = Math.max(10, photo.cm * 10);
      texture.repeat.set(1 / mm, 1 / mm);
      texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      apply(texture);
    });
  }

  /** Novas posições da roupa (mesma topologia); o afastamento visual é o do `liftGarment`. */
  updateGarment(positions: Float32Array) {
    // Roupa assentada: os quadros que chegam são iguais ao que já está na tela. Só no estúdio, onde a foto espera por isso.
    if (this.raw && this.stage.awaitsStill && sameWithin(this.raw, positions, this.stage.holdsStill ? HOLD_CLOTH_MM : STILL_CLOTH_MM)) return;
    if (!this.garment || !liftGarment(this.garment, positions)) return;
    this.stage.touch();
    this.decals?.update(this.garment);
    this.raw = positions;
    this.updateHighlight();
  }

  /**
   * Imagem da roupa para a aprovação (JPEG, 900 × 1200 px). "atual" usa a
   * câmera como está; frente, costas e lado giram em volta do corpo (a
   * esquerda do corpo fica em +X). O destaque de borda não sai na imagem, e
   * a câmera e o tamanho da tela voltam como estavam.
   */
  /**
   * Vídeo 360°: a câmera dá uma volta em torno do corpo (começando de frente)
   * e o navegador grava a tela no tamanho do vídeo. O destaque de borda não
   * sai, os controles param e, no fim (ou num erro), câmera, tamanho e
   * controles voltam como estavam. `onProgress` recebe de 0 a 1.
   */
  recordTurntable(opts: {
    seconds: number;
    fps: number;
    width: number;
    height: number;
    bitrate: number;
    type: string;
    onProgress?: (fraction: number) => void;
  }): Promise<Blob> {
    const canvas = this.renderer.domElement;
    if (typeof MediaRecorder === "undefined" || typeof canvas.captureStream !== "function") {
      return Promise.reject(new Error("Este navegador não grava vídeo da tela."));
    }
    const camPos = this.camera.position.clone();
    const target = this.controls.target.clone();
    const highlightVisible = this.highlight?.visible ?? false;
    const endShot = this.stage.startShot();
    const restore = () => {
      endShot();
      this.stage.beforeRender = null;
      if (this.highlight) this.highlight.visible = highlightVisible;
      this.camera.position.copy(camPos);
      this.controls.target.copy(target);
      this.camera.lookAt(target);
      this.stage.releaseSize();
      this.controls.enabled = true;
      this.controls.update();
    };

    return new Promise<Blob>((resolve, reject) => {
      try {
        if (this.highlight) this.highlight.visible = false;
        this.controls.enabled = false;
        this.stage.holdSize(opts.width, opts.height);
        const { look, distance, height } = this.shotFrame(opts.width / opts.height);
        this.controls.target.copy(look);

        const recorder = new MediaRecorder(canvas.captureStream(opts.fps), { mimeType: opts.type, videoBitsPerSecond: opts.bitrate });
        const chunks: Blob[] = [];
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunks.push(e.data);
        };
        recorder.onstop = () => {
          restore();
          if (chunks.length === 0) reject(new Error("A gravação saiu vazia."));
          else resolve(new Blob(chunks, { type: opts.type.split(";")[0] }));
        };
        recorder.onerror = () => {
          restore();
          reject(new Error("A gravação falhou."));
        };
        let start = -1;
        this.stage.beforeRender = () => {
          const now = performance.now();
          if (start < 0) start = now;
          const t = (now - start) / 1000;
          const p = turntablePosition(turntableAngle(t, opts.seconds), distance, height);
          this.camera.position.set(p.x, p.y, p.z);
          this.camera.lookAt(look);
          opts.onProgress?.(Math.min(1, t / opts.seconds));
          if (t >= opts.seconds && recorder.state === "recording") {
            this.stage.beforeRender = null;
            // Um quadro a mais já desenhado na posição final antes de parar.
            requestAnimationFrame(() => recorder.stop());
          }
        };
        recorder.start(250);
      } catch (err) {
        restore();
        reject(err instanceof Error ? err : new Error("A gravação falhou."));
      }
    });
  }

  /**
   * Vídeo de divulgação: a mesma volta, calculada quadro a quadro com desfoque leve e poeira, e depois gravada com
   * o acabamento de cor (`promo-video.ts`). Nada disto passa pelas capturas nem pelo vídeo 360° da aprovação.
   */
  async recordPromo(opts: {
    seconds: number;
    fps: number;
    width: number;
    height: number;
    bitrate: number;
    type: string;
    signal: AbortSignal;
    onProgress: (fraction: number) => void;
  }): Promise<Blob> {
    const { camera, controls, stage } = this;
    const position = camera.position.clone();
    const target = controls.target.clone();
    const highlightVisible = this.highlight?.visible ?? false;
    const film = stage.film(PROMO_SAMPLES);
    const endShot = stage.startShot();
    const dust = new Dust();
    const frames: Blob[] = [];
    const total = Math.round(opts.seconds * opts.fps);
    // Tocar os quadros leva o tempo do vídeo; calcular, umas quatro vezes isso.
    const DRAWN = 0.8;
    try {
      if (this.highlight) this.highlight.visible = false;
      controls.enabled = false;
      stage.holdSize(opts.width, opts.height);
      const { look, distance, height } = this.shotFrame(opts.width / opts.height);
      controls.target.copy(look);
      this.scene.add(dust.points);
      for (let i = 0; i < total; i++) {
        film.frame((shutter) => {
          const t = (i + shutter) / opts.fps;
          const angle = turntableAngle(t, opts.seconds);
          const p = turntablePosition(angle, distance, height);
          camera.position.set(p.x, p.y, p.z);
          camera.lookAt(look);
          dust.update(t / opts.seconds, angle, opts.height);
          this.poseMotion(t);
        });
        // `toBlob` espera o navegador ficar à toa: levava mais de 1 s por quadro, contra 0,06 s assim.
        frames.push(jpegBlob(this.renderer.domElement));
        // A página respira entre os quadros: a barra anda e o Cancelar funciona.
        await new Promise((r) => setTimeout(r));
        opts.signal.throwIfAborted();
        opts.onProgress((DRAWN * (i + 1)) / total);
      }
    } finally {
      dust.points.removeFromParent();
      dust.dispose();
      film.end();
      endShot();
      if (this.highlight) this.highlight.visible = highlightVisible;
      camera.position.copy(position);
      controls.target.copy(target);
      camera.lookAt(target);
      stage.releaseSize();
      controls.enabled = true;
      controls.update();
    }
    return recordFrames(frames, { ...opts, onProgress: (f) => opts.onProgress(DRAWN + (1 - DRAWN) * f) });
  }

  /** O movimento que está tocando, no instante `t` (s), misturando os dois quadros guardados em volta. */
  private poseMotion(t: number) {
    const m = this.motion;
    if (!m || m.frames < 2) return;
    this.showMoment(motionBetween(t, m.fps, m.frames), t);
    m.last = -1;
  }

  capture(angle: "atual" | "frente" | "costas" | "lado"): string {
    const W = 900;
    const H = 1200;
    const camPos = this.camera.position.clone();
    const target = this.controls.target.clone();
    const aspect = this.camera.aspect;
    const size = this.renderer.getSize(new THREE.Vector2());
    const pixelRatio = this.renderer.getPixelRatio();
    const highlightVisible = this.highlight?.visible ?? false;
    const endShot = this.stage.startShot();
    try {
      if (this.highlight) this.highlight.visible = false;
      if (angle !== "atual") {
        const { look, distance: d, height } = this.shotFrame(W / H);
        this.controls.target.copy(look);
        if (angle === "frente") this.camera.position.set(0, height, d);
        else if (angle === "costas") this.camera.position.set(0, height, -d);
        else this.camera.position.set(d, height, 0);
        this.camera.lookAt(this.controls.target);
      }
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(W, H, false);
      this.camera.aspect = W / H;
      this.camera.updateProjectionMatrix();
      this.stage.renderShot();
      return this.renderer.domElement.toDataURL("image/jpeg", 0.85);
    } finally {
      endShot();
      if (this.highlight) this.highlight.visible = highlightVisible;
      this.camera.position.copy(camPos);
      this.controls.target.copy(target);
      this.camera.lookAt(target);
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(pixelRatio);
      this.renderer.setSize(size.x, size.y, false);
      this.controls.update();
    }
  }

  /** Bordas clicáveis (pares de vértices) e o segmento do molde de cada uma. Limpa a seleção. */
  setEdges(lines: Uint32Array, owner: Int32Array) {
    this.edgeLines = lines;
    this.edgeOwner = owner;
    this.setSelected(null);
  }

  /** Chamado com o índice do segmento escolhido (ou null, clique fora das bordas). */
  onPick(fn: ((owner: number | null) => void) | null) {
    this.pick = fn;
  }

  /** Destaca as bordas de um segmento do molde (as duas metades, se for peça dobrada). */
  setSelected(owner: number | null) {
    this.selected = owner;
    this.stage.touch();
    if (this.highlight) {
      this.world.remove(this.highlight);
      for (const child of this.highlight.children) {
        const obj = child as THREE.LineSegments | THREE.Points;
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
      this.highlight = null;
    }
    if (owner === null || !this.raw) return;
    const pairs: number[] = [];
    for (let i = 0; i < this.edgeOwner.length; i++) {
      if (this.edgeOwner[i] === owner) pairs.push(this.edgeLines[2 * i]!, this.edgeLines[2 * i + 1]!);
    }
    if (pairs.length === 0) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.raw.length), 3));
    geometry.setIndex(pairs);
    // Linha fina mais pontos grossos: a WebGL só desenha linha de 1 px.
    const color = 0xc2412d;
    const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color, depthTest: false }));
    const points = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({ color, size: 7, sizeAttenuation: false, depthTest: false }),
    );
    lines.renderOrder = points.renderOrder = 10;
    this.highlight = new THREE.Group();
    this.highlight.add(lines, points);
    this.world.add(this.highlight);
    this.updateHighlight();
  }

  private updateHighlight() {
    if (!this.highlight || !this.raw) return;
    const first = this.highlight.children[0] as THREE.LineSegments;
    const attr = first.geometry.getAttribute("position") as THREE.BufferAttribute;
    if (attr.array.length !== this.raw.length) return;
    (attr.array as Float32Array).set(this.raw);
    attr.needsUpdate = true;
    first.geometry.computeBoundingSphere();
  }

  private onPointerDown = (e: PointerEvent) => {
    this.pointerStart = { x: e.clientX, y: e.clientY };
  };

  private onPointerUp = (e: PointerEvent) => {
    const start = this.pointerStart;
    this.pointerStart = null;
    if (!start || !this.pick || this.stage.isFilming || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) return;
    this.pick(this.pickAt(e.clientX, e.clientY));
  };

  /** A borda sob o ponteiro: perto do ponto clicado no tecido ou, clicando fora dele, perto na tela. */
  private pickAt(clientX: number, clientY: number): number | null {
    const raw = this.raw;
    if (!raw || !this.garment || this.edgeLines.length === 0) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const bodyHit = this.body && !this.garmentOnly ? this.raycaster.intersectObject(this.body, false)[0] : undefined;
    const clothHit = this.raycaster.intersectObject(this.garment, false)[0];
    // Tecido atrás do corpo não está à vista: o clique foi no corpo.
    const hit = clothHit && (!bodyHit || clothHit.distance <= bodyHit.distance) ? clothHit : undefined;
    let line = -1;
    if (hit) {
      // Clique no tecido: só bordas perto dele na roupa (uma borda atrás pode estar perto na tela).
      const local = this.world.worldToLocal(hit.point.clone());
      line = nearestLine(raw, this.edgeLines, local, 60);
    } else {
      // Projeta as bordas na tela (em px) e procura a até 10 px do clique, a da frente primeiro.
      // Se o clique caiu no corpo, o que está atrás dele não conta (profundidade infinita).
      const hidden = bodyHit ? bodyHit.distance + 0.01 : Infinity;
      const screen = new Float32Array(raw.length);
      const depth = new Float32Array(raw.length / 3);
      const v = new THREE.Vector3();
      this.world.updateMatrixWorld();
      for (let i = 0; i < raw.length; i += 3) {
        v.set(raw[i]!, raw[i + 1]!, raw[i + 2]!).applyMatrix4(this.world.matrixWorld);
        const d = v.distanceTo(this.camera.position);
        depth[i / 3] = d > hidden ? Infinity : d;
        v.project(this.camera);
        screen[i] = ((v.x + 1) / 2) * rect.width;
        screen[i + 1] = ((1 - v.y) / 2) * rect.height;
      }
      line = frontmostLine(screen, depth, this.edgeLines, { x: clientX - rect.left, y: clientY - rect.top }, 10);
    }
    return line < 0 ? null : this.edgeOwner[line]!;
  }

  dispose() {
    this.art.dispose();
    this.stopMotion(false);
    this.showSeat(null);
    this.setSelected(null);
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.removeEventListener("pointerup", this.onPointerUp);
    disposeMesh(this.body);
    disposeMesh(this.garment);
    this.decals?.dispose();
    this.grainTexture?.dispose();
    this.stage.dispose();
  }
}
