import * as THREE from "three";

/** Quanto o corpo é desenhado mais para o fundo, em metros (a cena é em metros). */
export const BODY_DEPTH_BACK = 0.01;

/**
 * Desenha o corpo 1 cm mais para o fundo, **só na profundidade**: nem o contorno nem o lugar dele na tela mudam.
 * Os triângulos do tecido são planos (30 mm na Prévia) e, onde o corpo curva muito, como na beira do ombro,
 * entram até 6 mm nele, além do que o `GARMENT_LIFT` cobre: a pele aparecia através da blusa. A simulação e os
 * mapas não mudam.
 */
export function patchBodyShader(shader: { vertexShader: string }) {
  const hook = "#include <project_vertex>";
  if (shader.vertexShader.split(hook).length !== 2) throw new Error(`O shader do three mudou: não achei "${hook}".`);
  shader.vertexShader = shader.vertexShader.replace(
    hook,
    () => `${hook}
vec4 bodyBack = projectionMatrix * vec4( mvPosition.xy, mvPosition.z - ${BODY_DEPTH_BACK.toFixed(4)}, 1.0 );
gl_Position.z = bodyBack.z / bodyBack.w * gl_Position.w;`,
  );
}

/** Atributo do corpo realista: 1 = pele, 0 = coberto pelo body neutro. */
export const SKIN = "skin";

/** Até que inclinação da luz a pele esquenta (cosseno; 0 = de raspão) e a cor ali, com a mesma claridade. De olho. */
const WARM_REACH = 0.9;
const WARM = "vec3( 1.4, 0.9, 0.8 )";

/**
 * Pele do corpo realista: perto da passagem para a sombra a luz entra na pele e sai avermelhada. Sem isso ela
 * escurece em cinza, como plástico. Só a cor muda (a claridade é a mesma), e só com `amount` 1 (vista Tecido em "alta").
 */
export function patchSkinShader(shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }, amount: THREE.IUniform<number>) {
  const swap = (source: string, from: string, to: string) => {
    if (source.split(from).length !== 2) throw new Error(`O shader do three mudou: não achei "${from}".`);
    return source.replace(from, () => to);
  };
  shader.uniforms.skinAmount = amount;
  shader.vertexShader = swap(
    swap(shader.vertexShader, "#include <common>", `#include <common>\nattribute float ${SKIN};\nvarying float vSkin;`),
    "#include <uv_vertex>",
    `#include <uv_vertex>\nvSkin = ${SKIN};`,
  );
  const lights = swap(
    THREE.ShaderChunk.lights_physical_pars_fragment,
    "reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );",
    `float warm = skinAmount * vSkin * ( 1.0 - smoothstep( 0.0, ${WARM_REACH.toFixed(2)}, dotNL ) );
	reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F ) * mix( vec3( 1.0 ), ${WARM}, warm );`,
  );
  shader.fragmentShader = swap(shader.fragmentShader, "#include <lights_physical_pars_fragment>", `uniform float skinAmount;\nvarying float vSkin;\n${lights}`);
}
