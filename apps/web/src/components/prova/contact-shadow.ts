import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";

/** Lado do quadrado de chão que a sombra cobre, em metros, e do desenho dela, em pixels. */
const SIDE = 1.6;
const PIXELS = 512;
/** Só o que está até esta altura do chão faz sombra de contato, em metros. */
const REACH = 0.16;
/** Quanto a sombra se espalha, em metros. */
const SPREAD = 0.012;
/** Escuro no ponto encostado no chão (0 a 1): valor de olho, somado à sombra das luzes. */
const STRENGTH = 0.55;

const QUAD_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** 9 amostras com peso de gauss numa direção. */
const BLUR = /* glsl */ `
uniform sampler2D map;
uniform vec2 pace;
varying vec2 vUv;
void main() {
  float sum = 0.0;
  float total = 0.0;
  for (int i = -4; i <= 4; i++) {
    float w = exp(-0.5 * float(i * i) / 4.0);
    sum += texture2D(map, vUv + pace * float(i)).r * w;
    total += w;
  }
  gl_FragColor = vec4(sum / total, 0.0, 0.0, 1.0);
}`;

/**
 * Sombra de contato: o escuro onde o pé e a barra encostam no chão, que a sombra das luzes não dá. É a altura de
 * quem está perto do chão, vista de baixo e desfocada (a ideia do exemplo `webgl_shadow_contact` do three). Só
 * se redesenha quando a roupa ou o corpo mudam, então parado ela não custa nada além do plano.
 */
export class ContactShadow {
  readonly plane: THREE.Mesh;
  private camera = new THREE.OrthographicCamera(-SIDE / 2, SIDE / 2, SIDE / 2, -SIDE / 2, 0, REACH);
  private scene = new THREE.Scene();
  private height = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
varying float vDepth;
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vDepth = gl_Position.z * 0.5 + 0.5;
}`,
    fragmentShader: /* glsl */ `
varying float vDepth;
void main() {
  float near = clamp(1.0 - vDepth, 0.0, 1.0);
  gl_FragColor = vec4(near * near * near, 0.0, 0.0, 1.0);
}`,
  });
  private blur = new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, pace: { value: new THREE.Vector2() } },
    vertexShader: QUAD_VERTEX,
    fragmentShader: BLUR,
    depthTest: false,
    depthWrite: false,
  });
  private quad = new FullScreenQuad(this.blur);
  private target = new THREE.WebGLRenderTarget(PIXELS, PIXELS);
  private swap = new THREE.WebGLRenderTarget(PIXELS, PIXELS, { depthBuffer: false });
  private drawn = "";

  constructor() {
    // No chão, olhando para cima; o "alto" da imagem é o +Z da cena.
    this.camera.position.set(0, 0, 0);
    this.camera.up.set(0, 0, 1);
    this.camera.lookAt(0, 1, 0);
    this.camera.updateMatrixWorld();
    const material = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.target.texture }, strength: { value: STRENGTH }, view: { value: new THREE.Matrix4() } },
      vertexShader: /* glsl */ `
uniform mat4 view;
varying vec2 vUv;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vUv = (view * world).xy * 0.5 + 0.5;
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
      fragmentShader: /* glsl */ `
uniform sampler2D map;
uniform float strength;
varying vec2 vUv;
void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, texture2D(map, vUv).r * strength); }`,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    material.uniforms.view!.value.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.plane = new THREE.Mesh(new THREE.PlaneGeometry(SIDE, SIDE), material);
    this.plane.rotation.x = -Math.PI / 2;
    this.plane.position.y = 0.0008;
    // Depois do chão do estúdio, que também é transparente.
    this.plane.renderOrder = 1;
    this.plane.visible = false;
  }

  /** Refaz o desenho se quem faz a sombra mudou (malha, posição dos pontos ou à vista). */
  update(renderer: THREE.WebGLRenderer, casters: readonly THREE.Mesh[]) {
    if (!this.plane.visible) return;
    const seen = casters.filter((m) => m.visible);
    const key = seen.map((m) => `${m.geometry.id}:${(m.geometry.getAttribute("position") as THREE.BufferAttribute).version}`).join("|");
    if (key === this.drawn) return;
    this.drawn = key;
    this.scene.clear();
    for (const mesh of seen) {
      // A mesma malha com outro material: a cena da Prova fica como está.
      const copy = new THREE.Mesh(mesh.geometry, this.height);
      copy.frustumCulled = false;
      copy.matrixAutoUpdate = false;
      mesh.updateWorldMatrix(true, false);
      copy.matrix.copy(mesh.matrixWorld);
      this.scene.add(copy);
    }
    const before = renderer.getRenderTarget();
    const clearColor = renderer.getClearColor(new THREE.Color());
    const clearAlpha = renderer.getClearAlpha();
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    // Duas passadas, a segunda mais curta: a primeira sozinha deixa faixas.
    for (const spread of [SPREAD, SPREAD * 0.4]) {
      const pace = spread / 2 / SIDE;
      this.pass(renderer, this.target, this.swap, pace, 0);
      this.pass(renderer, this.swap, this.target, 0, pace);
    }
    renderer.setRenderTarget(before);
    renderer.setClearColor(clearColor, clearAlpha);
    renderer.shadowMap.autoUpdate = shadows;
    this.scene.clear();
  }

  private pass(renderer: THREE.WebGLRenderer, from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, x: number, y: number) {
    this.blur.uniforms.map!.value = from.texture;
    this.blur.uniforms.pace!.value.set(x, y);
    renderer.setRenderTarget(to);
    this.quad.render(renderer);
  }

  /** A placa de vídeo reiniciou: o desenho se perdeu. */
  forget() {
    this.drawn = "";
  }

  dispose() {
    this.plane.geometry.dispose();
    (this.plane.material as THREE.Material).dispose();
    this.height.dispose();
    this.blur.dispose();
    this.quad.dispose();
    this.target.dispose();
    this.swap.dispose();
  }
}
