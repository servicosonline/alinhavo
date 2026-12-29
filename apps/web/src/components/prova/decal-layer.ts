import * as THREE from "three";
import { decalPositions, type Decal } from "@alinhavo/cloth";

/** Quanto o acabamento fica acima da roupa desenhada, em mm (só visual, para não sumir dentro do tecido). */
const DECAL_LIFT = 1.5;
/** Cor da linha do pesponto (linha de pesponto contrastante, como no jeans). */
const STITCH_COLOR = 0xd9b45a;
/** O bordado fica mais alto que os outros (a linha tem volume), em mm. */
const EMBROIDERY_LIFT = 2.5;
/** O mundo da Prova tem escala 0,001 (mm → m): o tamanho do ponto no three é em metros. */
const MM_TO_WORLD = 0.001;

/** Pedra vista de frente: disco com brilho no meio, borda mais escura e um reflexo (a cor vem do material). */
function stoneTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(size * 0.42, size * 0.4, 1, size / 2, size / 2, size / 2);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.35, "#e6e6e6");
  g.addColorStop(0.85, "#8a8a8a");
  g.addColorStop(1, "rgba(80,80,80,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.beginPath();
  ctx.arc(size * 0.36, size * 0.33, size * 0.08, 0, Math.PI * 2);
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Textura da etiqueta: fundo claro e o texto centrado, na proporção do retângulo. */
function labelTexture(text: string, aspect: number): THREE.CanvasTexture {
  const h = 128;
  const w = Math.max(32, Math.min(2048, Math.round(h * aspect)));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fbf8f1";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#c9c0b0";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);
  ctx.fillStyle = "#2b2823";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let size = 64;
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  while (size > 12 && ctx.measureText(text).width > w * 0.85) {
    size -= 4;
    ctx.font = `600 ${size}px system-ui, sans-serif`;
  }
  ctx.fillText(text, w / 2, h / 2 + 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Afasta cada ponto do decalque `lift` mm pela normal da roupa. A malha da roupa já vem com os triângulos de
 * cada parte virados para fora (`orientOutward` em `garmentMesh`), então a normal sozinha diz o lado. Antes o
 * lado era escolhido ponto a ponto pelo eixo do corpo: onde a normal fica quase de lado para esse eixo (perto
 * da lateral, no lado de dentro da perna) pontos vizinhos trocavam de lado, e o pesponto entrava e saía do
 * tecido em zigue-zague. Ponto sem normal (triângulo degenerado) fica onde está.
 */
export function liftAlongNormals(out: Float32Array, normal: Float32Array, lift: number) {
  for (let k = 0; k < out.length; k += 3) {
    const len = Math.hypot(normal[k]!, normal[k + 1]!, normal[k + 2]!);
    if (!(len > 1e-9)) continue;
    out[k] = out[k]! + (normal[k]! / len) * lift;
    out[k + 1] = out[k + 1]! + (normal[k + 1]! / len) * lift;
    out[k + 2] = out[k + 2]! + (normal[k + 2]! / len) * lift;
  }
}

type Item = { decal: Decal; object: THREE.Line | THREE.Mesh | THREE.Points; positions: Float32Array; dashed: boolean; lift: number };

/**
 * Acabamentos desenhados sobre a roupa: linhas (pesponto, dentes do zíper),
 * malhas (faixa do zíper, etiqueta, bordado com relevo) e pontos (pedras) cujos pontos seguem a roupa
 * desenhada (`update`, a cada quadro). Mesmo grupo de coordenadas da roupa (mm).
 */
export class DecalLayer {
  readonly group = new THREE.Group();
  private items: Item[] = [];
  private textures: THREE.Texture[] = [];
  private normal = new Float32Array(0);

  /** `onLoad`: a imagem de um bordado acabou de abrir (o desenho mudou). */
  constructor(decals: readonly Decal[], onLoad?: () => void) {
    for (const decal of decals) {
      const positions = new Float32Array(decal.weights.length);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      let object: THREE.Line | THREE.Mesh | THREE.Points;
      let dashed = false;
      if (decal.mode === "points") {
        const texture = stoneTexture();
        this.textures.push(texture);
        const material = new THREE.PointsMaterial({
          color: decal.color ?? "#e8e8f0",
          size: (decal.size ?? 4) * MM_TO_WORLD,
          sizeAttenuation: true,
          map: texture,
          transparent: true,
          alphaTest: 0.3,
        });
        object = new THREE.Points(geometry, material);
      } else if (decal.mode === "line") {
        dashed = decal.kind === "pesponto";
        // Zíper invisível: a costura fechada, uma linha escura e fraca (não a faixa do aparente).
        const material = dashed
          ? new THREE.LineDashedMaterial({ color: STITCH_COLOR, dashSize: 4, gapSize: 2.5 })
          : decal.kind === "ziper-invisivel"
            ? new THREE.LineBasicMaterial({ color: 0x2a2825, transparent: true, opacity: 0.35 })
            : new THREE.LineBasicMaterial({ color: 0xbdbdbd });
        object = new THREE.Line(geometry, material);
      } else {
        geometry.setIndex(new THREE.BufferAttribute(decal.indices ?? new Uint32Array(0), 1));
        if (decal.uv) geometry.setAttribute("uv", new THREE.BufferAttribute(decal.uv, 2));
        const material = new THREE.MeshStandardMaterial({
          color: decal.kind === "ziper" ? 0x3a3835 : 0xffffff,
          roughness: decal.kind === "ziper" ? 0.5 : 0.85,
          metalness: decal.kind === "ziper" ? 0.3 : 0,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        if (decal.kind === "etiqueta") {
          const texture = labelTexture(decal.text || "Etiqueta", decal.aspect ?? 2);
          this.textures.push(texture);
          material.map = texture;
        } else if (decal.kind === "bordado" && decal.image) {
          const texture = new THREE.TextureLoader().load(decal.image, () => onLoad?.());
          texture.colorSpace = THREE.SRGBColorSpace;
          this.textures.push(texture);
          material.map = texture;
          material.transparent = true;
          material.alphaTest = 0.05;
          // Relevo pelo próprio desenho (o claro sobe) e o brilho da linha de bordar.
          material.bumpMap = texture;
          material.bumpScale = 3;
          material.roughness = 0.45;
        }
        object = new THREE.Mesh(geometry, material);
      }
      object.renderOrder = 2;
      object.frustumCulled = false; // os pontos mudam a cada quadro
      this.group.add(object);
      this.items.push({ decal, object, positions, dashed, lift: decal.kind === "bordado" ? EMBROIDERY_LIFT : DECAL_LIFT });
    }
  }

  /** Acompanha a roupa desenhada (posições já afastadas do corpo e normais recalculadas). */
  update(garment: THREE.Mesh) {
    if (this.items.length === 0) return;
    const pos = garment.geometry.getAttribute("position") as THREE.BufferAttribute | undefined;
    const nrm = garment.geometry.getAttribute("normal") as THREE.BufferAttribute | undefined;
    if (!pos || !nrm) return;
    const p = pos.array as Float32Array;
    const n = nrm.array as Float32Array;
    for (const item of this.items) {
      const out = decalPositions(item.decal, p, item.positions);
      if (this.normal.length < out.length) this.normal = new Float32Array(out.length);
      const normal = decalPositions(item.decal, n, this.normal);
      liftAlongNormals(out, normal, item.lift);
      const geometry = item.object.geometry;
      (geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
      if (item.dashed) (item.object as THREE.Line).computeLineDistances();
      if (item.decal.mode === "mesh") geometry.computeVertexNormals();
    }
  }

  dispose() {
    for (const { object } of this.items) {
      object.geometry.dispose();
      (object.material as THREE.Material).dispose();
    }
    for (const t of this.textures) t.dispose();
    this.items = [];
    this.group.clear();
  }
}
