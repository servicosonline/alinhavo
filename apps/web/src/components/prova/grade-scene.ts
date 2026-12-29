import * as THREE from "three";
import type { Decal, GarmentArt, GarmentTrim, Seat } from "@alinhavo/cloth";
import { artSheetSide } from "@/lib/prova/art-sheet";
import { GRADE_SPACING_MM, gradeCameraDistance, gradeOffsets } from "@/lib/prova/grade";
import type { ProvaPart } from "@/lib/prova/protocol";
import type { RenderQuality } from "@/lib/prova/quality";
import { DecalLayer } from "./decal-layer";
import { ArtPainter, bodyMesh, disposeMesh, garmentGroups, garmentMesh, liftGarment, paintGarment, seatMesh, setGarmentQuality, Stage } from "./stage";

type Slot = {
  group: THREE.Group;
  body: THREE.Mesh | null;
  seat: THREE.Mesh | null;
  garment: THREE.Mesh | null;
  art: ArtPainter;
  decals: DecalLayer | null;
  label: THREE.Sprite;
  /** Roupas e cor da malha (para refazer os materiais ao trocar a qualidade). */
  parts: readonly ProvaPart[];
  color: string;
};

/** Plaquinha com o nome do tamanho (textura de canvas), em mm. */
function labelSprite(text: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#2b2823";
  ctx.beginPath();
  ctx.roundRect(8, 8, 240, 112, 24);
  ctx.fill();
  ctx.fillStyle = "#f6f1e7";
  ctx.font = "600 64px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text.length > 6 ? `${text.slice(0, 6)}…` : text, 128, 68);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
  sprite.scale.set(200, 100, 1);
  sprite.renderOrder = 5;
  return sprite;
}

/**
 * Cena 3D da grade inteira: um corpo e uma roupa por tamanho, lado a lado em X,
 * com o nome do tamanho acima da cabeça. Cada tamanho vive num grupo deslocado,
 * então as posições continuam no sistema do corpo (o afastamento visual da
 * roupa depende disso). Sem React: a tela cria, alimenta e descarta.
 */
export class GradeScene {
  private stage: Stage;
  private slots: Slot[] = [];
  private quality: RenderQuality;

  constructor(container: HTMLElement, quality: RenderQuality = "alta") {
    this.stage = new Stage(container, "Prova 3D da grade: um manequim por tamanho, lado a lado");
    this.quality = quality;
    this.stage.setQuality(quality);
    // Tela de outro tamanho (celular girado, painel aberto): a fileira volta a caber.
    this.stage.onResize = () => this.frameRow();
  }

  /** Câmera de frente, afastada o bastante para a fileira caber na largura da tela. */
  private frameRow() {
    const count = this.slots.length;
    if (count === 0) return;
    const d = gradeCameraDistance(count, this.stage.aspect);
    const { camera, controls } = this.stage;
    controls.target.set(0, 0.95, 0);
    camera.position.set(0, 1.2, d);
    controls.maxDistance = Math.max(6, d * 1.6);
    controls.update();
    this.stage.saveHome();
  }

  /** Volta a câmera ao enquadramento da fileira. */
  resetView() {
    this.stage.resetView();
  }

  /** Recomeça com um lugar por tamanho (na ordem da grade) e enquadra a fileira de frente. */
  setSizes(sizes: readonly string[]) {
    this.clear();
    const offsets = gradeOffsets(sizes.length);
    this.slots = sizes.map((size, i) => {
      const group = new THREE.Group();
      group.position.x = offsets[i]!;
      const label = labelSprite(size);
      label.position.set(0, 1950, 0);
      group.add(label);
      this.stage.world.add(group);
      const slot: Slot = {
        group,
        body: null,
        seat: null,
        garment: null,
        art: new ArtPainter(
          this.stage,
          () => slot.garment,
          () => artSheetSide(this.quality, true),
        ),
        decals: null,
        label,
        parts: [],
        color: "#ffffff",
      };
      return slot;
    });
    const halfRow = ((sizes.length - 1) * GRADE_SPACING_MM) / 2000;
    this.stage.setFloor(halfRow + 0.9, 0.9);
    this.frameRow();
  }

  private replace(group: THREE.Group, old: THREE.Mesh | null, next: THREE.Mesh) {
    if (old) {
      group.remove(old);
      disposeMesh(old);
    }
    group.add(next);
    return next;
  }

  setBody(i: number, positions: Float32Array, indices: Uint32Array, seat: Seat | null = null, cover?: Uint8Array) {
    const slot = this.slots[i];
    if (!slot) return;
    slot.body = this.replace(slot.group, slot.body, bodyMesh(positions, indices, this.stage.skin, cover));
    if (slot.seat) {
      slot.group.remove(slot.seat);
      disposeMesh(slot.seat);
      slot.seat = null;
    }
    if (seat) {
      slot.seat = seatMesh(seat);
      slot.group.add(slot.seat);
    }
    // A plaquinha fica um pouco acima da cabeça deste corpo.
    slot.body.geometry.computeBoundingBox();
    slot.label.position.y = (slot.body.geometry.boundingBox?.max.y ?? 1800) + 150;
  }

  /** A roupa de um tamanho e os acabamentos sobre ela. */
  setGarment(i: number, positions: Float32Array, indices: Uint32Array, color: string, decals: readonly Decal[], uv: Float32Array, parts: readonly ProvaPart[], trim: GarmentTrim, art: GarmentArt) {
    const slot = this.slots[i];
    if (!slot) return;
    slot.parts = parts;
    slot.color = color;
    const groups = garmentGroups(this.stage.fabrics, parts, indices.length / 3, color, this.quality);
    slot.garment = this.replace(slot.group, slot.garment, garmentMesh(positions, indices, groups, uv, this.quality, trim));
    slot.art.paint(art);
    if (slot.decals) {
      slot.group.remove(slot.decals.group);
      slot.decals.dispose();
    }
    slot.decals = new DecalLayer(decals);
    slot.group.add(slot.decals.group);
    slot.decals.update(slot.garment);
  }

  updateGarment(i: number, positions: Float32Array) {
    const slot = this.slots[i];
    if (slot?.garment && liftGarment(slot.garment, positions)) slot.decals?.update(slot.garment);
  }

  /** As estampas de um tamanho mudaram: a roupa fica como está. */
  setArt(i: number, art: GarmentArt) {
    const slot = this.slots[i];
    if (slot?.garment) slot.art.update(art);
  }

  /** As estampas são da vista Tecido: nas de mapa a arte cobriria as cores. */
  setArtVisible(visible: boolean) {
    this.stage.fabrics.setArtVisible(visible);
  }

  /** Cores por vértice de um tamanho (mapa); null volta à cor do tecido. */
  setMapColors(i: number, colors: Float32Array | null, fabricColor: string) {
    const slot = this.slots[i];
    if (!slot?.garment) return;
    slot.color = fabricColor;
    paintGarment(slot.garment, colors, fabricColor);
  }

  /** Qualidade do desenho; os materiais das roupas são refeitos (quem chama repinta depois). */
  setQuality(quality: RenderQuality) {
    if (quality === this.quality) return;
    this.quality = quality;
    this.stage.setQuality(quality);
    for (const slot of this.slots) {
      if (!slot.garment) continue;
      const old = slot.garment.material;
      const groups = garmentGroups(this.stage.fabrics, slot.parts, slot.garment.geometry.index!.count / 3, slot.color, quality);
      slot.garment.material = groups.map((g) => g.material);
      for (const m of Array.isArray(old) ? old : [old]) m.dispose();
      setGarmentQuality(slot.garment, quality);
      slot.art.paint();
    }
  }

  private clear() {
    for (const slot of this.slots) {
      slot.art.dispose();
      this.stage.world.remove(slot.group);
      disposeMesh(slot.body);
      disposeMesh(slot.seat);
      disposeMesh(slot.garment);
      slot.decals?.dispose();
      const material = slot.label.material;
      material.map?.dispose();
      material.dispose();
    }
    this.slots = [];
  }

  dispose() {
    this.clear();
    this.stage.dispose();
  }
}
