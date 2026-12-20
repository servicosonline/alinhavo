import { describe, expect, it } from "vitest";
import { videoTypeOf } from "./recorded-video";

describe("videoTypeOf", () => {
  it("o tipo pela extensão do caminho, sem olhar a assinatura", () => {
    expect(videoTypeOf("https://x.supabase.co/storage/v1/object/sign/aprovacoes/o/a/video.mp4?token=abc.webm")).toBe("video/mp4");
    expect(videoTypeOf("https://x/aprovacoes/o/a/video.webm?token=1")).toBe("video/webm");
    expect(videoTypeOf("https://x/sem-extensao")).toBeNull();
  });
});
