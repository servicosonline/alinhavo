import * as THREE from "three";
import { DUST_COUNT, dustGrain } from "@/lib/prova/promo";

/** Poeira na luz do vídeo de divulgação (`lib/prova/promo.ts`): discos fora de foco que giram com a câmera, atrás do corpo. */
export class Dust {
  readonly points: THREE.Points;
  private material: THREE.ShaderMaterial;

  constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(DUST_COUNT * 3), 3));
    geometry.setAttribute("grain", new THREE.BufferAttribute(new Float32Array(DUST_COUNT * 2), 2));
    this.material = new THREE.ShaderMaterial({
      uniforms: { height: { value: 1 } },
      vertexShader: /* glsl */ `
attribute vec2 grain;
uniform float height;
varying float vGlow;
void main() {
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * view;
  gl_PointSize = max(2.0, grain.x * projectionMatrix[1][1] * height * 0.5 / -view.z);
  vGlow = grain.y;
}`,
      fragmentShader: /* glsl */ `
varying float vGlow;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(1.0, 0.95, 0.86, vGlow * 0.5 * (1.0 - smoothstep(0.35, 1.0, r)));
}`,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
  }

  /** `phase` de 0 a 1 no vídeo; `azimuth` = de onde a câmera olha (rad); `height` do desenho em pixels. */
  update(phase: number, azimuth: number, height: number) {
    const position = this.points.geometry.getAttribute("position") as THREE.BufferAttribute;
    const grain = this.points.geometry.getAttribute("grain") as THREE.BufferAttribute;
    for (let i = 0; i < DUST_COUNT; i++) {
      const g = dustGrain(i, phase);
      position.setXYZ(i, g.x, g.y, g.z);
      grain.setXY(i, g.size, g.glow);
    }
    position.needsUpdate = true;
    grain.needsUpdate = true;
    this.points.rotation.y = azimuth;
    this.material.uniforms.height!.value = height;
  }

  dispose() {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
