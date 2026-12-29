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
 */
const DEVELOP = /* glsl */ `
uniform sampler2D sum;
uniform sampler2D backdrop;
uniform mat3 backdropTransform;
varying vec2 vUv;
void main() {
  vec4 total = texture2D(sum, vUv);
  vec3 wall = texture2D(backdrop, (backdropTransform * vec3(vUv, 1.0)).xy).rgb;
  float a = clamp(total.a, 0.0, 1.0);
  vec3 scene = max(total.rgb - wall * (1.0 - a), 0.0) / max(a, 1e-3);
  scene = sRGBTransferOETF(vec4(toneMapping(scene), 1.0)).rgb;
  gl_FragColor = vec4(mix(sRGBTransferOETF(vec4(wall, 1.0)).rgb, scene, a), 1.0);
}`;

/**
 * Soma quadros da cena em ponto flutuante, antes da curva de cor (somar depois mudaria a cor), e revela a média
 * no canvas. `draw(i)` desenha o quadro `i` no alvo já ligado. O fundo tem de ter alfa 0 (`clearBackdrop`).
 */
export function accumulateShot(renderer: THREE.WebGLRenderer, count: number, backdrop: THREE.Texture, draw: (i: number) => void) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  // Somar em 32 bits pede a extensão; sem ela, 16 bits bastam (o erro fica abaixo de um tom em 255).
  const type = renderer.extensions.has("EXT_float_blend") ? THREE.FloatType : THREE.HalfFloatType;
  const options = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
  const frame = new THREE.WebGLRenderTarget(size.x, size.y, { ...options, type: THREE.HalfFloatType });
  const sum = new THREE.WebGLRenderTarget(size.x, size.y, { ...options, type, depthBuffer: false });
  const add = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: { frame: { value: frame.texture }, weight: { value: 1 / count } },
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
  const develop = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: { sum: { value: sum.texture }, backdrop: { value: backdrop }, backdropTransform: { value: new THREE.Matrix3() } },
      vertexShader: VERTEX,
      fragmentShader: DEVELOP,
      depthTest: false,
      depthWrite: false,
    }),
  );
  const autoClear = renderer.autoClear;
  const clearColor = renderer.getClearColor(new THREE.Color());
  const clearAlpha = renderer.getClearAlpha();
  try {
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(sum);
    renderer.clear();
    for (let i = 0; i < count; i++) {
      renderer.autoClear = true;
      renderer.setRenderTarget(frame);
      draw(i);
      renderer.autoClear = false;
      renderer.setRenderTarget(sum);
      add.render(renderer);
    }
    backdrop.updateMatrix();
    (develop.material as THREE.ShaderMaterial).uniforms.backdropTransform!.value.copy(backdrop.matrix);
    renderer.setRenderTarget(null);
    develop.render(renderer);
  } finally {
    renderer.setRenderTarget(null);
    renderer.autoClear = autoClear;
    renderer.setClearColor(clearColor, clearAlpha);
    for (const quad of [add, develop]) {
      (quad.material as THREE.Material).dispose();
      quad.dispose();
    }
    frame.dispose();
    sum.dispose();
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
