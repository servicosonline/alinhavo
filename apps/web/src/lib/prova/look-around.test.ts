import { describe, expect, it } from "vitest";
import { headIsFree, LOOK_STRIDES, lookAt, turnHead, type HeadLook } from "./look-around";

describe("olhar em volta", () => {
  it("fecha a volta, olha para os dois lados, para cima e para baixo, sem tranco", () => {
    const N = 480;
    const path = Array.from({ length: N + 1 }, (_, i) => lookAt(i / N));
    expect(path[N]!.yaw).toBeCloseTo(path[0]!.yaw, 9);
    expect(path[N]!.pitch).toBeCloseTo(path[0]!.pitch, 9);
    const range = (k: "yaw" | "pitch") => [Math.min(...path.map((p) => p[k])), Math.max(...path.map((p) => p[k]))] as const;
    expect(range("yaw")[0]).toBeLessThan(-12);
    expect(range("yaw")[1]).toBeGreaterThan(12);
    expect(range("pitch")[0]).toBeLessThan(-4);
    expect(range("pitch")[1]).toBeGreaterThan(4);
    // Suave: devagar em graus por segundo, com a passada de ~1,33 s.
    const dt = (LOOK_STRIDES * 1.333) / N;
    for (let i = 0; i < N; i++) {
      expect(Math.abs(path[i + 1]!.yaw - path[i]!.yaw) / dt).toBeLessThan(35);
      expect(Math.abs(path[i + 1]!.pitch - path[i]!.pitch) / dt).toBeLessThan(15);
    }
  });

  it("gira a cabeça inteira, meio pescoço, e não mexe no resto", () => {
    // Vértices: o nariz (cabeça), um do pescoço e um do ombro (fora da lista).
    const start = [0, 1600, 100, 0, 1480, 60, 200, 1400, 0];
    const look: HeadLook = {
      vertices: Uint32Array.from([0, 1]),
      neck: Float32Array.from([1, 0.5]),
      head: Float32Array.from([1, 0]),
      joints: Float32Array.from([0, 1450, 0, 0, 1550, 10, 0, 1450, 0, 0, 1550, 10]),
    };
    const turn = 0.25;
    const p = Float32Array.from(start);
    turnHead(p, look, { from: 0, to: 1, mix: 0.5 }, turn);
    const { yaw } = lookAt(turn);
    expect(yaw).toBeGreaterThan(10);
    // Para a esquerda do corpo (+X), sem mudar a distância ao pescoço mais que a dobra permite.
    expect(p[0]!).toBeGreaterThan(20);
    expect(p[3]!).toBeGreaterThan(0);
    expect(p[3]!).toBeLessThan(p[0]!);
    expect(Array.from(p.slice(6))).toEqual(start.slice(6));
  });

  it("com capuz, a cabeça fica para a frente", () => {
    expect(headIsFree(Float32Array.from([0, 1400, 0, 0, 1500, 0]), 1550)).toBe(true);
    expect(headIsFree(Float32Array.from([0, 1400, 0, 0, 1700, 0]), 1550)).toBe(false);
  });
});
