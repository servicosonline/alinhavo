import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BODY_DEPTH_BACK, patchBodyShader, patchSkinShader } from "./body-shader";

describe("shader do corpo", () => {
  it("muda só a profundidade, depois da projeção do three", () => {
    const shader = { vertexShader: THREE.ShaderLib.standard.vertexShader };
    patchBodyShader(shader);
    const at = shader.vertexShader.indexOf("#include <project_vertex>");
    expect(shader.vertexShader.indexOf("gl_Position.z = bodyBack.z")).toBeGreaterThan(at);
    expect(shader.vertexShader).not.toMatch(/gl_Position\.(x|y|w)\s*=|gl_Position\s*=/);
    // O trecho usa a posição na câmera que o three calcula ali.
    expect(THREE.ShaderChunk.project_vertex).toContain("vec4 mvPosition");
  });

  it("cobre o que o tecido entra no ombro (6 mm), com folga pequena", () => {
    expect(BODY_DEPTH_BACK).toBeGreaterThan(0.006);
    expect(BODY_DEPTH_BACK).toBeLessThanOrEqual(0.012);
  });

  it("avisa se o shader do three mudar", () => {
    expect(() => patchBodyShader({ vertexShader: "" })).toThrow(/shader do three mudou/);
  });

  it("a pele esquenta só na luz direta, e o relevo do three continua achado", () => {
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
    const amount = { value: 1 };
    const shader = { vertexShader, fragmentShader, uniforms: {} as Record<string, THREE.IUniform> };
    patchBodyShader(shader);
    patchSkinShader(shader, amount);
    expect(shader.uniforms.skinAmount).toBe(amount);
    expect(shader.fragmentShader.split("skinAmount * vSkin")).toHaveLength(2);
    expect(shader.fragmentShader).toMatch(/directDiffuse \+= irradiance \* diffuseBRDF \* \( 1\.0 - F \) \* mix/);
    expect(() => patchSkinShader({ vertexShader: "", fragmentShader: "", uniforms: {} }, amount)).toThrow(/shader do three mudou/);
    // A cor quente não clareia nem escurece (luminância 1).
    const [r, g, b] = /mix\( vec3\( 1\.0 \), vec3\( ([\d.]+), ([\d.]+), ([\d.]+) \)/.exec(shader.fragmentShader)!.slice(1).map(Number) as [number, number, number];
    expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeCloseTo(1, 2);
  });
});
