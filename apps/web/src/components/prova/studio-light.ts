import * as THREE from "three";
import { BACKDROP_SIZE, backdropPixels, type StudioSettings } from "@/lib/prova/studio";

/**
 * Ambiente do estúdio, gerado aqui (sem arquivo e sem licença): sala escura com uma caixa de luz
 * grande de um lado, um rebatedor fraco do outro, uma faixa de luz por cima e uma atrás. É o contraste entre
 * elas que dá volume às dobras; a sala clara por igual de antes (`RoomEnvironment`) o apagava.
 * A caixa grande fica em +Z: o palco gira o ambiente para o lado da luz principal.
 */
export function studioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const geometry = new THREE.PlaneGeometry(1, 1);
  const materials: THREE.Material[] = [];
  const panel = (azimuth: number, height: number, width: number, tall: number, power: number) => {
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    material.color.setScalar(power);
    materials.push(material);
    const mesh = new THREE.Mesh(geometry, material);
    const a = THREE.MathUtils.degToRad(azimuth);
    mesh.position.set(Math.sin(a) * 4, height, Math.cos(a) * 4);
    mesh.scale.set(width, tall, 1);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  scene.background = new THREE.Color().setScalar(0.22);
  panel(0, 1.2, 3.2, 4.2, 7);
  panel(125, 0.4, 3, 4, 0.9);
  panel(205, 1, 1, 4.5, 4);
  panel(40, 5, 4, 2, 2.2);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(scene, 0.03).texture;
  pmrem.dispose();
  geometry.dispose();
  for (const m of materials) m.dispose();
  return texture;
}

/** O fundo do estúdio como textura (presa à tela: acompanha a câmera, como a parede de um estúdio com a peça girando). */
export function backdropTexture(settings: StudioSettings): THREE.DataTexture {
  const texture = new THREE.DataTexture(backdropPixels(settings), BACKDROP_SIZE, BACKDROP_SIZE, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
