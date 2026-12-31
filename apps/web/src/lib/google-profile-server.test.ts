import { afterEach, describe, expect, it, vi } from "vitest";
import { LEGAL_VERSION } from "../content/legal-version";
import { GOOGLE_PROFILE_MARK } from "./google-profile";
import { importGoogleProfile } from "./google-profile-server";

vi.mock("server-only", () => ({}));

const PHOTO = "https://lh3.googleusercontent.com/a/x=s96-c";

function banco({ profile = null as Record<string, unknown> | null, accepted = true, marked = false, provider = "google" } = {}) {
  const upsert = vi.fn(async () => ({ error: null }));
  const upload = vi.fn(async () => ({ error: null }));
  const updateUser = vi.fn(async () => ({ error: null }));
  const rows: Record<string, unknown> = { legal_acceptances: accepted ? { version: LEGAL_VERSION } : null, profiles: profile };
  const client = {
    auth: {
      getUser: async () => ({
        data: { user: { id: "u1", user_metadata: marked ? { [GOOGLE_PROFILE_MARK]: true } : {}, identities: [{ provider, identity_data: { full_name: "Ana Lima", avatar_url: PHOTO } }] } },
      }),
      updateUser,
    },
    from: (t: string) => {
      const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: rows[t], error: null }), upsert };
      return q;
    },
    storage: { from: () => ({ upload, remove: vi.fn() }) },
  };
  return { client: client as unknown as Parameters<typeof importGoogleProfile>[0], upsert, upload, updateUser };
}

const foto = (ok = true) => vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array([0xff, 0xd8, 0xff]), { status: ok ? 200 : 500 })));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("trazer o perfil do Google", () => {
  it("perfil vazio ganha nome, sobrenome e foto, e a marca", async () => {
    foto();
    const b = banco();
    await importGoogleProfile(b.client);
    expect(b.upsert).toHaveBeenCalledWith({ user_id: "u1", first_name: "Ana", last_name: "Lima", avatar_path: expect.stringMatching(/^u1\/google-\d+\.jpg$/) }, { onConflict: "user_id" });
    expect(b.updateUser).toHaveBeenCalledOnce();
  });

  it("não troca o que a pessoa já preencheu", async () => {
    foto();
    const b = banco({ profile: { first_name: "Aninha", last_name: null, avatar_path: "u1/a.webp" } });
    await importGoogleProfile(b.client);
    expect(b.upsert).not.toHaveBeenCalled();
    expect(b.upload).not.toHaveBeenCalled();
  });

  it("nada acontece sem o aceite, depois da primeira vez ou sem o Google", async () => {
    foto();
    for (const caso of [{ accepted: false }, { marked: true }, { provider: "email" }]) {
      const b = banco(caso);
      await importGoogleProfile(b.client);
      expect(b.upsert).not.toHaveBeenCalled();
      expect(b.updateUser).not.toHaveBeenCalled();
    }
  });

  it("foto que falha não impede o nome, e fica para a próxima entrada", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    foto(false);
    const b = banco();
    await importGoogleProfile(b.client);
    expect(b.upsert).toHaveBeenCalledWith({ user_id: "u1", first_name: "Ana", last_name: "Lima" }, { onConflict: "user_id" });
    expect(b.updateUser).not.toHaveBeenCalled();
  });
});
