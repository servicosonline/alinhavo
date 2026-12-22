import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CLOTH_UV, patchFabricShader } from "./fabric-shader";

describe("shader do tecido", () => {
  it("acha no shader desta versão do three todos os pontos que troca", () => {
    const { vertexShader, fragmentShader } = THREE.ShaderLib.physical;
    const shader = { vertexShader, fragmentShader };
    patchFabricShader(shader);
    expect(shader.vertexShader).toContain(`attribute vec2 ${CLOTH_UV};`);
    expect(shader.fragmentShader).toContain("* wrinkleAmount;");
    // As rugas entram depois da força da trama e antes de a normal ser usada.
    expect(shader.fragmentShader.indexOf("wrinkleAmount;", shader.fragmentShader.indexOf("mapN.xy *= normalScale * weaveTone;"))).toBeLessThan(
      shader.fragmentShader.indexOf("normal = normalize( tbn * mapN );"),
    );
  });

  it("avisa em vez de desenhar errado se o shader do three mudar", () => {
    expect(() => patchFabricShader({ vertexShader: "", fragmentShader: "" })).toThrow(/shader do three mudou/);
  });
});
