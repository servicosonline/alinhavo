import * as THREE from "three";
import { TRIM_TEXEL_MM } from "@alinhavo/cloth";
import { SHEEN_GAIN, SHEEN_LIGHTEN } from "../../lib/prova/weave";
import { WRINKLE_MM } from "../../lib/prova/wrinkles";

/** Atributo da malha com o lugar no tecido, em mm, deslocado por parte (o das rugas). */
export const CLOTH_UV = "clothUv";

/** Atributo da malha com o lugar no mapa de distâncias da parte (`garmentTrim`). */
export const TRIM_UV = "trimUv";

/** Atributo da malha com o lugar na folha de arte, em mm (`artUv`; negativo = parte sem estampa). */
export const ART_UV = "artUv";

/** Atributo da malha com a sombra das dobras (a oclusão, 0 a 1): a tinta cobre a cor do tecido, não a sombra. */
export const FOLD_SHADE = "foldShade";

/**
 * A arte impressa no ponto (`paintArtSheet`): cor linear e quanto cobre. A folha vem em sRGB com o alfa
 * multiplicado: divide antes de converter. Só do lado de fora: pela gola não se vê a arte das costas.
 */
const ART_FUNCTION = `
uniform sampler2D artMap;
uniform vec2 artSize;
uniform float artAmount;
varying vec2 vArtUv;
vec4 clothArt() {
  vec4 ink = texture2D( artMap, vArtUv / artSize );
  bool outside = gl_FrontFacing;
  #ifdef FLIP_SIDED
    outside = ! outside;
  #endif
  if ( ! outside || vArtUv.x < 0.0 || ink.a < 0.004 ) return vec4( 0.0 );
  vec3 color = min( ink.rgb / ink.a, vec3( 1.0 ) );
  color = mix( pow( ( color + 0.055 ) / 1.055, vec3( 2.4 ) ), color / 12.92, vec3( lessThanEqual( color, vec3( 0.04045 ) ) ) );
  return vec4( color, ink.a * artAmount );
}`;

/**
 * O sulco da costura e o degrau da barra dobrada, em mm no tecido (valores de olho). `clothTrim` lê a
 * distância no mapa e dá a inclinação do relevo e o quanto escurece. Quando o detalhe fica menor que um
 * pixel (`pixel`, em mm no tecido), ele alarga e enfraquece na mesma medida: some sem cintilar. O lugar
 * no mapa é lido dentro do triângulo (`centroid`), senão a silhueta leria a parte vizinha.
 */
const TRIM_FUNCTION = `
uniform sampler2D trimMap;
uniform vec2 trimTexel;
centroid varying vec2 vTrimUv;
vec3 clothTrim() {
  vec2 at = texture2D( trimMap, vTrimUv ).xy;
  vec2 fw = fwidth( vWrinkleUv ) * ${WRINKLE_MM.toFixed(1)};
  float pixel = max( fw.x, fw.y );
  vec2 du = texture2D( trimMap, vTrimUv + vec2( trimTexel.x * 0.5, 0.0 ) ).xy - texture2D( trimMap, vTrimUv - vec2( trimTexel.x * 0.5, 0.0 ) ).xy;
  vec2 dv = texture2D( trimMap, vTrimUv + vec2( 0.0, trimTexel.y * 0.5 ) ).xy - texture2D( trimMap, vTrimUv - vec2( 0.0, trimTexel.y * 0.5 ) ).xy;
  vec2 seamDir = vec2( du.x, dv.x ) / ${TRIM_TEXEL_MM.toFixed(1)};
  vec2 hemDir = vec2( du.y, dv.y ) / ${TRIM_TEXEL_MM.toFixed(1)};
  float seamWide = max( 1.8, pixel );
  float seam = at.x / seamWide;
  float groove = exp( - seam * seam ) * 1.8 / seamWide;
  float hemWide = max( 1.6, pixel );
  float hem = at.y / hemWide;
  float ledge = exp( - hem * hem ) * 1.6 / hemWide;
  float below = ( at.y - 1.2 ) / hemWide;
  vec2 slope = seamDir * ( 0.9 * seam * groove ) - hemDir * ( 0.35 * ledge );
  float shade = 1.0 - 0.4 * groove - 0.22 * exp( - below * below ) * 1.6 / hemWide;
  return vec3( slope, shade );
}`;

/**
 * A luz de trás que atravessa o tecido fino e sai espalhada pela frente, com a cor do fio mais viva (ela passa por
 * dentro dele). O mapa (`BackLight`) diz o que a tapa antes; a borda sai macia pela média de 16 pontos.
 */
const BACK_FUNCTION = `
uniform sampler2D backMap;
uniform vec3 backDirection;
uniform vec3 backColor;
uniform float through;
varying vec3 vBackCoord;
vec3 clothBackLight( vec3 cloth, vec3 facing ) {
  float lit = max( - dot( facing, backDirection ), 0.0 );
  if ( lit == 0.0 || backColor.r + backColor.g + backColor.b == 0.0 ) return vec3( 0.0 );
  vec2 texel = 1.0 / vec2( textureSize( backMap, 0 ) );
  float open = 0.0;
  for ( int i = 0; i < 16; i ++ ) {
    vec2 at = vBackCoord.xy + ( vec2( float( i % 4 ), float( i / 4 ) ) - 1.5 ) * texel;
    open += step( vBackCoord.z, textureLod( backMap, at, 0.0 ).r );
  }
  float top = max( max( cloth.r, cloth.g ), max( cloth.b, 0.001 ) );
  return cloth * sqrt( cloth / top ) * backColor * lit * through * open / 16.0 * RECIPROCAL_PI;
}`;

const replaceOnce = (source: string, from: string, to: string) => {
  if (source.split(from).length !== 2) throw new Error(`O shader do three mudou: não achei "${from}".`);
  return source.replace(from, () => to);
};

/**
 * A normal lida dentro do triângulo: na borda arredondada ela gira meia-volta em menos de um pixel, e o
 * antisserrilhado a extrapolaria para fora (pontos claros e escuros ao longo da barra).
 */
const centroidNormal = (chunk: string) => replaceOnce(chunk, "varying vec3 vNormal;", "centroid varying vec3 vNormal;");

/**
 * Imprime a arte na cor do tecido, logo depois de ela ficar pronta (mesclado, look, lavagem) e antes da
 * trama e das costuras. `folds`: a sombra das dobras vem na cor por vértice, que a tinta cobriria, então
 * a tinta a recebe à parte (só em "alta"). Sozinha, serve ao tecido liso da qualidade "leve".
 */
export function patchArtShader(shader: { vertexShader: string; fragmentShader: string }, folds: boolean) {
  const attributes = `attribute vec2 ${ART_UV};\nvarying vec2 vArtUv;${folds ? `\nattribute float ${FOLD_SHADE};\nvarying float vFoldShade;` : ""}`;
  shader.vertexShader = replaceOnce(
    replaceOnce(shader.vertexShader, "#include <common>", `#include <common>\n${attributes}`),
    "#include <uv_vertex>",
    `#include <uv_vertex>\nvArtUv = ${ART_UV};${folds ? `\nvFoldShade = ${FOLD_SHADE};` : ""}`,
  );
  shader.fragmentShader = replaceOnce(
    replaceOnce(shader.fragmentShader, "#include <common>", `#include <common>${folds ? "\nvarying float vFoldShade;" : ""}${ART_FUNCTION}`),
    "#include <color_fragment>",
    `#include <color_fragment>\nvec4 art = clothArt();\ndiffuseColor.rgb = mix( diffuseColor.rgb, art.rgb${folds ? " * vFoldShade" : ""}, art.a );`,
  );
}

/**
 * Junta ao shader do three a arte impressa (`patchArtShader`), as rugas (somadas ao relevo da trama: o three só aceita um mapa de
 * normais), o tom da trama (canal alfa do mapa dela) e as bordas (`clothTrim`: emenda e barra). `weaveTone` 0 apaga tudo: nas
 * vistas de mapa a cor é lida contra a legenda, sem sombra de fio por cima. `sheer`: a luz de trás o atravessa.
 */
export function patchFabricShader(shader: { vertexShader: string; fragmentShader: string }, sheer = false) {
  shader.vertexShader = replaceOnce(
    replaceOnce(replaceOnce(shader.vertexShader, "#include <normal_pars_vertex>", centroidNormal(THREE.ShaderChunk.normal_pars_vertex)), "#include <common>", `#include <common>\nattribute vec2 ${CLOTH_UV};\nvarying vec2 vWrinkleUv;\nattribute vec2 ${TRIM_UV};\ncentroid varying vec2 vTrimUv;`),
    "#include <uv_vertex>",
    `#include <uv_vertex>\nvWrinkleUv = ${CLOTH_UV} / ${WRINKLE_MM.toFixed(1)};\nvTrimUv = ${TRIM_UV};`,
  );
  const normal = replaceOnce(
    THREE.ShaderChunk.normal_fragment_maps,
    "mapN.xy *= normalScale;",
    "mapN.xy *= normalScale * weaveTone;\n\tmapN.xy += ( wrinkle.xy / wrinkle.z ) * wrinkleAmount;\n\tmapN.xy -= trim.xy * weaveTone;",
  );
  let fragment = replaceOnce(
    replaceOnce(shader.fragmentShader, "#include <normal_pars_fragment>", centroidNormal(THREE.ShaderChunk.normal_pars_fragment)),
    "#include <common>",
    `#include <common>\nuniform sampler2D wrinkleMap;\nuniform float wrinkleAmount;\nuniform float weaveTone;\nuniform float weaveDetail;\nuniform float sheenAmount;\nvarying vec2 vWrinkleUv;${TRIM_FUNCTION}`,
  );
  fragment = replaceOnce(
    fragment,
    "#include <color_fragment>",
    "#include <color_fragment>\nvec3 wrinkle = texture2D( wrinkleMap, vWrinkleUv ).xyz * 2.0 - 1.0;\ndiffuseColor.rgb *= 1.0 + weaveTone * mix( weaveDetail, 1.0, art.a ) * ( texture2D( normalMap, vNormalMapUv ).a * 2.0 - 1.0 );\nvec3 trim = clothTrim();\ndiffuseColor.rgb *= mix( 1.0, trim.z, weaveTone );",
  );
  // O brilho do tecido também toma a cor da tinta (`sheenTint`), senão a arte escura fica leitosa de lado.
  fragment = replaceOnce(
    fragment,
    "#include <lights_physical_fragment>",
    `#include <lights_physical_fragment>\n#ifdef USE_SHEEN\n\tmaterial.sheenColor = mix( material.sheenColor, mix( art.rgb, vec3( 1.0 ), ${SHEEN_LIGHTEN} ) * ${SHEEN_GAIN} * sheenAmount, art.a );\n#endif`,
  );
  shader.fragmentShader = replaceOnce(fragment, "#include <normal_fragment_maps>", normal);
  if (sheer) {
    shader.vertexShader = replaceOnce(
      replaceOnce(shader.vertexShader, "#include <common>", "#include <common>\nuniform mat4 backMatrix;\nvarying vec3 vBackCoord;"),
      "#include <project_vertex>",
      "#include <project_vertex>\nvBackCoord = ( backMatrix * modelMatrix * vec4( transformed, 1.0 ) ).xyz;",
    );
    // Depois da transparência do chiffon, que trocaria esta luz pelo que se vê através dele.
    shader.fragmentShader = replaceOnce(
      replaceOnce(shader.fragmentShader, "#include <common>", `#include <common>${BACK_FUNCTION}`),
      "#include <transmission_fragment>",
      "#include <transmission_fragment>\ntotalDiffuse += weaveTone * clothBackLight( material.diffuseColor, transformNormalByInverseViewMatrix( normal, viewMatrix ) );",
    );
  }
  // Por último: a arte entra antes do que foi posto acima no mesmo lugar.
  patchArtShader(shader, true);
}
