import * as THREE from "three";
import { domeDirection } from "@/lib/prova/shot";

/** Distância da luz, meia largura da caixa de sombra (cobre o corpo inteiro) e lado do mapa. */
const DISTANCE = 4;
const HALF = 1.3;
const MAP_SIZE = 1024;

/**
 * Luz de cúpula das fotos: quanto da luz ambiente chega a cada ponto da roupa, do corpo e do banco. A cada
 * quadro ela vem de um lado, com sombra; a média delas escurece onde uma coisa encosta na outra. Sai no
 * vermelho a luz que chegou e no verde a que chegaria sem nada na frente: a razão é 1 exato onde nada tapa,
 * então ali a cor não muda.
 */
export class DomeLight {
  private scene = new THREE.Scene();
  private light = new THREE.DirectionalLight(0xffffff, 1);
  private material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, shadowSide: THREE.BackSide });

  constructor() {
    const { shadow } = this.light;
    this.light.castShadow = true;
    shadow.mapSize.set(MAP_SIZE, MAP_SIZE);
    shadow.bias = -0.0006;
    shadow.normalBias = 0.006;
    shadow.radius = 3;
    Object.assign(shadow.camera, { left: -HALF, right: HALF, top: HALF, bottom: -HALF, near: DISTANCE - 2, far: DISTANCE + 2 });
    this.light.target.position.set(0, 0.95, 0);
    this.scene.add(this.light, this.light.target);
    this.material.onBeforeCompile = (shader) => {
      const chunk = "#include <opaque_fragment>";
      if (!shader.fragmentShader.includes(chunk)) throw new Error("O shader do three mudou: refaça a luz de cúpula.");
      shader.fragmentShader = shader.fragmentShader
        .replace(chunk, "gl_FragColor = vec4(reflectedLight.directDiffuse.r, saturate(dot(normal, directionalLights[0].direction)) * RECIPROCAL_PI, 0.0, 1.0);")
        .replace("#include <tonemapping_fragment>", "")
        .replace("#include <colorspace_fragment>", "");
    };
  }

  render(renderer: THREE.WebGLRenderer, camera: THREE.Camera, casters: readonly THREE.Mesh[], i: number, count: number) {
    const copies = casters
      .filter((m) => m.visible)
      .map((mesh) => {
        // A mesma malha com outro material: a cena da Prova fica como está.
        const copy = new THREE.Mesh(mesh.geometry, this.material);
        copy.castShadow = true;
        copy.receiveShadow = true;
        copy.frustumCulled = false;
        copy.matrixAutoUpdate = false;
        copy.matrix.copy(mesh.matrixWorld);
        return copy;
      });
    this.scene.add(...copies);
    const { x, y, z } = domeDirection(i, count);
    this.light.position.set(x, y, z).multiplyScalar(DISTANCE).add(this.light.target.position);
    renderer.render(this.scene, camera);
    this.scene.remove(...copies);
  }

  dispose() {
    this.light.shadow.dispose();
    this.material.dispose();
  }
}
