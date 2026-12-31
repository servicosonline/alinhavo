import { describe, expect, it, vi } from "vitest";
import { fetchGooglePhoto, googlePhotoUrl, googleProfile, splitName } from "./google-profile";

const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]);

describe("perfil vindo do Google", () => {
  it("separa nome e sobrenome", () => {
    expect(splitName(" Ana  Lima Souza ")).toEqual({ first: "Ana", last: "Lima Souza" });
    expect(splitName("Ana")).toEqual({ first: "Ana", last: null });
    expect(splitName("")).toEqual({ first: null, last: null });
  });

  it("só a identidade do Google conta", () => {
    expect(googleProfile([{ provider: "email", identity_data: { full_name: "Ana Lima" } }])).toBeNull();
    expect(googleProfile([{ provider: "google", identity_data: { name: "Ana Lima", picture: "https://lh3.googleusercontent.com/a/x=s96-c" } }])).toEqual({
      first: "Ana",
      last: "Lima",
      photo: "https://lh3.googleusercontent.com/a/x=s256-c",
    });
  });

  it("só busca foto nos servidores de imagem do Google", () => {
    expect(googlePhotoUrl("https://lh3.googleusercontent.com/a/x")).toBe("https://lh3.googleusercontent.com/a/x=s256-c");
    for (const u of ["", "http://lh3.googleusercontent.com/a", "https://lh3.googleusercontent.com.evil.test/a", "https://127.0.0.1/a", "https://evil.test/lh3.googleusercontent.com", "https://lh3.googleusercontent.com:8080/a"]) {
      expect(googlePhotoUrl(u)).toBeNull();
    }
  });

  it("recusa o que não é imagem, o que é grande demais e a falha de rede", async () => {
    const com = (body: Uint8Array<ArrayBuffer>, status = 200) => vi.fn(async () => new Response(body, { status })) as unknown as typeof fetch;
    expect(await fetchGooglePhoto("https://x", com(JPG))).toMatchObject({ ext: "jpg", mime: "image/jpeg" });
    expect(await fetchGooglePhoto("https://x", com(new TextEncoder().encode("<svg/>")))).toBeNull();
    const grande = new Uint8Array(300 * 1024);
    grande.set(JPG);
    expect(await fetchGooglePhoto("https://x", com(grande))).toBeNull();
    expect(await fetchGooglePhoto("https://x", com(JPG, 404))).toBeNull();
    expect(await fetchGooglePhoto("https://x", vi.fn(async () => Promise.reject(new Error("rede"))) as unknown as typeof fetch)).toBeNull();
  });
});
