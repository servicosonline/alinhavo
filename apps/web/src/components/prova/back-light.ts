import * as THREE from "three";
import { SHEER_KEY } from "./fabric-materials";

/** Distância da câmera do mapa ao meio do corpo, meia largura e fundo do que ela vê, em metros; lado do mapa, em pixels. */
const DISTANCE = 4;
const HALF = 1.3;
const DEPTH = 3;
const PIXELS = 512;

/**
 * O que a luz de trás do estúdio encontra antes do tecido fino: o corpo, o banco e as roupas opacas. A contraluz
 * não faz sombra na cena, e a sombra de sempre não serviria: nela o próprio pano fino taparia a luz que o
 * atravessa. O mapa guarda a distância até o primeiro que tapa; só é refeito quando a roupa, o corpo ou a luz
 * mudam, e só existe com tecido fino em cena.
 */
export class BackLight {
  /** As entradas do shader do tecido fino, as mesmas em todos os materiais dele. */
  readonly uniforms: Record<"backMap" | "backMatrix" | "backDirection" | "backColor", THREE.IUniform> = {
    backMap: { value: null },
    backMatrix: { value: new THREE.Matrix4() },
    backDirection: { value: new THREE.Vector3(0, 0, -1) },
    backColor: { value: new THREE.Color(0) },
  };
  private camera = new THREE.OrthographicCamera(-HALF, HALF, HALF, -HALF, DISTANCE - DEPTH / 2, DISTANCE + DEPTH / 2);
  private scene = new THREE.Scene();
  private target: THREE.WebGLRenderTarget | null = null;
  private drawn = "";
  private hidden = new THREE.MeshBasicMaterial({ visible: false });
  private depth = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
varying float vDepth;
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vDepth = gl_Position.z * 0.5 + 0.5;
}`,
    fragmentShader: /* glsl */ `
varying float vDepth;
void main() { gl_FragColor = vec4(vDepth, 0.0, 0.0, 1.0); }`,
  });

  /**
   * Refaz o mapa, se preciso, para a luz de agora. O corpo escondido ("Só a peça") também tapa: a cor da roupa
   * não pode mudar com ele à vista ou não. `power` 0 (as vistas de mapa) apaga a luz que atravessa.
   */
  update(renderer: THREE.WebGLRenderer, light: THREE.DirectionalLight, power: number, casters: readonly THREE.Mesh[]) {
    this.uniforms.backColor.value.copy(light.color).multiplyScalar(power);
    const sheer = (m: THREE.Material) => m.userData[SHEER_KEY] === true;
    if (power === 0 || !casters.some((m) => [m.material].flat().some(sheer))) return;
    const from = light.position.clone().sub(light.target.position).normalize();
    const key = [
      ...from.toArray().map((x) => x.toFixed(4)),
      ...casters.map((m) => `${m.geometry.id}:${(m.geometry.getAttribute("position") as THREE.BufferAttribute).version}:${[m.material].flat().map(sheer)}`),
    ].join("|");
    if (key === this.drawn) return;
    this.drawn = key;
    this.target ??= new THREE.WebGLRenderTarget(PIXELS, PIXELS, {
      type: THREE.HalfFloatType,
      format: THREE.RedFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    this.camera.position.set(0, 0.95, 0).addScaledVector(from, DISTANCE);
    this.camera.lookAt(0, 0.95, 0);
    this.camera.updateMatrixWorld();
    this.uniforms.backMap.value = this.target.texture;
    this.uniforms.backDirection.value.copy(from);
    // Da cena para o mapa: x e y de 0 a 1 e a distância na mesma conta do desenho.
    this.uniforms.backMatrix.value.makeTranslation(0.5, 0.5, 0.5).scale(new THREE.Vector3(0.5, 0.5, 0.5)).multiply(this.camera.projectionMatrix).multiply(this.camera.matrixWorldInverse);

    for (const mesh of casters) {
      const material = Array.isArray(mesh.material) ? mesh.material.map((m) => (sheer(m) ? this.hidden : this.depth)) : this.depth;
      const copy = new THREE.Mesh(mesh.geometry, material);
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
    renderer.setClearColor(0xffffff, 1);
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(before);
    renderer.setClearColor(clearColor, clearAlpha);
    renderer.shadowMap.autoUpdate = shadows;
    this.scene.clear();
  }

  /** A placa de vídeo reiniciou: o desenho se perdeu. */
  forget() {
    this.drawn = "";
  }

  dispose() {
    this.target?.dispose();
    this.depth.dispose();
    this.hidden.dispose();
  }
}
