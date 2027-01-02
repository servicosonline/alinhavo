import * as THREE from "three";
import type { GarmentArt, GarmentTrim, Seat } from "@alinhavo/cloth";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { ART_NONE, artLayout, artUv, type ArtLayout } from "@/lib/prova/art-sheet";
import { clampLook } from "@/lib/prova/camera";
import { hexToLinearRgb } from "@/lib/prova/colors";
import { BACKING_MM, buildRim, RIM_ROWS, rimThickness, rimUv, seamStrength, updateRim, weld, weldScratch, type Rim, type WeldScratch } from "@/lib/prova/garment-edges";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { ProvaPart } from "@/lib/prova/protocol";
import type { RenderQuality } from "@/lib/prova/quality";
import { foldOcclusion, heatherOffsets, orientOutward, pieceComponents, vertexAdjacency, type Adjacency } from "@/lib/prova/shading";
import { AMBIENT_SAMPLES, KEY_LIGHT_RADIUS, SHOT_SAMPLES, shotSamples, STILL_DELAY_MS, STILL_TOLERANCE, TOP_LIGHT_RADIUS } from "@/lib/prova/shot";
import { shutterTimes } from "@/lib/prova/promo";
import { coverRepeat, shownWrinkles, type StudioSettings } from "@/lib/prova/studio";
import { ContactShadow } from "./contact-shadow";
import { Backdrop, studioEnvironment } from "./studio-light";
import { clearBackdrop, StudioShot } from "./studio-shot";
import { DomeLight } from "./dome-light";
import { patchBodyShader, patchSkinShader, SKIN } from "./body-shader";
import { EYE_VERTICES, eyeDirections, eyeTriangles, placeEyes, REALISTIC_VERTICES } from "@/lib/prova/eyes";
import { shownSkin } from "@/lib/prova/skin";
import { ensurePores, EYE_DIRECTION, patchRealSkin, setSkinTone, SKIN_REST, skinUniforms, type SkinUniforms } from "./skin-shader";
import { paintArtSheet, type ArtSheet } from "./art-sheet";
import { BackLight } from "./back-light";
import { FabricLibrary, setArtSheet, setSheenColor, setTrimMap, trimTexture, WEAVE_MAP_KEY } from "./fabric-materials";
import { ART_UV, CLOTH_UV, FOLD_SHADE, TRIM_UV } from "./fabric-shader";

/** Quanto a roupa é desenhada para fora da superfície dela, em mm (só visual). */
const GARMENT_LIFT = 4;

/** Força da luz de ambiente (reflexo da sala); o resto vem da luz principal. */
const ENVIRONMENT_INTENSITY = 0.4;

/** Luzes do estúdio (`setStudio`): valores de olho, como os do tecido. */
const STUDIO_KEY = 2.5;
const STUDIO_RIM = 1.1;
const STUDIO_TOP = 0.4;
const STUDIO_ENVIRONMENT = 0.45;
/** Altura da luz de cima do estúdio, em metros. */
const STUDIO_TOP_HEIGHT = 3.5;
/** Altura da luz principal do estúdio, em graus acima do horizonte. */
const STUDIO_KEY_HEIGHT = 32;

/**
 * Raio do chão do estúdio, em metros. Ele só mostra a sombra, então pode passar muito da roupa: a sombra de
 * um corpo de 1,9 m, com a luz a 32°, chega a 3 m dos pés. No chão de sempre (0,9 m) ela saía cortada.
 */
const STUDIO_FLOOR = 4;

/** Folga da caixa de sombra da luz principal além do chão, em metros. */
const SHADOW_MARGIN = 0.4;

/**
 * Afastamento de quem recebe a sombra, ao longo da normal, em metros (a cena
 * tem escala 0,001: 0,003 = 3 mm). O mapa de 2048 px cobre ~2,6 m (1,3 mm por
 * pixel) e o filtro borra ~5 mm: 3 mm são ~2 pixels, o bastante contra o
 * salpicado. Os 12 mm de antes descolavam a sombra do pé do chão (o corpo
 * parecia flutuar).
 */
const SHADOW_NORMAL_BIAS = 0.003;

/** Até onde o mesclado de cada parte é deslocado (mm): um ladrilho inteiro do maior mesclado. */
const HEATHER_SPAN_MM = 600;

/**
 * Palco das cenas da Prova (um tamanho e grade inteira): renderer, luz, chão,
 * câmera com órbita e o laço de desenho. Os dados chegam em mm (Y para cima);
 * a cena trabalha em metros, então `world` tem escala 0,001.
 */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.05, 50);
  readonly controls: OrbitControls;
  readonly world = new THREE.Group();
  /** O que tapa a luz de trás antes do tecido fino. */
  private backLight = new BackLight();
  /** A pele e os olhos do corpo realista, só na vista Tecido em "alta" (`patchSkinShader`, `patchRealSkin`). */
  readonly skin = skinUniforms();
  /** Materiais de tecido (texturas da trama divididas pelas malhas deste palco). */
  readonly fabrics: FabricLibrary;
  private quality: RenderQuality = "alta";
  private floor: THREE.Mesh;
  /** Raios do chão liso (`setFloor`), que o estúdio troca pelo dele. */
  private floorRadius = { x: 1, z: 1 };
  private key: THREE.DirectionalLight;
  private rim: THREE.DirectionalLight;
  /** Luz de cima do estúdio: assenta os pés no chão com uma sombra logo embaixo. */
  private top: THREE.DirectionalLight;
  private plainFloor: THREE.Material;
  /** O estúdio ligado (null = luz neutra e fundo liso, das vistas de mapa e da grade). */
  private studio: StudioSettings | null = null;
  /** Tirando captura ou gravando vídeo: as rugas só entram se a pessoa pediu. */
  private shooting = false;
  private studioEnv: THREE.Texture | null = null;
  /** A parede e o chão do estúdio (`scene.background`). */
  private backdrop: Backdrop | null = null;
  private studioFloor: THREE.ShadowMaterial | null = null;
  /** Sombra de contato no chão, só no estúdio e em "alta". */
  private contact: ContactShadow | null = null;
  /** Luz da cúpula: escurece os cantos (cintura, barra, axila) nas fotos e na cena parada. */
  private dome: DomeLight | null = null;
  /** A foto se formando na cena parada; `reveal` = quanto dela já cobre a tela. */
  private still: { shot: StudioShot; backdrop: THREE.DataTexture; step: number; reveal: number } | null = null;
  /** A foto já cobre a tela inteira: nada a desenhar até a cena mudar. */
  private rested = false;
  /** Desde quando a cena não muda, e a câmera de então. */
  private since = 0;
  private stillView = { position: new THREE.Vector3(Infinity), target: new THREE.Vector3() };
  /** Quem encosta no chão (o corpo, a roupa e o banco à vista): faz a sombra de contato e a dos cantos no estúdio. */
  contactCasters: () => THREE.Mesh[] = () => [];
  private environment: THREE.Texture;
  private frame = 0;
  /** O vídeo de divulgação está sendo calculado (`film`): quem desenha é ele, não o laço. */
  private filming = false;
  /** O tamanho do desenho está preso (`holdSize`). */
  private held = false;
  private resize: ResizeObserver;
  private home = { position: new THREE.Vector3(), target: new THREE.Vector3() };

  constructor(
    private container: HTMLElement,
    ariaLabel: string,
    /** Botão do meio move só para cima e para baixo (o corpo fica no centro). Sem isso, também para o lado (grade). */
    options: { lockHorizontal?: boolean } = {},
  ) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0xf6f1e7);
    // Tone mapping "PBR Neutral" (Khronos): feito para foto de produto, quase
    // não muda a cor do tecido (o AgX e o ACES desbotam ou puxam o matiz).
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.setAttribute("role", "img");
    this.renderer.domElement.setAttribute("aria-label", ariaLabel);
    this.renderer.domElement.style.display = "block";
    container.appendChild(this.renderer.domElement);
    this.fabrics = new FabricLibrary(this.renderer.capabilities.getMaxAnisotropy(), this.backLight.uniforms);

    this.world.scale.setScalar(0.001);
    this.scene.add(this.world);

    // Luz de estúdio: ambiente refletido de uma sala clara (RoomEnvironment,
    // do próprio three, sem arquivo), luz principal com sombra e contraluz.
    this.environment = roomEnvironment(this.renderer);
    // Escutado depois do three, que já refez o que é dele quando este roda.
    this.renderer.domElement.addEventListener("webglcontextrestored", this.restore);

    this.key = new THREE.DirectionalLight(0xfff6ea);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = SHADOW_NORMAL_BIAS;
    this.key.shadow.radius = 4;
    this.key.shadow.camera.near = 0.5;
    this.key.shadow.camera.far = 9;
    this.scene.add(this.key);
    this.scene.add(this.key.target);
    this.rim = new THREE.DirectionalLight(0xffffff, 0.8);
    this.scene.add(this.rim);
    this.top = new THREE.DirectionalLight(0xffffff, STUDIO_TOP);
    this.top.position.set(0, STUDIO_TOP_HEIGHT, 0);
    this.top.shadow.mapSize.set(1024, 1024);
    this.top.shadow.bias = -0.0004;
    this.top.shadow.normalBias = SHADOW_NORMAL_BIAS;
    this.top.shadow.radius = 8;
    this.top.shadow.camera.near = 0.5;
    this.top.shadow.camera.far = 5;
    Object.assign(this.top.shadow.camera, { left: -1.2, right: 1.2, top: 1.2, bottom: -1.2 });
    this.top.visible = false;
    this.scene.add(this.top);
    this.neutralLights();

    this.plainFloor = new THREE.MeshStandardMaterial({ color: 0xebe3d3, roughness: 1 });
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(1, 64), this.plainFloor);
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.setFloor(0.9, 0.9);
    this.scene.add(this.floor);

    // O corpo inteiro, com o pé e a sombra dele no chão.
    this.camera.position.set(1, 1.12, 3.5);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0.88, 0);
    this.controls.enableDamping = true;
    this.controls.minDistance = 0.4;
    this.controls.maxDistance = 6;
    this.controls.maxPolarAngle = Math.PI * 0.55;
    // Botão do meio move a câmera (o padrão do three é aproximar, que já é da roda).
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
    // Toque: um dedo gira e dois dedos aproximam e movem a câmera para qualquer lado. Enquanto o dedo
    // está na cena a página não rola (a cena tem 60% da altura do celular: rola-se pelo resto da tela).
    const canvas = this.renderer.domElement;
    canvas.style.touchAction = "none";
    canvas.style.overscrollBehavior = "contain";
    // O Safari antigo ignora o touch-action em parte: segura a rolagem também pelo evento de toque.
    canvas.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });
    // Com o mouse, a Prova de um tamanho só move para cima e para baixo; com o dedo, move livre
    // (o botão "Centralizar" traz o corpo de volta).
    let touching = false;
    canvas.addEventListener("pointerdown", (e) => {
      touching = e.pointerType === "touch";
    });
    const lockAxis = options.lockHorizontal ? { x: 0, z: 0 } : null;
    // No Windows, o clique do meio abre a rolagem automática da página por cima da Prova.
    canvas.addEventListener("mousedown", (e) => {
      if (e.button === 1) e.preventDefault();
    });
    this.controls.addEventListener("change", () => clampLook(this.controls.target, this.camera.position, touching ? null : lockAxis));
    this.controls.update();
    this.saveHome();

    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(container);
    this.fit();
    const loop = () => {
      this.frame = requestAnimationFrame(loop);
      if (this.filming) return;
      this.controls.update();
      this.animate?.();
      this.beforeRender?.();
      if (!this.rest()) this.render();
    };
    loop();
  }

  /**
   * A placa de vídeo reiniciou (pouca memória, notebook que dormiu). O three manda de novo malhas e
   * texturas, mas o ambiente é desenhado na placa e se perde: sem refazer, a cena voltava escura.
   */
  private restore = () => {
    this.environment.dispose();
    this.environment = roomEnvironment(this.renderer);
    this.studioEnv?.dispose();
    this.studioEnv = this.studio ? studioEnvironment(this.renderer) : null;
    this.scene.environment = this.studioEnv ?? this.environment;
    this.contact?.forget();
    this.backLight.forget();
    this.onRestore.forEach((f) => f());
    this.touch();
  };
  /** O que mais refazer quando a placa de vídeo volta (as folhas de arte: o canvas delas também se apaga). */
  readonly onRestore = new Set<() => void>();

  /** Desenha um quadro com a câmera de agora (também a captura): a luz e o fundo do estúdio seguem a câmera. */
  render() {
    this.layBackdrop();
    this.aimStudio();
    this.contact?.update(this.renderer, this.contactCasters());
    this.backLight.update(this.renderer, this.rim, this.studio ? this.rim.intensity : 0, this.contactCasters());
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Desenha uma foto com a câmera de agora. No estúdio em "alta", é a média de vários quadros com a luz e a
   * câmera um pouco deslocadas (`lib/prova/shot.ts`): sombra de luz grande e contorno liso, na mesma cor. Nas
   * vistas de mapa e em "leve" (sem sombra), um quadro só, como na tela.
   */
  renderShot() {
    const backdrop = this.scene.background as THREE.DataTexture | null;
    if (!this.studio || this.quality !== "alta" || !backdrop) return this.render();
    this.layBackdrop();
    const clear = clearBackdrop(backdrop);
    const shot = new StudioShot(this.renderer, clear, SHOT_SAMPLES, AMBIENT_SAMPLES);
    try {
      for (let i = 0; i < SHOT_SAMPLES; i++) this.expose(shot, clear, i);
      shot.develop(1);
    } finally {
      shot.dispose();
      clear.dispose();
    }
  }

  /**
   * Desenha um vídeo quadro a quadro, sem relógio. Em cada `frame`, `place` põe a câmera e a roupa em `count`
   * instantes do obturador (0 a 1 = o quadro inteiro) e a soma deles vai para a tela, com a luz grande das fotos.
   * Sem a luz da cúpula, que dobraria o tempo. `end` devolve a tela ao laço de sempre.
   */
  film(count: number): { frame: (place: (shutter: number) => void) => void; end: () => void } {
    const backdrop = this.scene.background as THREE.DataTexture | null;
    if (!this.canFilm || !backdrop) throw new Error("O vídeo de divulgação sai da vista Tecido, em qualidade Alta.");
    this.touch();
    this.filming = true;
    const times = shutterTimes(count);
    let clear: THREE.DataTexture | null = null;
    let shot: StudioShot | null = null;
    return {
      frame: (place) => {
        if (!this.canFilm || this.scene.background !== backdrop) throw new Error("A vista mudou no meio do vídeo. Monte de novo.");
        for (let i = 0; i < count; i++) {
          place(times[i]!);
          if (!shot || !clear) {
            // O fundo só depende da altura da câmera, que não muda na volta.
            this.layBackdrop();
            clear = clearBackdrop(backdrop);
            shot = new StudioShot(this.renderer, clear, count, 1);
          }
          if (i === 0) shot.reset();
          this.expose(shot, clear, i, count, false);
        }
        shot!.develop(1);
      },
      end: () => {
        this.filming = false;
        shot?.dispose();
        clear?.dispose();
        this.touch();
      },
    };
  }

  /** Se dá para calcular o vídeo de divulgação: vista Tecido em "alta". */
  get canFilm() {
    return this.studio !== null && this.quality === "alta";
  }

  /** Se ele está sendo calculado. */
  get isFilming() {
    return this.filming;
  }

  /**
   * Um dos quadros da foto: a cena com a luz deslocada e, com `corners`, a sombra da cúpula e, nos primeiros, só a
   * luz ambiente (o que escurece os cantos).
   */
  private expose(shot: StudioShot, clear: THREE.DataTexture, i: number, count = SHOT_SAMPLES, corners = true) {
    const backdrop = this.scene.background;
    const { key, top, pixel } = shotSamples(count)[i]!;
    const { width, height } = shot;
    const lights = [this.key, this.rim, this.top];
    const powers = lights.map((l) => l.intensity);
    const shadows = this.renderer.shadowMap.autoUpdate;
    this.scene.background = clear;
    try {
      this.contact?.update(this.renderer, this.contactCasters());
      this.aimStudio();
      this.backLight.update(this.renderer, this.rim, this.rim.intensity, this.contactCasters());
      // O disco da luz principal fica de frente para a roupa.
      const up = new THREE.Vector3().subVectors(this.key.position, this.key.target.position);
      const right = new THREE.Vector3(up.z, 0, -up.x).normalize();
      up.cross(right).normalize();
      this.key.position.addScaledVector(right, key.x * KEY_LIGHT_RADIUS).addScaledVector(up, key.y * KEY_LIGHT_RADIUS);
      this.top.position.set(top.x * TOP_LIGHT_RADIUS, STUDIO_TOP_HEIGHT, top.y * TOP_LIGHT_RADIUS);
      this.camera.setViewOffset(width, height, pixel.x, pixel.y, width, height);
      shot.add("scene", () => this.renderer.render(this.scene, this.camera));
      if (!corners) return;
      this.dome ??= new DomeLight();
      const dome = this.dome;
      const casters = this.contactCasters();
      shot.add("dome", () => withEyes(casters, () => dome.render(this.renderer, this.camera, casters, i, SHOT_SAMPLES)));
      if (i < AMBIENT_SAMPLES) {
        // Força zero, e não luz apagada: o número de luzes é o mesmo, então os shaders não são refeitos.
        for (const light of lights) light.intensity = 0;
        this.backLight.update(this.renderer, this.rim, 0, this.contactCasters());
        this.renderer.shadowMap.autoUpdate = false;
        const { x, y } = shotSamples(AMBIENT_SAMPLES)[i]!.pixel;
        this.camera.setViewOffset(width, height, x, y, width, height);
        shot.add("ambient", () => this.renderer.render(this.scene, this.camera));
      }
    } finally {
      this.renderer.shadowMap.autoUpdate = shadows;
      lights.forEach((l, k) => (l.intensity = powers[k]!));
      this.camera.clearViewOffset();
      this.top.position.set(0, STUDIO_TOP_HEIGHT, 0);
      this.scene.background = backdrop;
      this.aimStudio();
    }
  }

  /** A cena mudou: a foto da cena parada sai da tela e o desenho de sempre volta no próximo quadro. */
  touch() {
    this.since = performance.now();
    this.rested = false;
    this.still?.shot.dispose();
    this.still?.backdrop.dispose();
    this.still = null;
  }

  /** Se a foto da cena parada pode aparecer aqui: vista Tecido em "alta", sem movimento nem gravação. */
  get awaitsStill() {
    return this.studio !== null && this.quality === "alta" && !this.held && !this.animate && !this.beforeRender;
  }

  /** Se ela já está se formando ou na tela. */
  get holdsStill() {
    return this.rested || this.still !== null;
  }

  /**
   * Cena parada no estúdio em "alta": a mesma foto das capturas se forma por trás, um quadro por vez, e
   * aparece aos poucos por cima do desenho. Com ela na tela, nada mais é desenhado. Devolve se este quadro já
   * está resolvido; quem muda a cena chama `touch`.
   */
  private rest(): boolean {
    const { position } = this.camera;
    const { target } = this.controls;
    if (position.distanceTo(this.stillView.position) > STILL_TOLERANCE || target.distanceTo(this.stillView.target) > STILL_TOLERANCE) {
      this.stillView.position.copy(position);
      this.stillView.target.copy(target);
      this.touch();
    }
    const backdrop = this.scene.background as THREE.DataTexture | null;
    if (!backdrop || !this.awaitsStill) {
      this.touch();
      return false;
    }
    if (this.rested) return true;
    if (!this.still) {
      if (performance.now() - this.since < STILL_DELAY_MS) return false;
      this.layBackdrop();
      const clear = clearBackdrop(backdrop);
      this.still = { shot: new StudioShot(this.renderer, clear, SHOT_SAMPLES, AMBIENT_SAMPLES), backdrop: clear, step: 0, reveal: 0 };
    }
    const still = this.still;
    if (still.step < SHOT_SAMPLES) {
      this.expose(still.shot, still.backdrop, still.step++);
      return true;
    }
    // Cada passada cobre mais do que está embaixo; a última cobre tudo.
    still.reveal += 0.1;
    still.shot.develop(Math.min(1, still.reveal));
    if (still.reveal >= 1) {
      this.touch();
      this.rested = true;
    }
    return true;
  }

  /** A luz de sempre: principal quase de frente, contraluz fraca e sala clara. */
  private neutralLights() {
    this.key.intensity = 2.6;
    this.key.position.set(1.2, 3, 2);
    this.key.target.position.set(0, 0, 0);
    this.rim.intensity = 0.8;
    this.rim.position.set(-2, 2.2, -2.2);
    this.scene.environment = this.environment;
    this.scene.environmentIntensity = ENVIRONMENT_INTENSITY;
    this.scene.environmentRotation.set(0, 0, 0);
    this.scene.background = null;
  }

  /**
   * Estúdio (vista Tecido): parede e chão com sombra projetada (`Backdrop`), luz de lado e, no piso, só a sombra.
   * null volta à luz neutra, onde as cores dos mapas são lidas.
   */
  setStudio(settings: StudioSettings | null) {
    const before = this.studio;
    this.studio = settings;
    this.syncSurface();
    if (!settings) {
      if (!before) return;
      (this.scene.background as THREE.Texture | null)?.dispose();
      this.neutralLights();
      this.top.visible = false;
      this.floor.material = this.plainFloor;
      this.floor.visible = true;
      this.showContact();
      this.sizeFloor();
      return;
    }
    this.studioEnv ??= studioEnvironment(this.renderer);
    this.studioFloor ??= new THREE.ShadowMaterial({ opacity: 0.32 });
    this.scene.environment = this.studioEnv;
    this.scene.environmentIntensity = STUDIO_ENVIRONMENT;
    this.key.intensity = STUDIO_KEY;
    this.rim.intensity = STUDIO_RIM;
    this.top.visible = true;
    this.top.castShadow = this.quality === "alta";
    this.floor.material = this.studioFloor;
    // Sem o corpo a peça fica no ar: a sombra no chão, lá embaixo, só confundiria.
    this.floor.visible = !settings.garmentOnly;
    this.showContact();
    this.sizeFloor();
    const same = before && before.backdrop === settings.backdrop && before.tone === settings.tone && before.lightSide === settings.lightSide;
    if (!same) {
      (this.scene.background as THREE.Texture | null)?.dispose();
      this.backdrop = new Backdrop(settings);
      this.scene.background = this.backdrop.texture;
    }
  }

  /** A sombra de contato é do chão do estúdio, em "alta": as vistas de mapa e a "leve" ficam como sempre. */
  private showContact() {
    const on = this.studio !== null && !this.studio.garmentOnly && this.quality === "alta";
    if (on && !this.contact) {
      this.contact = new ContactShadow();
      this.scene.add(this.contact.plane);
    }
    if (this.contact) this.contact.plane.visible = on;
  }

  /** A trama com tom e as rugas são da vista Tecido: nas vistas de mapa a cor é lida lisa. */
  private syncSurface() {
    this.touch();
    this.skin.skinAmount.value = this.studio && this.quality === "alta" ? 1 : 0;
    setSkinTone(this.skin, shownSkin(this.studio, this.quality, this.shooting), BODY_SKIN);
    for (const mesh of this.world.children) showSkin(mesh, this.skin);
    this.fabrics.setSurface(this.studio !== null, shownWrinkles(this.studio, this.shooting));
  }

  /** Começa uma captura ou um vídeo; devolve o que fazer no fim (também se falhar). */
  startShot(): () => void {
    const before = this.shooting;
    this.shooting = true;
    this.syncSurface();
    return () => {
      this.shooting = before;
      // Também tira da tela a foto parada: a captura desenhou por cima dela.
      this.syncSurface();
    };
  }

  /**
   * Põe o chão do fundo onde a câmera o vê ("Só a peça" fica no ar: só a parede). Não durante a exposição da
   * foto: ela desconta o fundo com que começou.
   */
  private layBackdrop() {
    if (!this.studio || !this.backdrop) return;
    if (this.studio.garmentOnly) return this.backdrop.lay(null);
    const { position, fov, aspect } = this.camera;
    const look = this.camera.getWorldDirection(new THREE.Vector3());
    const flat = Math.hypot(look.x, look.z) || 1;
    // Do olho até o corpo (a origem), na direção em que a câmera olha.
    const behind = Math.max(0, -(position.x * look.x + position.z * look.z) / flat);
    this.backdrop.lay({ eye: position.y, behind, pitch: Math.atan2(-look.y, flat), fov, aspect });
  }

  /** O estúdio gira com a câmera (como a peça girando na frente da parede): toda vista tem a luz de lado. */
  private aimStudio() {
    if (!this.studio) return;
    const { x, z } = this.controls.target;
    const camera = Math.atan2(this.camera.position.x - x, this.camera.position.z - z);
    const azimuth = camera + THREE.MathUtils.degToRad(this.studio.lightSide);
    const height = THREE.MathUtils.degToRad(STUDIO_KEY_HEIGHT);
    this.key.target.position.set(0, 0.9, 0);
    this.key.position.set(Math.sin(azimuth) * Math.cos(height) * 3.8, 0.9 + Math.sin(height) * 3.8, Math.cos(azimuth) * Math.cos(height) * 3.8);
    // A contraluz vem de trás, do lado oposto ao da luz principal.
    const back = camera + Math.PI - THREE.MathUtils.degToRad(Math.sign(this.studio.lightSide || -1) * -35);
    this.rim.position.set(Math.sin(back) * 3, 2.2, Math.cos(back) * 3);
    this.scene.environmentRotation.y = azimuth;
    const background = this.scene.background as THREE.Texture;
    const repeat = coverRepeat(this.camera.aspect);
    background.repeat.set(repeat.x, repeat.y);
    background.offset.set((1 - repeat.x) / 2, (1 - repeat.y) / 2);
  }

  /** Guarda a câmera de agora como o enquadramento inicial (o que "Centralizar" devolve). */
  saveHome() {
    this.home = { position: this.camera.position.clone(), target: this.controls.target.clone() };
  }

  /** Volta a câmera ao enquadramento inicial. */
  resetView() {
    this.camera.position.copy(this.home.position);
    this.controls.target.copy(this.home.target);
    this.controls.update();
  }

  /** Chão elíptico, raios em X e em Z, em metros (o círculo deitado tem o Y local no Z). */
  setFloor(radiusX: number, radiusZ: number) {
    this.floorRadius = { x: radiusX, z: radiusZ };
    this.sizeFloor();
    // A caixa da sombra acompanha o chão (na grade, a fileira de corpos).
    const shadow = this.key.shadow.camera;
    const half = Math.max(radiusX, radiusZ) + SHADOW_MARGIN;
    shadow.left = -half;
    shadow.right = half;
    shadow.top = half;
    shadow.bottom = -half;
    shadow.updateProjectionMatrix();
  }

  private sizeFloor() {
    const { x, z } = this.floorRadius;
    if (this.studio) this.floor.scale.set(Math.max(x, STUDIO_FLOOR), Math.max(z, STUDIO_FLOOR), 1);
    else this.floor.scale.set(x, z, 1);
  }

  /**
   * "leve" desliga a sombra e desenha com menos pixels. Os materiais da roupa
   * são de quem monta a malha (`FabricLibrary.material` com a qualidade).
   */
  setQuality(quality: RenderQuality) {
    if (quality === this.quality) return;
    this.quality = quality;
    const alta = quality === "alta";
    this.renderer.shadowMap.enabled = alta;
    this.key.castShadow = alta;
    if (!this.held) this.applyPixelRatio();
    this.top.castShadow = alta;
    this.showContact();
    this.syncSurface();
    // Ligar ou desligar a sombra muda os shaders de todos os materiais.
    this.scene.traverse((obj) => {
      const material = (obj as THREE.Mesh).material;
      if (!material) return;
      for (const m of Array.isArray(material) ? material : [material]) m.needsUpdate = true;
    });
    this.fit();
  }

  /** Largura ÷ altura da tela. */
  get aspect() {
    return this.camera.aspect;
  }

  /**
   * Prende o desenho num tamanho em pixels (a gravação do vídeo), inteiro e na proporção certa dentro da
   * área (`contain`). Até `releaseSize`, a área mudar de tamanho na tela não mexe no que está sendo gravado.
   */
  holdSize(width: number, height: number) {
    this.held = true;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.objectFit = "contain";
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  /** Volta a ocupar a área inteira, no tamanho que ela tem agora. */
  releaseSize() {
    this.held = false;
    this.renderer.domElement.style.objectFit = "";
    this.applyPixelRatio();
    this.fit();
  }

  private applyPixelRatio() {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.quality === "alta" ? 2 : 1.25));
  }

  private fit() {
    if (this.held) return;
    this.touch();
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.onResize?.();
  }

  /** Chamado a cada quadro, depois dos controles e antes de desenhar (ex.: a volta do vídeo 360°). */
  beforeRender: (() => void) | null = null;
  /** Animação da cena (o movimento tocando), chamada antes de `beforeRender`: a gravação do vídeo pega o movimento junto. */
  animate: (() => void) | null = null;

  /** Chamado depois de a tela mudar de tamanho (a proporção já atualizada). */
  onResize: (() => void) | null = null;

  dispose() {
    cancelAnimationFrame(this.frame);
    this.renderer.domElement.removeEventListener("webglcontextrestored", this.restore);
    this.resize.disconnect();
    this.controls.dispose();
    this.floor.geometry.dispose();
    this.plainFloor.dispose();
    this.studioFloor?.dispose();
    this.contact?.dispose();
    this.backLight.dispose();
    this.skin.skinNoise.value?.dispose();
    this.touch();
    this.dome?.dispose();
    (this.scene.background as THREE.Texture | null)?.dispose();
    this.studioEnv?.dispose();
    this.key.shadow.dispose();
    this.top.shadow.dispose();
    this.environment.dispose();
    this.fabrics.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

function roomEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const { texture } = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  return texture;
}

/** Libera a geometria e o material de uma malha (na roupa, também a tira das bordas, que usa os mesmos materiais). */
export function disposeMesh(mesh: THREE.Mesh | null) {
  if (!mesh) return;
  mesh.geometry.dispose();
  const shading = shadingOf(mesh);
  shading?.rims.forEach((r) => r.mesh.geometry.dispose());
  shading?.trimMap?.dispose();
  if (shading) {
    shading.artJob++;
    shading.art?.sheet.texture.dispose();
  }
  const material = mesh.material;
  for (const m of Array.isArray(material) ? material : [material]) m.dispose();
}

/** Cor do corpo (pele neutra) e do body que veste o corpo realista (Fase 10.4). */
export const BODY_SKIN = "#d9d2c5";
export const BODY_SUIT = "#6f6a64";

/** Quantos valores (x, y, z) da malha são do corpo e quantos índices; o resto são os olhos. */
type BodyParts = { positions: number; indices: number };
const BODY_KEY = "corpo";

const bodyParts = (mesh: THREE.Object3D) => mesh.userData[BODY_KEY] as BodyParts | undefined;

/**
 * Os olhos ficam no fim dos triângulos: aparecem só com a pele nova, também na sombra (na cúpula, sempre: `withEyes`). Os
 * poros só são feitos para quem tem pele: o manequim não paga por eles.
 */
function showSkin(mesh: THREE.Object3D, skin: SkinUniforms) {
  const parts = bodyParts(mesh);
  if (!parts) return;
  const { geometry } = mesh as THREE.Mesh;
  geometry.setDrawRange(0, skin.skinReal.value > 0 ? Infinity : parts.indices);
  if (geometry.hasAttribute(SKIN)) ensurePores(skin);
}

/**
 * Desenha com os olhos no lugar, à vista ou não. É para a luz da cúpula: no corpo neutro a órbita fica vazia, quase
 * nada da cúpula chega ao fundo dela e, sem a luz ambiente, ela saía preta nas fotos. Medida sobre o olho, fica clara.
 */
export function withEyes(meshes: readonly THREE.Mesh[], draw: () => void) {
  const bodies = meshes.filter(bodyParts).map(({ geometry }) => ({ geometry, ...geometry.drawRange }));
  for (const { geometry } of bodies) geometry.setDrawRange(0, Infinity);
  try {
    draw();
  } finally {
    for (const { geometry, start, count } of bodies) geometry.setDrawRange(start, count);
  }
}

/** As posições do corpo na tela (cópia, sem os olhos). */
export function bodyPositions(mesh: THREE.Mesh): Float32Array {
  const all = (mesh.geometry.getAttribute("position") as THREE.BufferAttribute).array as Float32Array;
  return all.slice(0, bodyParts(mesh)?.positions);
}

/** Novas posições do corpo, mesma topologia (o movimento); os olhos vão junto. Devolve false se são de outro corpo. */
export function moveBody(mesh: THREE.Mesh, positions: Float32Array): boolean {
  const { geometry } = mesh;
  const attr = geometry.getAttribute("position") as THREE.BufferAttribute;
  const size = bodyParts(mesh)!.positions;
  if (positions.length !== size) return false;
  const all = attr.array as Float32Array;
  all.set(positions);
  if (all.length > size) placeEyes(all, size / 3);
  attr.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return true;
}

/**
 * Malha do corpo. `cover` (corpo realista): os vértices do body neutro, pintados por vértice (a cor
 * acompanha o corpo em qualquer pose e no movimento, que só troca as posições). `skin`: `Stage.skin`.
 * No corpo realista inteiro, os olhos entram no fim da malha (`lib/prova/eyes.ts`).
 */
export function bodyMesh(positions: Float32Array, indices: Uint32Array, skin: SkinUniforms, cover?: Uint8Array): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  const count = positions.length / 3;
  const dressed = cover !== undefined && cover.length === count;
  const eyes = dressed && count === REALISTIC_VERTICES ? EYE_VERTICES : 0;
  const all = eyes ? new Float32Array((count + eyes) * 3) : positions;
  if (eyes) {
    all.set(positions);
    placeEyes(all, count);
  }
  geometry.setAttribute("position", new THREE.BufferAttribute(all, 3));
  geometry.setIndex(new THREE.BufferAttribute(eyes ? Uint32Array.from([...indices, ...eyeTriangles(count)]) : indices, 1));
  geometry.computeVertexNormals();
  if (dressed) {
    const bare = hexToLinearRgb(BODY_SKIN);
    const suit = hexToLinearRgb(BODY_SUIT);
    const colors = new Float32Array(all.length).fill(1);
    for (let i = 0; i < count; i++) colors.set(cover[i] ? suit : bare, i * 3);
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const bared = new Float32Array(count + eyes);
    for (let i = 0; i < count; i++) bared[i] = cover[i] ? 0 : 1;
    geometry.setAttribute(SKIN, new THREE.BufferAttribute(bared, 1));
    geometry.setAttribute(SKIN_REST, new THREE.BufferAttribute(all.slice(), 3));
    const facing = new Float32Array(all.length);
    if (eyes) facing.set(eyeDirections(), count * 3);
    geometry.setAttribute(EYE_DIRECTION, new THREE.BufferAttribute(facing, 3));
  }
  const material = new THREE.MeshStandardMaterial({
    color: dressed ? 0xffffff : 0xd9d2c5,
    vertexColors: dressed,
    roughness: 0.85,
    metalness: 0,
  });
  material.onBeforeCompile = (shader) => {
    patchBodyShader(shader);
    if (!dressed) return;
    patchSkinShader(shader, skin.skinAmount);
    patchRealSkin(shader, skin);
  };
  material.customProgramCacheKey = () => (dressed ? "corpo-pele" : "corpo");
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData[BODY_KEY] = { positions: positions.length, indices: indices.length } satisfies BodyParts;
  showSkin(mesh, skin);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Malha do banco (pose sentada ou movimento de sentar), em mm. */
export function seatMesh(seat: Seat): THREE.Mesh {
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(seat.maxX - seat.minX, seat.top, seat.maxZ - seat.minZ),
    new THREE.MeshStandardMaterial({ color: 0xb9a184, roughness: 0.7, metalness: 0 }),
  );
  box.position.set((seat.minX + seat.maxX) / 2, seat.top / 2, (seat.minZ + seat.maxZ) / 2);
  box.castShadow = true;
  box.receiveShadow = true;
  return box;
}

/** Os triângulos de uma roupa do look (do `ProvaPart`) e o material dela. */
export type GarmentGroup = { triStart: number; triCount: number; material: THREE.Material; /** Espessura do tecido, em mm. */ thickness: number };

/**
 * Um grupo por roupa, com o material do tecido dela. Sem roupas (não
 * deveria acontecer), a malha inteira com o tecido padrão.
 */
export function garmentGroups(
  fabrics: FabricLibrary,
  parts: readonly Pick<ProvaPart, "triStart" | "triCount" | "fabric" | "main" | "thickness">[],
  triangleCount: number,
  color: string,
  quality: RenderQuality,
): GarmentGroup[] {
  if (parts.length === 0) return [{ triStart: 0, triCount: triangleCount, material: fabrics.material("planoLeve", color, quality), thickness: 0.5 }];
  return parts.map((p) => ({ triStart: p.triStart, triCount: p.triCount, material: fabrics.material(p.fabric, color, quality, p.main), thickness: p.thickness }));
}

/**
 * Sombreado guardado na malha da roupa: a oclusão das dobras (só na
 * qualidade "alta"), as cores do mapa por cima das quais ela vai e os
 * vizinhos de cada vértice; as bordas (`garmentTrim`): as emendas a fechar, a tira das bordas livres
 * e o mapa de distâncias; e as estampas (`paintArt`).
 */
type GarmentShading = { adjacency: Adjacency; ao: Float32Array | null; scratch: Float32Array; base: Float32Array | null; textured: boolean;
  seams: { trim: GarmentTrim; strength: Float32Array; scratch: WeldScratch } | null;
  rims: GarmentRim[];
  trimMap: THREE.DataTexture | null;
  /** A folha das estampas ligada à roupa e o arranjo dela; null sem estampa (ou antes de as imagens abrirem). */
  art: { layout: string; sheet: ArtSheet } | null;
  /** A pintura em andamento: a que chegar atrasada é descartada. */
  artJob: number;
};

/** Tira que acompanha a borda: a das bordas livres ou a margem sob a emenda (`backing`). */
type GarmentRim = { rim: Rim; mesh: THREE.Mesh; backing: boolean };

const SHADING_KEY = "shading";

function shadingOf(mesh: THREE.Mesh): GarmentShading | undefined {
  return mesh.userData[SHADING_KEY] as GarmentShading | undefined;
}

/**
 * Malha da roupa, já com as posições (pelo `liftGarment`). `uv` (2 floats por
 * vértice, em mm no tecido plano) é fixo: a topologia não muda na simulação.
 * Cada roupa do look é um grupo de triângulos com o material do seu tecido.
 * Os triângulos de cada parte são virados para fora (`orientOutward`), o
 * mesclado ganha o segundo UV (deslocado por parte) e a qualidade decide a
 * sombra recebida e a oclusão das dobras (`setGarmentQuality`). As estampas entram por `paintArt`.
 */
export function garmentMesh(
  positions: Float32Array,
  indices: Uint32Array,
  groups: readonly GarmentGroup[],
  uv: Float32Array | undefined,
  quality: RenderQuality,
  trim?: GarmentTrim,
): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  const vertexCount = positions.length / 3;
  const components = pieceComponents(indices, vertexCount);
  const oriented = orientOutward(positions, indices, components);
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions.length), 3));
  geometry.setIndex(new THREE.BufferAttribute(oriented, 1));
  if (uv && uv.length === vertexCount * 2) {
    geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    const cloth = new THREE.BufferAttribute(heatherOffsets(uv, components, HEATHER_SPAN_MM), 2);
    geometry.setAttribute("uv1", cloth);
    // As rugas leem o mesmo, com nome próprio: o three só declara `uv1` quando o `map` é o mesclado.
    geometry.setAttribute(CLOTH_UV, cloth);
  }
  // O shader do tecido sempre lê o lugar no mapa das bordas; sem ele, o ponto "longe de tudo".
  geometry.setAttribute(TRIM_UV, new THREE.BufferAttribute(trim?.uv.length === vertexCount * 2 ? trim.uv : new Float32Array(vertexCount * 2), 2));
  geometry.setAttribute(ART_UV, new THREE.BufferAttribute(new Float32Array(vertexCount * 2).fill(ART_NONE), 2));
  geometry.setAttribute(FOLD_SHADE, new THREE.BufferAttribute(new Float32Array(vertexCount).fill(1), 1));
  groups.forEach((g, i) => geometry.addGroup(g.triStart * 3, g.triCount * 3, i));
  const mesh = new THREE.Mesh(
    geometry,
    groups.map((g) => g.material),
  );
  mesh.castShadow = true;
  const shading: GarmentShading = {
    adjacency: vertexAdjacency(oriented, vertexCount),
    ao: null,
    scratch: new Float32Array(vertexCount),
    base: null,
    textured: false,
    seams: trim ? { trim, strength: new Float32Array(trim.linkWeight.length), scratch: weldScratch(vertexCount) } : null,
    rims: trim ? garmentRims(geometry, trim, groups, oriented) : [],
    trimMap: trim ? trimTexture(trim.map) : null,
    art: null,
    artJob: 0,
  };
  mesh.userData[SHADING_KEY] = shading;
  for (const r of shading.rims) mesh.add(r.mesh);
  setGarmentQuality(mesh, quality);
  liftGarment(mesh, positions);
  return mesh;
}

/**
 * Pinta as estampas numa folha de até `side` pontos e a liga à roupa quando as imagens abrem; até lá
 * fica a folha de antes. Não mexe na malha: é o que deixa a arte andar no 3D enquanto a pessoa a
 * arrasta no molde (`ArtPainter`). Chame ao montar a roupa, ao mudar a arte e ao trocar a qualidade.
 */
export function paintArt(mesh: THREE.Mesh, stage: Stage, art: GarmentArt, side: number) {
  const shading = shadingOf(mesh);
  const uv = mesh.geometry.getAttribute("uv") as THREE.BufferAttribute | undefined;
  if (!shading || !uv) return;
  const job = ++shading.artJob;
  const layout = artLayout(art, uv.array);
  if (!layout) return applyArt(mesh, art, null, null);
  const { maxTextureSize } = stage.renderer.capabilities;
  void paintArtSheet(layout, art.prints, stage.fabrics.artImages, Math.min(side, maxTextureSize), stage.renderer.capabilities.getMaxAnisotropy()).then((sheet) => {
    if (shading.artJob !== job) return sheet?.texture.dispose();
    applyArt(mesh, art, layout, sheet);
    // As imagens abrem depois: a foto da cena parada sairia sem a arte nova.
    stage.touch();
  });
}

/** Troca a folha e o lugar de cada vértice nela de uma vez: um sem o outro mostraria a arte fora do lugar. */
function applyArt(mesh: THREE.Mesh, art: GarmentArt, layout: ArtLayout | null, sheet: ArtSheet | null) {
  const shading = shadingOf(mesh)!;
  const before = shading.art;
  const next = layout && sheet ? { layout: JSON.stringify(layout), sheet } : null;
  if (before?.layout !== next?.layout) {
    const { geometry } = mesh;
    const flat = (geometry.getAttribute("uv") as THREE.BufferAttribute).array;
    const at = artUv(flat, art, next ? layout : null);
    const put = (g: THREE.BufferGeometry, values: Float32Array) => {
      const attr = g.getAttribute(ART_UV) as THREE.BufferAttribute;
      (attr.array as Float32Array).set(values);
      attr.needsUpdate = true;
    };
    put(geometry, at);
    for (const { rim, mesh: strip } of shading.rims) put(strip.geometry, rimUv(rim, at, true, flat, geometry.index!.array));
  }
  shading.art = next;
  linkArt(mesh);
  before?.sheet.texture.dispose();
  // Sem estampa a sombra das dobras não é escrita: a primeira arte precisa dela já, com a Prova parada também.
  if (!before && next) writeColors(mesh);
}

function linkArt(mesh: THREE.Mesh) {
  const sheet = shadingOf(mesh)?.art?.sheet ?? null;
  for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) setArtSheet(m, sheet);
}

/** Lado da folha enquanto a arte se mexe, e a espera, parada, até a nítida. */
const DRAFT_SIDE = 1024;
const SHARP_DELAY_MS = 220;

/**
 * As estampas de uma roupa que mudam ao vivo: no máximo uma pintura por quadro, numa folha pequena,
 * e a nítida quando a arte para.
 */
export class ArtPainter {
  private art: GarmentArt | null = null;
  private frame = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly stage: Stage,
    private readonly mesh: () => THREE.Mesh | null,
    private readonly side: () => number,
  ) {
    stage.onRestore.add(this.repaint);
  }

  private repaint = () => this.paint();

  /** Já nítida: roupa nova, qualidade nova. */
  paint(art = this.art) {
    this.cancel();
    this.art = art;
    const mesh = this.mesh();
    if (mesh && art) paintArt(mesh, this.stage, art, this.side());
    this.stage.touch();
  }

  /** A arte mudou na roupa que está na tela. */
  update(art: GarmentArt) {
    this.art = art;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.paint(), SHARP_DELAY_MS);
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      const mesh = this.mesh();
      if (mesh && this.art) paintArt(mesh, this.stage, this.art, Math.min(DRAFT_SIDE, this.side()));
      this.stage.touch();
    });
  }

  dispose() {
    this.cancel();
    this.stage.onRestore.delete(this.repaint);
  }

  private cancel() {
    clearTimeout(this.timer);
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }
}

/** As tiras das bordas: malhas filhas da roupa, com os mesmos materiais e o tecido seguindo pela borda. */
function garmentRims(garment: THREE.BufferGeometry, trim: GarmentTrim, groups: readonly GarmentGroup[], triangles: Uint32Array): GarmentRim[] {
  const groupOf = new Int32Array(garment.getAttribute("position").count);
  groups.forEach((g, i) => {
    for (let k = g.triStart * 3; k < (g.triStart + g.triCount) * 3; k++) groupOf[triangles[k]!] = i;
  });
  const thickness = Float32Array.from(trim.freeAllowance, (mm, i) => rimThickness(groups[groupOf[trim.free[i * 2]!]!]!.thickness, mm));
  const backing = new Float32Array(trim.sewn.length / 2).fill(BACKING_MM * 2);
  return [
    { rim: buildRim(trim.free, thickness, triangles, (v) => groupOf[v]!), backing: false },
    { rim: buildRim(trim.sewn, backing, triangles, (v) => groupOf[v]!), backing: true },
  ]
    .filter(({ rim }) => rim.vertex.length > 0)
    .map(({ rim, backing }) => ({ rim, backing, mesh: rimMesh(garment, rim, groups, triangles) }));
}

function rimMesh(garment: THREE.BufferGeometry, rim: Rim, groups: readonly GarmentGroup[], triangles: Uint32Array): THREE.Mesh {
  const count = rim.vertex.length * RIM_ROWS;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3));
  geometry.setAttribute(FOLD_SHADE, new THREE.BufferAttribute(new Float32Array(count).fill(1), 1));
  geometry.setIndex(new THREE.BufferAttribute(rim.indices, 1));
  const flat = garment.getAttribute("uv") as THREE.BufferAttribute | undefined;
  for (const name of ["uv", "uv1", CLOTH_UV, TRIM_UV, ART_UV]) {
    const attr = garment.getAttribute(name) as THREE.BufferAttribute | undefined;
    if (attr && flat) geometry.setAttribute(name, new THREE.BufferAttribute(rimUv(rim, attr.array, name !== TRIM_UV, flat.array, triangles), 2));
  }
  const perSegment = (RIM_ROWS - 1) * 6;
  for (let i = 0; i < rim.segmentGroup.length; i++) {
    const last = geometry.groups.at(-1);
    if (last && last.materialIndex === rim.segmentGroup[i]) last.count += perSegment;
    else geometry.addGroup(i * perSegment, perSegment, rim.segmentGroup[i]!);
  }
  const mesh = new THREE.Mesh(
    geometry,
    groups.map((g) => g.material),
  );
  mesh.frustumCulled = false; // os pontos mudam a cada quadro
  return mesh;
}

/**
 * "alta": a roupa recebe sombra (com o lado de dentro na sombra, ver
 * `FabricLibrary.material`) e escurece nas dobras, pelas cores por vértice,
 * sempre ligadas (ligar e desligar refaz o shader). "leve": como antes, sem
 * sombra e sem oclusão, no mesmo custo. Chame depois de trocar os materiais.
 */
export function setGarmentQuality(mesh: THREE.Mesh, quality: RenderQuality) {
  const shading = shadingOf(mesh);
  if (!shading) return;
  const alta = quality === "alta";
  mesh.receiveShadow = alta;
  const n = shading.scratch.length;
  shading.ao = alta ? (shading.ao ?? new Float32Array(n).fill(1)) : null;
  if (alta) updateOcclusion(mesh);
  if (shading.trimMap) for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) setTrimMap(m, shading.trimMap);
  linkArt(mesh);
  for (const { mesh: strip } of shading.rims) {
    strip.material = mesh.material;
    strip.receiveShadow = alta;
    strip.visible = alta;
  }
  writeColors(mesh);
}

/** Recalcula a oclusão das dobras pelas posições e normais desenhadas. */
function updateOcclusion(mesh: THREE.Mesh) {
  const shading = shadingOf(mesh);
  if (!shading?.ao) return;
  const geometry = mesh.geometry;
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
  const nrm = geometry.getAttribute("normal") as THREE.BufferAttribute | undefined;
  if (!nrm || pos.count !== shading.ao.length) return;
  foldOcclusion(pos.array as Float32Array, nrm.array as Float32Array, shading.adjacency, shading.ao, shading.scratch);
}

/**
 * Cores por vértice: as do mapa (ou branco) vezes a oclusão. Sem oclusão e
 * sem mapa, desliga as cores por vértice (o tecido na cor do material).
 */
function writeColors(mesh: THREE.Mesh) {
  const shading = shadingOf(mesh);
  if (!shading) return;
  const geometry = mesh.geometry;
  const { ao, textured } = shading;
  const base = textured ? null : shading.base;
  const vertexColors = !!ao || !!base;
  if (vertexColors) {
    const n = shading.scratch.length;
    let attr = geometry.getAttribute("color") as THREE.BufferAttribute | undefined;
    if (!attr || attr.array.length !== n * 3) {
      attr = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
      geometry.setAttribute("color", attr);
    }
    const out = attr.array as Float32Array;
    for (let i = 0; i < n; i++) {
      const a = ao ? ao[i]! : 1;
      for (let c = 0; c < 3; c++) out[i * 3 + c] = (base ? base[i * 3 + c]! : 1) * a;
    }
    attr.needsUpdate = true;
    const fold = geometry.getAttribute(FOLD_SHADE) as THREE.BufferAttribute;
    if (ao && shading.art) {
      (fold.array as Float32Array).set(ao);
      fold.needsUpdate = true;
    }
    for (const { rim, mesh: strip } of shading.rims) {
      const color = strip.geometry.getAttribute("color") as THREE.BufferAttribute;
      const to = color.array as Float32Array;
      for (let i = 0; i < rim.vertex.length; i++) {
        const v = rim.vertex[i]! * 3;
        for (let r = 0; r < RIM_ROWS; r++) for (let c = 0; c < 3; c++) to[(i * RIM_ROWS + r) * 3 + c] = out[v + c]!;
      }
      color.needsUpdate = true;
      if (!ao || !shading.art) continue;
      const shade = strip.geometry.getAttribute(FOLD_SHADE) as THREE.BufferAttribute;
      for (let i = 0; i < rim.vertex.length; i++) (shade.array as Float32Array).fill(ao[rim.vertex[i]!]!, i * RIM_ROWS, (i + 1) * RIM_ROWS);
      shade.needsUpdate = true;
    }
  }
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const m of materials) {
    const material = m as THREE.MeshStandardMaterial;
    if (material.vertexColors !== vertexColors) {
      material.vertexColors = vertexColors;
      material.needsUpdate = true;
    }
  }
}

/**
 * Novas posições da roupa (mesma topologia). Só no desenho, a roupa sai
 * GARMENT_LIFT mm para fora da sua superfície: os triângulos são planos e,
 * entre vértices encostados no corpo, cortariam a curva dele (o corpo
 * apareceria através do tecido). A simulação não muda. O "fora" é a normal,
 * já virada para fora por parte (`orientOutward`). As emendas fechadas são
 * casadas nos dois lados (posição e normal), senão cada parte sairia pela
 * normal dela e a costura abriria uma fresta.
 * Devolve false se a topologia não bate (posições de outra roupa).
 */
export function liftGarment(mesh: THREE.Mesh, positions: Float32Array): boolean {
  const geometry = mesh.geometry;
  const attr = geometry.getAttribute("position") as THREE.BufferAttribute;
  if (attr.array.length !== positions.length) return false;
  const out = attr.array as Float32Array;
  out.set(positions);
  attr.needsUpdate = true;
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute("normal") as THREE.BufferAttribute;
  const n = normals.array as Float32Array;
  const shading = shadingOf(mesh);
  const seams = shading?.seams;
  if (seams) {
    seamStrength(positions, seams.trim, seams.strength);
    weld(n, seams.trim, seams.strength, seams.scratch, true);
  }
  for (let i = 0; i < out.length; i++) out[i] = out[i]! + n[i]! * GARMENT_LIFT;
  if (seams) weld(out, seams.trim, seams.strength, seams.scratch);
  geometry.computeVertexNormals();
  if (seams) weld(n, seams.trim, seams.strength, seams.scratch, true);
  geometry.computeBoundingSphere();
  for (const { rim, mesh: child, backing } of shading?.rims ?? []) {
    const strip = child.geometry;
    const p = strip.getAttribute("position") as THREE.BufferAttribute;
    const q = strip.getAttribute("normal") as THREE.BufferAttribute;
    updateRim(rim, out, n, p.array as Float32Array, q.array as Float32Array, backing);
    p.needsUpdate = true;
    q.needsUpdate = true;
  }
  if (shading?.ao) {
    updateOcclusion(mesh);
    writeColors(mesh);
  }
  return true;
}

/**
 * Cores por vértice (mapa de pressão ou folga, 3 floats por vértice); null
 * volta à cor do tecido. Com `map` (textura no UV do molde, ex.: a grade do
 * fio), a textura aparece na cor dela, sem a cor do tecido nem a trama por
 * cima; sem ele, cada material volta à textura da trama dele (se tiver). Na
 * qualidade "alta", a oclusão das dobras multiplica o que estiver por cima.
 */
export function paintGarment(mesh: THREE.Mesh, colors: Float32Array | null, fabricColor: string, map: THREE.Texture | null = null) {
  const geometry = mesh.geometry;
  const textured = !!map && !!geometry.getAttribute("uv");
  const shading = shadingOf(mesh);
  if (shading) {
    shading.base = colors ? Float32Array.from(colors) : null;
    shading.textured = textured;
    writeColors(mesh);
  }
  const white = textured || (!!colors && !textured);
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const m of materials) {
    const material = m as THREE.MeshStandardMaterial;
    const nextMap = textured ? map : ((material.userData[WEAVE_MAP_KEY] as THREE.Texture | undefined) ?? null);
    if (material.map !== nextMap) {
      material.map = nextMap;
      material.needsUpdate = true;
    }
    material.color.set(white ? 0xffffff : fabricColor);
    setSheenColor(material, white ? 0xffffff : fabricColor);
  }
}
