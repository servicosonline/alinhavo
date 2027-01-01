import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { patchBodyShader, patchSkinShader } from "./body-shader";
import { ensurePores, EYE_DIRECTION, patchRealSkin, setSkinTone, SKIN_REST, skinUniforms } from "./skin-shader";

type Shader = { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> };

const patched = () => {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
  const shader: Shader = { vertexShader, fragmentShader, uniforms: {} };
  const uniforms = skinUniforms();
  patchBodyShader(shader);
  patchSkinShader(shader, uniforms.skinAmount);
  patchRealSkin(shader, uniforms);
  return { shader, uniforms };
};

describe("pele e olhos do corpo realista", () => {
  it("acha no three de hoje todos os trechos que troca", () => {
    const { shader, uniforms } = patched();
    expect(shader.uniforms.skinReal).toBe(uniforms.skinReal);
    for (const name of [SKIN_REST, EYE_DIRECTION]) expect(shader.vertexShader).toContain(`attribute vec3 ${name};`);
    // A pele entra antes da luz, na ordem em que o three monta a cor, o brilho e o relevo.
    const order = ["diffuseColor.rgb += skin * skinShift", "roughnessFactor = mix( roughnessFactor", "skinSmooth = normal;", "material.specularColorBlended = mix", "skinShadow( ( directLight.visible"].map((s) => shader.fragmentShader.lastIndexOf(s));
    expect(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1]!))).toBe(true);
    // O brilho de frente que o three usa na luz direta é o que a pele troca.
    expect(THREE.ShaderChunk.lights_physical_pars_fragment).toContain("material.specularColorBlended");
  });

  it("avisa se o shader do three mudar", () => {
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
    const without = (piece: string) => {
      const shader: Shader = { vertexShader, fragmentShader: fragmentShader.replace(piece, ""), uniforms: {} };
      const uniforms = skinUniforms();
      patchSkinShader(shader, uniforms.skinAmount);
      return () => patchRealSkin(shader, uniforms);
    };
    for (const chunk of ["color_fragment", "roughnessmap_fragment", "normal_fragment_maps", "lights_physical_fragment", "lights_fragment_begin"]) {
      expect(without(`#include <${chunk}>`)).toThrow(/shader do three mudou/);
    }
    // Sem `patchSkinShader` antes, também.
    expect(() => patchRealSkin({ vertexShader, fragmentShader, uniforms: {} }, skinUniforms())).toThrow(/shader do three mudou/);
  });

  it("o tom liga e desliga pelos uniforms, e o corpo neutro não faz o ruído", () => {
    const uniforms = skinUniforms();
    setSkinTone(uniforms, null, "#dcd5cc");
    ensurePores(uniforms);
    expect(uniforms.skinReal.value).toBe(0);
    expect(uniforms.skinNoise.value).toBeNull();
    setSkinTone(uniforms, "media", "#dcd5cc");
    // O manequim também recebe o tom, mas não tem pele: os poros esperam.
    expect(uniforms.skinNoise.value).toBeNull();
    ensurePores(uniforms);
    const noise = uniforms.skinNoise.value;
    expect(uniforms.skinReal.value).toBe(1);
    expect(uniforms.skinShift.value.x).toBeLessThan(0);
    setSkinTone(uniforms, "neutra", "#dcd5cc");
    expect(uniforms.skinReal.value).toBe(0);
    setSkinTone(uniforms, "clara", "#dcd5cc");
    ensurePores(uniforms);
    expect(uniforms.skinNoise.value).toBe(noise);
  });
});
