import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const ADD = /* glsl */ `
uniform sampler2D frame;
uniform float weight;
varying vec2 vUv;
void main() { gl_FragColor = texture2D(frame, vUv) * weight; }`;

/**
 * Cada quadro traz o fundo com alfa 0 e o resto por cima, então a soma é: cor = fundo × (1 − alfa) + cena.
 * Tirando o fundo sobra a cena, que passa pela curva de cor; o fundo não passa, e a mistura é em sRGB:
 * os dois como o three faz direto na tela. Sem isso a parede e a sombra no chão sairiam de outra cor.
 *
 * Os cantos: da cena sai só a parte da luz ambiente que a cúpula não deixou chegar (a luz direta tem a sombra
 * dela). Com o rebote da luz dentro da dobra (o polinômio de Jimenez et al., 2016) o escuro quase sumia: a luz
 * ambiente do estúdio é fraca. Por isso vale a sombra pura.
 */
const DEVELOP = /* glsl */ `
uniform sampler2D sum;
uniform sampler2D ambient;
uniform sampler2D dome;
uniform sampler2D backdrop;
uniform mat3 backdropTransform;
uniform float opacity;
varying vec2 vUv;
void main() {
  vec4 total = texture2D(sum, vUv);
  vec4 fill = texture2D(ambient, vUv);
  vec2 open = texture2D(dome, vUv).rg;
  vec3 wall = texture2D(backdrop, (backdropTransform * vec3(vUv, 1.0)).xy).rgb;
  float a = clamp(total.a, 0.0, 1.0);
  float v = open.g > 1e-4 ? clamp(open.r / open.g, 0.0, 1.0) : 1.0;
  vec3 scene = max(total.rgb - wall * (1.0 - a), 0.0);
  // A luz ambiente tem menos quadros: no contorno, vale a cor dela na cobertura da cena (senão a borda serrilha).
  float fa = clamp(fill.a, 0.0, 1.0);
  scene -= max(fill.rgb - wall * (1.0 - fa), 0.0) / max(fa, 1e-3) * a * (1.0 - v);
  scene = max(scene, 0.0) / max(a, 1e-3);
  scene = sRGBTransferOETF(vec4(toneMapping(scene), 1.0)).rgb;
  gl_FragColor = vec4(mix(sRGBTransferOETF(vec4(wall, 1.0)).rgb, scene, a), opacity);
}`;

/** O que a foto soma: a cena, só a luz ambiente dela e a luz da cúpula. */
type Layer = "scene" | "ambient" | "dome";

/**
 * Foto por soma de quadros, em ponto flutuante e antes da curva de cor (somar depois mudaria a cor). Quem usa
 * desenha cada quadro em `add` e revela a média no canvas com `develop`. O fundo tem de ter alfa 0 (`clearBackdrop`).
 */
export class StudioShot {
  readonly width: number;
  readonly height: number;
  private frame: THREE.WebGLRenderTarget;
  private sums: Record<Layer, THREE.WebGLRenderTarget>;
  private weights: Record<Layer, number>;
  private started = new Set<Layer>();
  private adder: FullScreenQuad;
  private developer: FullScreenQuad;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private backdrop: THREE.Texture,
    count: number,
    ambientCount: number,
  ) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.width = size.x;
    this.height = size.y;
    // Somar em 32 bits pede a extensão; sem ela, 16 bits bastam (o erro fica abaixo de um tom em 255).
    const type = renderer.extensions.has("EXT_float_blend") ? THREE.FloatType : THREE.HalfFloatType;
    const options = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    const sum = () => new THREE.WebGLRenderTarget(size.x, size.y, { ...options, type, depthBuffer: false });
    this.frame = new THREE.WebGLRenderTarget(size.x, size.y, { ...options, type: THREE.HalfFloatType });
    this.sums = { scene: sum(), ambient: sum(), dome: sum() };
    this.weights = { scene: 1 / count, ambient: 1 / ambientCount, dome: 1 / count };
    this.adder = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { frame: { value: this.frame.texture }, weight: { value: 1 } },
        vertexShader: VERTEX,
        fragmentShader: ADD,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
      }),
    );
    this.developer = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: {
          sum: { value: this.sums.scene.texture },
          ambient: { value: this.sums.ambient.texture },
          dome: { value: this.sums.dome.texture },
          backdrop: { value: backdrop },
          backdropTransform: { value: new THREE.Matrix3() },
          opacity: { value: 1 },
        },
        vertexShader: VERTEX,
        fragmentShader: DEVELOP,
        depthTest: false,
        depthWrite: false,
        transparent: true,
      }),
    );
  }

  /** Soma um quadro: `draw` desenha no alvo, que já está ligado e limpo. */
  add(layer: Layer, draw: () => void) {
    this.guard(() => {
      this.renderer.setClearColor(0x000000, 0);
      if (!this.started.has(layer)) {
        this.started.add(layer);
        this.renderer.setRenderTarget(this.sums[layer]);
        this.renderer.clear();
      }
      this.renderer.autoClear = true;
      this.renderer.setRenderTarget(this.frame);
      draw();
      this.renderer.autoClear = false;
      (this.adder.material as THREE.ShaderMaterial).uniforms.weight!.value = this.weights[layer];
      this.renderer.setRenderTarget(this.sums[layer]);
      this.adder.render(this.renderer);
    });
  }

  /** Começa outra foto nos mesmos alvos (os quadros do vídeo de divulgação). */
  reset() {
    this.started.clear();
  }

  /** Revela a foto no canvas, por cima do que está lá (`opacity` 1 = só a foto). */
  develop(opacity: number) {
    this.guard(() => {
      this.renderer.autoClear = false;
      const { uniforms } = this.developer.material as THREE.ShaderMaterial;
      this.backdrop.updateMatrix();
      uniforms.backdropTransform!.value.copy(this.backdrop.matrix);
      uniforms.opacity!.value = opacity;
      this.renderer.setRenderTarget(null);
      this.developer.render(this.renderer);
    });
  }

  /** O renderer volta a como estava, também se o desenho falhar. */
  private guard(work: () => void) {
    const { renderer } = this;
    const autoClear = renderer.autoClear;
    const clearColor = renderer.getClearColor(new THREE.Color());
    const clearAlpha = renderer.getClearAlpha();
    try {
      work();
    } finally {
      renderer.setRenderTarget(null);
      renderer.autoClear = autoClear;
      renderer.setClearColor(clearColor, clearAlpha);
    }
  }

  dispose() {
    for (const quad of [this.adder, this.developer]) {
      (quad.material as THREE.Material).dispose();
      quad.dispose();
    }
    this.frame.dispose();
    for (const sum of Object.values(this.sums)) sum.dispose();
  }
}

/** O mesmo fundo com alfa 0, para a foto saber onde a cena cobre a parede. */
export function clearBackdrop(backdrop: THREE.DataTexture): THREE.DataTexture {
  const { data, width, height } = backdrop.image as { data: Uint8Array; width: number; height: number };
  const pixels = Uint8Array.from(data);
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 0;
  const copy = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat);
  copy.colorSpace = backdrop.colorSpace;
  copy.minFilter = backdrop.minFilter;
  copy.magFilter = backdrop.magFilter;
  copy.needsUpdate = true;
  return copy;
}
