import * as THREE from "three";
import type { FabricId } from "@/lib/prova/protocol";
import type { RenderQuality } from "@/lib/prova/quality";
import { BACK_LAYERS, FABRIC_LOOK, HEATHER_SIZE, heatherColor, heightToNormal, sheenTint, WEAVE_SIZE, weaveStrength, weaveTile, writeWeaveTone } from "@/lib/prova/weave";
import { WRINKLE_MM, WRINKLE_SIZE, wrinkleHeight, wrinkleStrength } from "@/lib/prova/wrinkles";
import { TRIM_FAR } from "@alinhavo/cloth";
import { ArtImages, type ArtSheet } from "./art-sheet";
import { patchArtShader, patchFabricShader } from "./fabric-shader";

/** Textura de cor do tecido (o mesclado), guardada em `userData` do material (a vista "Fio" troca o `map` e volta para ela). */
export const WEAVE_MAP_KEY = "weaveMap";

/** Onde o material guarda o mapa das bordas da roupa que o veste (`setTrimMap`). */
const TRIM_KEY = "trim";
type TrimUniforms = { map: { value: THREE.Texture }; texel: { value: THREE.Vector2 } };

/** Marca no material do tecido fino, que a luz de trás atravessa (`BackLight`). */
export const SHEER_KEY = "sheer";

/** Onde o material guarda a folha de arte da roupa que o veste (`setArtSheet`). */
const ART_KEY = "art";
type ArtUniforms = { map: { value: THREE.Texture }; size: { value: THREE.Vector2 }; none: THREE.Texture };

/** Liga a folha de arte da roupa ao material dela (não refaz o shader); null: nenhuma estampa. */
export function setArtSheet(material: THREE.Material, sheet: ArtSheet | null) {
  const art = material.userData[ART_KEY] as ArtUniforms | undefined;
  if (!art) return;
  art.map.value = sheet?.texture ?? art.none;
  if (sheet) art.size.value.copy(sheet.size);
}

/** Mapa de distâncias às bordas (x = costura, y = dobra da barra, em mm) como textura. */
export function trimTexture(map: { data: Float32Array; width: number; height: number }): THREE.DataTexture {
  const half = new Uint16Array(map.data.length);
  for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(map.data[i]!);
  const texture = new THREE.DataTexture(half, map.width, map.height, THREE.RGFormat, THREE.HalfFloatType);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Liga o mapa das bordas da roupa ao material dela (não refaz o shader). */
export function setTrimMap(material: THREE.Material, texture: THREE.DataTexture) {
  const trim = material.userData[TRIM_KEY] as TrimUniforms | undefined;
  if (!trim) return;
  trim.map.value = texture;
  trim.texel.value.set(1 / texture.image.width, 1 / texture.image.height);
}

/** Um ponto transparente: roupa sem estampa, ou com a folha ainda por pintar. */
function emptyArt(): THREE.DataTexture {
  const texture = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  texture.needsUpdate = true;
  return texture;
}

type WeaveTextures = { normal: THREE.DataTexture; color: THREE.DataTexture; wrinkle: THREE.DataTexture };

/**
 * Cor do brilho (sheen) para a cor do material: a do tecido clareada e
 * abaixo do branco (`sheenTint`). Cor branca no material (mapa de pressão,
 * grade do fio, foto do tecido) ganha o brilho neutro do branco.
 */
export function setSheenColor(material: THREE.Material, color: THREE.ColorRepresentation) {
  const m = material as THREE.MeshPhysicalMaterial;
  if (!m.isMeshPhysicalMaterial) return;
  const c = new THREE.Color(color);
  const [r, g, b] = sheenTint([c.r, c.g, c.b]);
  m.sheenColor.setRGB(r, g, b);
}

/**
 * Materiais de tecido da Prova. As texturas da trama são geradas uma vez por
 * tecido (por palco) e divididas entre os materiais; cada malha ganha
 * materiais próprios (a pintura dos mapas muda cor e `vertexColors` de cada
 * um). Os materiais vão embora com a malha (`disposeMesh`); as texturas, no
 * `dispose` daqui.
 */
export class FabricLibrary {
  private textures = new Map<FabricId, WeaveTextures>();
  /** Força das rugas e do tom da trama, os mesmos em todos os materiais (mudar não refaz nada). */
  private wrinkleAmount = { value: 0 };
  private weaveTone = { value: 0 };
  /** Sem bordas (tudo longe), até a roupa ligar o mapa dela. */
  private noTrim = trimTexture({ data: new Float32Array([TRIM_FAR, TRIM_FAR]), width: 1, height: 1 });
  /** 1 na vista Tecido; nas de mapa (Pressão, Folga, Fio) a arte some, para a cor ser lida contra a legenda. */
  private artAmount = { value: 1 };
  /** Folha vazia, até a roupa ligar a dela. */
  private noArt = emptyArt();
  /** As imagens das estampas já abertas. */
  readonly artImages = new ArtImages();
  /** Foto do tecido cadastrado (cor e estampa de verdade), só no molde em prova. */
  private photo: THREE.Texture | null = null;

  constructor(
    private maxAnisotropy = 1,
    /** As entradas da luz de trás (`BackLight.uniforms`). */
    private backLight: Record<string, THREE.IUniform> = {},
  ) {}

  /** Troca a foto do tecido (a anterior é descartada). Quem chama refaz os materiais. */
  setPhoto(photo: THREE.Texture | null) {
    if (this.photo && this.photo !== photo) this.photo.dispose();
    this.photo = photo;
  }

  /** Na vista Tecido, o tom da trama e as rugas (0 = sem); nas vistas de mapa, nenhum dos dois. */
  setSurface(fabricView: boolean, wrinkles: number) {
    this.weaveTone.value = fabricView ? 1 : 0;
    this.wrinkleAmount.value = wrinkles;
  }

  setArtVisible(visible: boolean) {
    this.artAmount.value = visible ? 1 : 0;
  }

  /** A folha de arte que o material lê e as entradas dela no shader. */
  private art(material: THREE.Material) {
    const art: ArtUniforms = { map: { value: this.noArt }, size: { value: new THREE.Vector2(1, 1) }, none: this.noArt };
    material.userData[ART_KEY] = art;
    return { artMap: art.map, artSize: art.size, artAmount: this.artAmount };
  }

  /** `usePhoto`: a roupa do molde em prova, que veste a foto do tecido (se houver) no lugar do mesclado. */
  material(fabric: FabricId, color: string, quality: RenderQuality, usePhoto = false): THREE.MeshStandardMaterial {
    const look = FABRIC_LOOK[fabric];
    const photo = usePhoto ? this.photo : null;
    if (quality === "leve") {
      const material = new THREE.MeshStandardMaterial({ color, roughness: look.roughness, side: THREE.DoubleSide, map: photo });
      if (photo) material.userData[WEAVE_MAP_KEY] = photo;
      const art = this.art(material);
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, art);
        patchArtShader(shader, false);
      };
      material.customProgramCacheKey = () => "tecido-leve";
      return material;
    }
    const tex = this.weave(fabric);
    const map = photo ?? tex.color;
    const material = new THREE.MeshPhysicalMaterial({
      color,
      roughness: look.roughness,
      sheen: look.sheen,
      sheenRoughness: look.sheenRoughness,
      map,
      normalMap: tex.normal,
      normalScale: new THREE.Vector2(look.normalScale, look.normalScale),
      side: THREE.DoubleSide,
      // Ver através: só o chiffon.
      transmission: look.transmission ?? 0,
    });
    const sheer = look.through !== undefined;
    material.userData[SHEER_KEY] = sheer;
    const trim: TrimUniforms = { map: { value: this.noTrim }, texel: { value: new THREE.Vector2(1, 1) } };
    material.userData[TRIM_KEY] = trim;
    const art = this.art(material);
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, art);
      shader.uniforms.trimMap = trim.map;
      shader.uniforms.trimTexel = trim.texel;
      shader.uniforms.wrinkleMap = { value: tex.wrinkle };
      shader.uniforms.wrinkleAmount = this.wrinkleAmount;
      shader.uniforms.weaveTone = this.weaveTone;
      // A foto já traz a cor da trama dela.
      shader.uniforms.weaveDetail = { value: photo ? 0 : 1 };
      shader.uniforms.sheenAmount = { value: look.sheen };
      if (sheer) Object.assign(shader.uniforms, this.backLight, { through: { value: look.through! ** BACK_LAYERS } });
      patchFabricShader(shader, sheer);
    };
    material.customProgramCacheKey = () => (sheer ? "tecido-fino" : "tecido");
    setSheenColor(material, photo ? 0xffffff : color);
    // Na sombra, só o lado de dentro da roupa (as normais apontam para fora, `orientOutward`):
    // assim ela recebe sombra das dobras, dos braços e do corpo sem se sombrear inteira.
    material.shadowSide = THREE.BackSide;
    material.userData[WEAVE_MAP_KEY] = map;
    return material;
  }

  private weave(fabric: FabricId): WeaveTextures {
    const cached = this.textures.get(fabric);
    if (cached) return cached;
    const look = FABRIC_LOOK[fabric];
    const tile = weaveTile(look.weave, look.threads, WEAVE_SIZE, look.irregular);
    const pixels = heightToNormal(tile.height, WEAVE_SIZE, weaveStrength(look.threads));
    writeWeaveTone(pixels, tile, look.weftTone);
    const normal = this.texture(pixels, WEAVE_SIZE, look.tileMm, THREE.NoColorSpace);
    // Cada tecido com a sua semente: dois tecidos lado a lado no look não repetem o mesmo desenho.
    const seed = fabric.length * 31 + fabric.charCodeAt(0);
    const color = this.texture(heatherColor(HEATHER_SIZE, look.heatherStreaks, look.heather, seed), HEATHER_SIZE, look.heatherMm, THREE.SRGBColorSpace);
    // O mesclado lê o segundo UV (`uv1`): o do molde deslocado por parte (`heatherOffsets`).
    color.channel = 1;
    const folds = heightToNormal(wrinkleHeight(look.wrinkle, seed), WRINKLE_SIZE, wrinkleStrength(look.wrinkle.heightMm));
    const wrinkle = this.texture(folds, WRINKLE_SIZE, WRINKLE_MM, THREE.NoColorSpace);
    const out = { normal, color, wrinkle };
    this.textures.set(fabric, out);
    return out;
  }

  private texture(data: Uint8Array, size: number, tileMm: number, colorSpace: THREE.ColorSpace): THREE.DataTexture {
    const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    texture.colorSpace = colorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    // O UV da roupa está em mm de tecido: um ladrilho a cada tileMm.
    texture.repeat.set(1 / tileMm, 1 / tileMm);
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = this.maxAnisotropy;
    texture.needsUpdate = true;
    return texture;
  }

  dispose() {
    this.noTrim.dispose();
    this.noArt.dispose();
    this.photo?.dispose();
    this.photo = null;
    for (const t of this.textures.values()) {
      t.normal.dispose();
      t.color.dispose();
      t.wrinkle.dispose();
    }
    this.textures.clear();
  }
}
