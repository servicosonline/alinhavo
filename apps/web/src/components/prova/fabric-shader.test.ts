import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ART_UV, CLOTH_UV, FOLD_SHADE, patchArtShader, patchFabricShader } from "./fabric-shader";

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

  it("a arte entra depois da cor do tecido e antes do tom da trama e das costuras", () => {
    const { vertexShader, fragmentShader } = THREE.ShaderLib.physical;
    const shader = { vertexShader, fragmentShader };
    patchFabricShader(shader);
    const at = (text: string) => {
      expect(shader.fragmentShader.split(text), text).toHaveLength(2);
      return shader.fragmentShader.indexOf(text);
    };
    expect(at("#include <color_fragment>")).toBeLessThan(at("vec4 art = clothArt();"));
    expect(at("mix( diffuseColor.rgb, art.rgb * vFoldShade, art.a )")).toBeLessThan(at("weaveTone * mix( weaveDetail, 1.0, art.a )"));
    expect(at("mix( diffuseColor.rgb, art.rgb * vFoldShade, art.a )")).toBeLessThan(at("vec3 trim = clothTrim();"));
    expect(at("#include <lights_physical_fragment>")).toBeLessThan(at("* sheenAmount, art.a )"));
    expect(shader.vertexShader).toContain(`attribute float ${FOLD_SHADE};`);
  });

  it("na qualidade leve, só a arte entra no shader do three", () => {
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
    const shader = { vertexShader, fragmentShader };
    patchArtShader(shader, false);
    expect(shader.vertexShader).toContain(`attribute vec2 ${ART_UV};`);
    expect(shader.fragmentShader).toContain("mix( diffuseColor.rgb, art.rgb, art.a )");
    expect(shader.fragmentShader).not.toContain("weaveTone");
    expect(() => patchArtShader({ vertexShader: "", fragmentShader: "" }, false)).toThrow(/shader do three mudou/);
  });

  it("a luz de trás só entra no tecido fino, depois da transparência e apagada nas vistas de mapa", () => {
    const make = (sheer: boolean) => {
      const { vertexShader, fragmentShader } = THREE.ShaderLib.physical;
      const shader = { vertexShader, fragmentShader };
      patchFabricShader(shader, sheer);
      return shader;
    };
    const thin = make(true);
    const at = thin.fragmentShader.indexOf("totalDiffuse += weaveTone * clothBackLight(");
    expect(at).toBeGreaterThan(thin.fragmentShader.indexOf("#include <transmission_fragment>"));
    expect(thin.vertexShader).toContain("vBackCoord = ( backMatrix");
    expect(make(false).fragmentShader).not.toContain("clothBackLight");
    expect(make(false).vertexShader).not.toContain("backMatrix");
  });

  it("avisa em vez de desenhar errado se o shader do three mudar", () => {
    expect(() => patchFabricShader({ vertexShader: "", fragmentShader: "" })).toThrow(/shader do three mudou/);
  });
});
