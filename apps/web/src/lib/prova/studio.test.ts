import { describe, expect, it } from "vitest";
import { BODY_FRAME_MARGIN, BACKDROP_TONES, BACKDROPS, backdropPixels, coverRepeat, floorAt, type FloorView, frameDistance, LIGHT_SIDE_MAX, STUDIO_DEFAULT } from "./studio";

const SIZE = 64;
const mean = (px: Uint8Array, from: number, to: number) => {
  let sum = 0;
  let n = 0;
  for (let row = 0; row < SIZE; row++) for (let col = from; col < to; col++, n++) sum += px[(row * SIZE + col) * 4]!;
  return sum / n;
};

describe("fundo do estúdio", () => {
  it("todo fundo em toda cor sai opaco e na cor da parede", () => {
    for (const { id: backdrop } of BACKDROPS) {
      for (const { id: tone, hex } of BACKDROP_TONES) {
        const px = backdropPixels({ backdrop, tone, lightSide: 0 }, SIZE);
        expect(px.length).toBe(SIZE * SIZE * 4);
        for (let i = 3; i < px.length; i += 4) expect(px[i]).toBe(255);
        // Entre um terço e pouco mais que a cor cheia, na média.
        const full = parseInt(hex.slice(1, 3), 16);
        expect(mean(px, 0, SIZE)).toBeGreaterThan(full * 0.33);
        expect(mean(px, 0, SIZE)).toBeLessThan(full * 1.1);
      }
    }
  });

  it("a persiana e a folhagem fazem sombra na parede lisa, nunca luz a mais", () => {
    const wall = backdropPixels({ backdrop: "liso", tone: "cinza", lightSide: -40 }, SIZE);
    for (const backdrop of ["persiana", "folhagem"] as const) {
      const px = backdropPixels({ backdrop, tone: "cinza", lightSide: -40 }, SIZE);
      let darker = 0;
      for (let i = 0; i < px.length; i += 4) {
        expect(px[i]!).toBeLessThanOrEqual(wall[i]!);
        if (px[i]! < wall[i]! * 0.8) darker++;
      }
      const share = darker / (SIZE * SIZE);
      expect(share).toBeGreaterThan(0.1);
      expect(share).toBeLessThan(0.9);
    }
  });

  it("a parede é mais clara do lado da luz, e trocar o lado espelha o fundo", () => {
    const left = backdropPixels({ ...STUDIO_DEFAULT, lightSide: -LIGHT_SIDE_MAX }, SIZE);
    const right = backdropPixels({ ...STUDIO_DEFAULT, lightSide: LIGHT_SIDE_MAX }, SIZE);
    const wall = backdropPixels({ backdrop: "liso", tone: "cinza", lightSide: -LIGHT_SIDE_MAX }, SIZE);
    expect(mean(wall, 0, SIZE / 2)).toBeGreaterThan(mean(wall, SIZE / 2, SIZE));
    for (let row = 0; row < SIZE; row++) {
      for (let col = 0; col < SIZE; col++) {
        expect(Math.abs(left[(row * SIZE + col) * 4]! - right[(row * SIZE + SIZE - 1 - col) * 4]!)).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("chão do estúdio", () => {
  // A câmera inicial da Prova: 1,12 m de altura, a 3,64 m, olhando para 0,88 m.
  const home: FloorView = { eye: 1.12, behind: 3.64, pitch: Math.atan(0.24 / 3.64), fov: 32, aspect: 0.75 };

  it("em cima é parede, embaixo é chão, e a passagem só cresce", () => {
    expect(floorAt(home, 0)).toBe(0);
    expect(floorAt(home, 1)).toBe(1);
    for (let y = 0.01; y <= 1; y += 0.01) expect(floorAt(home, y)).toBeGreaterThanOrEqual(floorAt(home, y - 0.01));
  });

  it("o pé pisa no chão, e a sombra mais longa do corpo (3 m) também cabe nele", () => {
    for (const aspect of [0.56, 0.75, 1, 1.8]) {
      for (const back of [0, 3]) {
        // Linha da tela em que se vê o ponto do chão a esta distância atrás do corpo.
        const down = Math.atan(home.eye / (home.behind + back)) - home.pitch;
        const screen = 0.5 + Math.tan(down) / (2 * Math.tan((home.fov * Math.PI) / 360));
        const cover = coverRepeat(aspect).y;
        expect(floorAt({ ...home, aspect }, 0.5 + (screen - 0.5) * cover)).toBe(1);
      }
    }
  });

  it("de cima vê-se só chão; com a câmera rente a ele, só parede no meio da tela", () => {
    expect(floorAt({ ...home, eye: 5, behind: 1, pitch: 1.35 }, 0.1)).toBe(1);
    for (const eye of [0.05, 0, -0.2]) expect(floorAt({ ...home, eye, pitch: -0.1 }, 0.5)).toBe(0);
  });

  it("o chão é liso e a parede acima dele fica como era", () => {
    const wall = backdropPixels(STUDIO_DEFAULT, SIZE);
    const px = backdropPixels(STUDIO_DEFAULT, SIZE, home);
    const plain = backdropPixels({ ...STUDIO_DEFAULT, backdrop: "liso" }, SIZE, home);
    const line = SIZE * 4;
    expect(px.slice(-line * 16)).toEqual(wall.slice(-line * 16));
    expect(px.slice(0, line * 8)).toEqual(plain.slice(0, line * 8));
  });
});

describe("enquadramento", () => {
  it("o fundo cobre a tela sem esticar", () => {
    for (const aspect of [0.5, 0.75, 1, 1.8]) {
      const { x, y } = coverRepeat(aspect);
      expect(x / y).toBeCloseTo(aspect, 6);
      expect(Math.max(x, y)).toBe(1);
    }
  });

  it("a peça inteira cabe, na altura e na largura", () => {
    for (const aspect of [0.5, 0.75, 1.8]) {
      for (const [radius, halfHeight] of [[0.4, 0.3], [0.2, 0.55]] as const) {
        const d = frameDistance(radius, halfHeight, 32, aspect);
        const visible = Math.tan((16 * Math.PI) / 180) * (d - radius);
        expect(visible).toBeGreaterThan(halfHeight);
        expect(visible * aspect).toBeGreaterThan(radius);
        const body = frameDistance(radius, halfHeight, 32, aspect, BODY_FRAME_MARGIN);
        expect(Math.tan((16 * Math.PI) / 180) * (body - radius)).toBeGreaterThan(halfHeight * 1.05);
      }
    }
  });
});
