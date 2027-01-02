import { describe, expect, it } from "vitest";
import { EYE_VERTICES, eyeTriangles, REALISTIC_VERTICES } from "../../lib/prova/eyes";
import { setSkinTone, skinUniforms } from "./skin-shader";
import { BODY_SKIN, bodyMesh, withEyes } from "./stage";

const BODY_INDICES = 6;
const ALL = BODY_INDICES + eyeTriangles(0).length;

function body(tone: "media" | null) {
  const skin = skinUniforms();
  setSkinTone(skin, tone, BODY_SKIN);
  const positions = Float32Array.from({ length: REALISTIC_VERTICES * 3 }, (_, i) => Math.sin(i) * 100);
  return bodyMesh(positions, Uint32Array.from([0, 1, 2, 2, 1, 3]), skin, new Uint8Array(REALISTIC_VERTICES));
}

/** Quantos índices a malha desenha agora. */
const drawn = (mesh: ReturnType<typeof body>) => Math.min(mesh.geometry.drawRange.count, mesh.geometry.index!.count);

describe("olhos do corpo na luz da cúpula", () => {
  it("o corpo neutro não mostra os olhos, mas a cúpula os encontra", () => {
    const mesh = body(null);
    expect(mesh.geometry.getAttribute("position").count).toBe(REALISTIC_VERTICES + EYE_VERTICES);
    expect(drawn(mesh)).toBe(BODY_INDICES);
    let inside = 0;
    withEyes([mesh], () => (inside = drawn(mesh)));
    expect(inside).toBe(ALL);
    expect(drawn(mesh)).toBe(BODY_INDICES);
  });

  it("volta a como estava também se o desenho falhar", () => {
    const mesh = body(null);
    expect(() =>
      withEyes([mesh], () => {
        throw new Error("sem placa");
      }),
    ).toThrow("sem placa");
    expect(drawn(mesh)).toBe(BODY_INDICES);
  });

  it("com a pele à vista nada muda", () => {
    const mesh = body("media");
    withEyes([mesh], () => expect(drawn(mesh)).toBe(ALL));
    expect(drawn(mesh)).toBe(ALL);
  });
});
