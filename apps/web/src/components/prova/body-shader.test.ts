import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BODY_DEPTH_BACK, patchBodyShader } from "./body-shader";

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
});
