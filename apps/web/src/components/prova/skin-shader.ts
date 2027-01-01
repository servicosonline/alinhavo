import * as THREE from "three";
import { hexToLinearRgb } from "../../lib/prova/colors";
import { BLOOD, MELANIN, NOISE_SIZE, SKIN_LOOKS, skinColor, skinNoise, skinScatter, type SkinToneId } from "../../lib/prova/skin";
import { SKIN } from "./body-shader";

/** Atributo do corpo realista: o lugar de cada ponto da pele no corpo como chegou (mm). Não anda com ele: os poros ficam presos à pele. */
export const SKIN_REST = "skinRest";
/** Atributo dos olhos: para onde o ponto aponta com o olho reto (`eyeDirections`); zero no resto do corpo. */
export const EYE_DIRECTION = "eyeDirection";

/** De quantos em quantos mm o desenho dos poros se repete, e o das manchas de cor e brilho (dois tamanhos). */
const PORE_TILE = 14;
const BROAD_TILE = 210;
const FINE_TILE = 58;
/** Fundo das linhas e dos poros, em mm. De olho. */
const PORE_DEPTH = 0.055;
/** Aspereza da pele (a de sempre é 0,85) e quanto ela varia de um lugar para o outro. De olho. */
const ROUGHNESS = 0.55;
const ROUGHNESS_SPREAD = 0.1;
/** Reflexo de frente da pele (índice de refração 1,4). */
const REFLECTANCE = 0.028;

/** Íris e pupila, pelo seno do ângulo a partir do meio do olho. */
const IRIS = 0.42;
const PUPIL = 0.16;

/** O que a pele e os olhos leem, um por palco (`Stage.skin`): mudar o tom ou desligar não refaz o shader. */
export type SkinUniforms = {
  /** 1 na vista Tecido em "alta": o corpo neutro esquenta perto da sombra (`patchSkinShader`). */
  skinAmount: { value: number };
  /** 1 com a pele nova à vista (`shownSkin`). */
  skinReal: { value: number };
  /** O que somar à cor do corpo neutro para dar o tom (linear). */
  skinShift: { value: THREE.Vector3 };
  skinScatter: { value: number };
  skinNoise: { value: THREE.Data3DTexture | null };
};

export const skinUniforms = (): SkinUniforms => ({
  skinAmount: { value: 0 },
  skinReal: { value: 0 },
  skinShift: { value: new THREE.Vector3() },
  skinScatter: { value: 1 },
  skinNoise: { value: null },
});

/** Põe o tom (null = o corpo neutro). O ruído dos poros fica para quando houver pele em cena (`ensurePores`). */
export function setSkinTone(uniforms: SkinUniforms, tone: SkinToneId | null, neutral: string) {
  const melanin = SKIN_LOOKS.find((l) => l.id === tone)?.melanin ?? null;
  uniforms.skinReal.value = melanin === null ? 0 : 1;
  if (melanin === null) return;
  const bare = hexToLinearRgb(neutral);
  const [r, g, b] = skinColor(melanin);
  uniforms.skinShift.value.set(r - bare[0]!, g - bare[1]!, b - bare[2]!);
  uniforms.skinScatter.value = skinScatter(melanin);
}

/** Faz o ruído dos poros, uma vez (até ~0,4 s): chame só com o corpo realista em cena e a pele à vista. */
export function ensurePores(uniforms: SkinUniforms) {
  if (uniforms.skinReal.value > 0) uniforms.skinNoise.value ??= noiseTexture();
}

function noiseTexture(): THREE.Data3DTexture {
  const texture = new THREE.Data3DTexture(skinNoise(), NOISE_SIZE, NOISE_SIZE, NOISE_SIZE);
  texture.format = THREE.RGFormat;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  // De longe os poros viram a média deles: somem sem cintilar.
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

const vec3 = (c: readonly number[]) => `vec3( ${c.map((x) => x.toFixed(4)).join(", ")} )`;

const FUNCTIONS = `
uniform float skinReal;
uniform vec3 skinShift;
uniform float skinScatter;
uniform sampler3D skinNoise;
varying vec3 vSkinRest;
varying vec3 vEyeDirection;
vec3 skinSmooth;

// Olho: o branco, a íris com fibras e a pupila, pintados pela direção do ponto. A pálpebra faz sombra em cima.
vec3 eyePaint( vec3 d ) {
  float r = length( d.xy );
  vec2 around = d.xy / max( r, 0.001 );
  float fiber = texture( skinNoise, vec3( around * 0.9, r * 0.5 ) ).g * 0.6 + texture( skinNoise, vec3( around * 2.3, r * 0.9 ) ).g * 0.4;
  float across = r / ${IRIS.toFixed(3)};
  vec3 iris = mix( vec3( 0.11, 0.045, 0.018 ), vec3( 0.045, 0.019, 0.009 ), smoothstep( 0.35, 0.95, across ) ) * ( 0.35 + 1.3 * smoothstep( 0.3, 0.75, fiber ) );
  iris *= 1.0 - 0.75 * smoothstep( 0.8, 1.0, across );
  iris *= smoothstep( ${(PUPIL - 0.012).toFixed(3)}, ${(PUPIL + 0.012).toFixed(3)}, r );
  vec3 white = mix( vec3( 0.5, 0.44, 0.4 ), vec3( 0.42, 0.24, 0.2 ), smoothstep( 0.5, 0.95, abs( d.x ) ) );
  vec3 color = mix( iris, white, smoothstep( 0.94, 1.05, across ) );
  return color * ( 1.0 - 0.55 * smoothstep( 0.0, 0.3, d.y ) ) * ( 1.0 - 0.3 * smoothstep( 0.16, 0.34, - d.y ) );
}

// O relevo dos poros: a inclinação da altura, em mm de verdade, vista na tela.
vec3 skinBump( vec3 facing, vec3 at, vec3 surface ) {
  vec3 dx = dFdx( at );
  vec3 dy = dFdy( at );
  float here = texture( skinNoise, at ).r;
  vec2 rise = ( vec2( texture( skinNoise, at + dx ).r, texture( skinNoise, at + dy ).r ) - here ) * ${PORE_DEPTH.toFixed(4)};
  vec3 sx = dFdx( surface );
  vec3 sy = dFdy( surface );
  vec3 r1 = cross( sy, facing );
  vec3 r2 = cross( facing, sx );
  float det = dot( sx, r1 );
  return normalize( abs( det ) * facing - sign( det ) * ( rise.x * r1 + rise.y * r2 ) );
}

// A beira da sombra: a luz que entrou ao lado sai ali, mais no vermelho.
vec3 skinShadow( float lit, float amount ) {
  return mix( vec3( lit ), pow( vec3( lit ), 1.0 - amount * skinScatter * vec3( 0.42, 0.1, 0.0 ) ), amount );
}
`;

/**
 * Pele e olhos de perto, por cima de `patchSkinShader` (chame depois dele): tom pela melanina, manchas de cor,
 * poros, brilho que varia e a luz que entra e sai mais adiante. A luz direta já chega cortada pela sombra, então
 * o espalhamento fica no lado iluminado, onde o vermelho cai mais devagar que o verde e o azul. Nada acende por
 * conta própria: na foto da cena parada a luz ambiente é somada à parte. Com `skinReal` 0 o desenho é o de antes.
 */
export function patchRealSkin(shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }, uniforms: SkinUniforms) {
  const swap = (source: string, from: string, to: string) => {
    if (source.split(from).length !== 2) throw new Error(`O shader do three mudou: não achei "${from}".`);
    return source.replace(from, () => to);
  };
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = swap(
    swap(shader.vertexShader, "#include <common>", `#include <common>\nattribute vec3 ${SKIN_REST};\nattribute vec3 ${EYE_DIRECTION};\nvarying vec3 vSkinRest;\nvarying vec3 vEyeDirection;`),
    `vSkin = ${SKIN};`,
    `vSkin = ${SKIN};\nvSkinRest = ${SKIN_REST};\nvEyeDirection = ${EYE_DIRECTION};`,
  );
  let fragment = swap(shader.fragmentShader, "#include <common>", `#include <common>${FUNCTIONS}`);
  fragment = swap(
    fragment,
    "#include <color_fragment>",
    `#include <color_fragment>
float skin = skinReal * vSkin;
float eye = skinReal * step( 0.25, dot( vEyeDirection, vEyeDirection ) );
float oily = 0.5;
if ( skinReal > 0.0 ) {
  float broad = texture( skinNoise, vSkinRest / ${BROAD_TILE.toFixed(1)} ).g - 0.5;
  float fine = texture( skinNoise, vSkinRest / ${FINE_TILE.toFixed(1)} + 0.37 ).g - 0.5;
  oily = clamp( 0.5 + broad * 1.6 + fine, 0.0, 1.0 );
  diffuseColor.rgb += skin * skinShift;
  diffuseColor.rgb *= mix( vec3( 1.0 ), exp( - ( broad * 0.1 + fine * 0.05 ) * ${vec3(MELANIN)} - ( fine * 0.16 - broad * 0.14 ) * ${vec3(BLOOD)} ), skin );
  diffuseColor.rgb = mix( diffuseColor.rgb, eyePaint( normalize( vEyeDirection + vec3( 0.0, 0.0, 1e-5 ) ) ), eye );
}`,
  );
  fragment = swap(
    fragment,
    "#include <roughnessmap_fragment>",
    `#include <roughnessmap_fragment>
roughnessFactor = mix( roughnessFactor, ${ROUGHNESS.toFixed(3)} + ${ROUGHNESS_SPREAD.toFixed(3)} * ( 0.5 - oily ) * 2.0, skin );
roughnessFactor = mix( roughnessFactor, 0.1, eye );`,
  );
  fragment = swap(
    fragment,
    "#include <normal_fragment_maps>",
    `#include <normal_fragment_maps>
skinSmooth = normal;
if ( skinReal > 0.0 ) normal = normalize( mix( normal, skinBump( normal, vSkinRest / ${PORE_TILE.toFixed(1)}, - vViewPosition * 1000.0 ), skin ) );`,
  );
  fragment = swap(
    fragment,
    "#include <lights_physical_fragment>",
    `#include <lights_physical_fragment>
material.specularColor = mix( material.specularColor, vec3( ${REFLECTANCE.toFixed(3)} ), max( skin, eye ) );
material.specularColorBlended = mix( material.specularColorBlended, vec3( ${REFLECTANCE.toFixed(3)} ), max( skin, eye ) );`,
  );
  fragment = swap(fragment, "float warm = skinAmount * vSkin", "float warm = ( 1.0 - skinReal ) * skinAmount * vSkin");
  fragment = swap(
    fragment,
    "reflectedLight.directDiffuse += irradiance * diffuseBRDF",
    `float smoothNL = dot( skinSmooth, directLight.direction );
	vec3 entering = saturate( mix( vec3( smoothNL ), vec3( dot( geometryNormal, directLight.direction ) ), vec3( 0.15, 0.5, 0.8 ) ) );
	vec3 grazing = 1.0 - entering;
	entering *= 1.0 + skinScatter * vec3( 1.15, 0.3, 0.08 ) * grazing * grazing * grazing;
	reflectedLight.directDiffuse += mix( irradiance, entering * directLight.color, skinReal * vSkin ) * diffuseBRDF`,
  );
  // A sombra das luzes direcionais (as três do palco).
  const shadow = "directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;";
  const lights = swap(THREE.ShaderChunk.lights_fragment_begin, shadow, `${shadow.replace("*= (", "*= skinShadow( (").replace(": 1.0;", ": 1.0, skin );")}`);
  shader.fragmentShader = swap(fragment, "#include <lights_fragment_begin>", lights);
}
