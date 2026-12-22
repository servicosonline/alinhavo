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
