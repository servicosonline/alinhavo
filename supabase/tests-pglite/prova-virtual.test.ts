import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { entrarComo, novaOrg } from "./helpers";

// Prova virtual no diário (migração 20261215000000_prova_virtual.sql, Fase 10.3) e o vídeo 360°
// (20261215020000_prova_virtual_video.sql, Fase 10.5).

let db: PGlite;

beforeAll(async () => {
  db = await createDb();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

const DOC = { schema: 4, unit: "mm", sizes: ["M"], baseSize: "M", pieces: [], seams: [] };

type Cenario = { orgId: string; productId: string; patternId: string; dono: User; estilista: User; leitura: User; fora: User };

let seq = 0;
async function cenario(): Promise<Cenario> {
  const n = ++seq;
  const dono = await createUser(db, `dono-pv${n}@f.com`);
  const estilista = await createUser(db, `estilista-pv${n}@f.com`);
  const leitura = await createUser(db, `leitura-pv${n}@f.com`);
  const fora = await createUser(db, `fora-pv${n}@f.com`);
  const { id: orgId } = await novaOrg(db, dono);
  await entrarComo(db, dono, orgId, estilista, "estilista");
  await entrarComo(db, dono, orgId, leitura, "leitura");
  const { patternId, productId } = await as(db, dono, async (q) => {
    const pat = (await q.query<{ id: string }>("insert into public.patterns (org_id, name) values ($1, 'Calça') returning id", [orgId])).rows[0]!;
    await q.query("select public.save_pattern_version($1, $2, 'editor', 0)", [pat.id, JSON.stringify(DOC)]);
    const prod = (
      await q.query<{ id: string }>("insert into public.products (org_id, name, pattern_id) values ($1, 'Calça', $2) returning id", [orgId, pat.id])
    ).rows[0]!;
    return { patternId: pat.id, productId: prod.id };
  });
  return { orgId, productId, patternId, dono, estilista, leitura, fora };
}

const foto = (c: Cenario, nome = "frente") => `${c.orgId}/${c.productId}/${nome}.jpg`;

const virtual = (u: User, c: Cenario, extra: { version?: number; pattern?: string; photos?: string[] } = {}) =>
  as(db, u, async (q) =>
    (
      await q.query<{ id: string; number: number; fitted_by: string }>(
        `insert into public.product_virtual_fittings (org_id, product_id, pattern_id, pattern_version, size, setup, ease_note, photos)
         values ($1, $2, $3, $4, 'M', $5, 'Joelho +14,1 cm', $6) returning id, number, fitted_by`,
        [
          c.orgId,
          c.productId,
          extra.pattern ?? c.patternId,
          extra.version ?? 1,
          JSON.stringify({ body: "realista", sex: "feminino", pose: "em-pe", fabric: "Linho" }),
          extra.photos ?? [foto(c)],
        ],
      )
    ).rows[0]!,
  );

const fisica = (u: User, c: Cenario, number: number, result: string) =>
  as(db, u, (q) =>
    q.query("insert into public.product_fittings (org_id, product_id, number, size, result) values ($1, $2, $3, 'M', $4)", [
      c.orgId,
      c.productId,
      number,
      result,
    ]),
  );

const lacrar = (u: User, productId: string) =>
  as(db, u, async (q) => (await q.query<{ r: number }>("select public.seal_product($1::uuid) as r", [productId])).rows[0]!.r);

describe("prova virtual no diário", () => {
  it("quem edita produtos registra (número pelo banco, autor = quem está logado); leitura não grava; de fora não vê", async () => {
    const c = await cenario();
    const a = await virtual(c.estilista, c);
    const b = await virtual(c.dono, c);
    expect([a.number, b.number]).toEqual([1, 2]);
    expect(a.fitted_by).toBe(c.estilista.id);
    await expect(virtual(c.leitura, c)).rejects.toThrow(/row-level security|permission denied/);
    const contar = (u: User) =>
      as(db, u, async (q) => (await q.query("select 1 from public.product_virtual_fittings where product_id = $1", [c.productId])).rows.length);
    expect(await contar(c.leitura)).toBe(2);
    expect(await contar(c.fora)).toBe(0);
  });

  it("não conta no limite de 3 provas físicas", async () => {
    const c = await cenario();
    for (let i = 0; i < 4; i++) await virtual(c.estilista, c);
    // Depois de 4 virtuais, a primeira física continua sendo a 1ª, e as 3 físicas cabem.
    await fisica(c.estilista, c, 1, "ajustar");
    await fisica(c.estilista, c, 2, "ajustar");
    await fisica(c.estilista, c, 3, "ajustar");
    await expect(fisica(c.estilista, c, 4, "ajustar")).rejects.toThrow(/check/);
    expect(await virtual(c.estilista, c).then((r) => r.number)).toBe(5);
  });

  it("não serve para lacrar: o lacre continua exigindo a última prova física aprovada", async () => {
    const c = await cenario();
    await virtual(c.estilista, c);
    await expect(lacrar(c.estilista, c.productId)).rejects.toThrow(/última prova aprovada/);
    await fisica(c.estilista, c, 1, "aprovada");
    await virtual(c.estilista, c);
    expect(await lacrar(c.estilista, c.productId)).toBe(1);
  });

  it("reedição com troca de tecido continua exigindo prova física", async () => {
    const c = await cenario();
    const { novo } = await as(db, c.dono, async (q) => {
      const t1 = (await q.query<{ id: string }>("insert into public.fabrics (org_id, name) values ($1, 'Sarja') returning id", [c.orgId])).rows[0]!.id;
      const t2 = (await q.query<{ id: string }>("insert into public.fabrics (org_id, name) values ($1, 'Linho') returning id", [c.orgId])).rows[0]!.id;
      await q.query("update public.products set fabric_id = $2 where id = $1", [c.productId, t1]);
      const pat = (await q.query<{ id: string }>("insert into public.patterns (org_id, name) values ($1, 'Calça 2') returning id", [c.orgId])).rows[0]!.id;
      await q.query("select public.save_pattern_version($1, $2, 'editor', 0)", [pat, JSON.stringify(DOC)]);
      const novo = (
        await q.query<{ id: string }>(
          "insert into public.products (org_id, name, pattern_id, fabric_id, reissued_from_product_id) values ($1, 'Calça reedição', $2, $3, $4) returning id",
          [c.orgId, pat, t2, c.productId],
        )
      ).rows[0]!.id;
      return { novo, pat };
    });
    const r = await as(db, c.dono, async (q) =>
      (await q.query<{ pattern_id: string }>("select pattern_id from public.products where id = $1", [novo])).rows[0]!.pattern_id,
    );
    await virtual(c.estilista, { ...c, productId: novo, patternId: r }, { photos: [`${c.orgId}/${novo}/frente.jpg`] });
    await expect(lacrar(c.estilista, novo)).rejects.toThrow(/troca de tecido/);
  });

  it("o molde tem que ser o do produto e a versão tem que existir", async () => {
    const c = await cenario();
    await expect(virtual(c.estilista, c, { version: 7 })).rejects.toThrow(/versão do molde não existe/);
    const outro = await as(db, c.dono, async (q) =>
      (await q.query<{ id: string }>("insert into public.patterns (org_id, name) values ($1, 'Saia') returning id", [c.orgId])).rows[0]!.id,
    );
    await expect(virtual(c.estilista, c, { pattern: outro })).rejects.toThrow(/molde ligado a este produto/);
    await expect(virtual(c.estilista, c, { photos: [] })).rejects.toThrow(/check/);
  });

  it("ninguém altera uma rodada registrada; quem edita produtos apaga", async () => {
    const c = await cenario();
    await virtual(c.estilista, c);
    await expect(
      as(db, c.dono, (q) => q.query("update public.product_virtual_fittings set ease_note = 'outra' where product_id = $1", [c.productId])),
    ).rejects.toThrow(/permission denied/);
    const apagar = (u: User) =>
      as(db, u, async (q) => (await q.query("delete from public.product_virtual_fittings where product_id = $1 returning 1", [c.productId])).rows.length);
    expect(await apagar(c.leitura)).toBe(0);
    expect(await apagar(c.estilista)).toBe(1);
  });

  it("no Grátis (teste vencido) não registra", async () => {
    const c = await cenario();
    await db.query("update public.org_subscriptions set plan_id = 'confeccao', status = 'cancelada'::public.subscription_status where org_id = $1", [c.orgId]);
    await expect(virtual(c.dono, c)).rejects.toThrow(/row-level security|permission denied/);
  });

  it("vai para a atividade", async () => {
    const c = await cenario();
    await virtual(c.estilista, c);
    const rows = await db.query<{ action: string; meta: { rodada: number; versao: number } }>(
      "select action, meta from public.activity_log where entity_id = $1 and action = 'prova_virtual_registrada'",
      [c.productId],
    );
    expect(rows.rows.map((r) => r.meta)).toEqual([{ rodada: 1, versao: 1 }]);
  });
});

describe("capturas da prova virtual (bucket provas-virtuais)", () => {
  const enviar = (u: User, name: string) =>
    as(db, u, (q) => q.query("insert into storage.objects (bucket_id, name, metadata) values ('provas-virtuais', $1, '{}')", [name]));
  const ver = (u: User, name: string) =>
    as(db, u, async (q) => (await q.query("select 1 from storage.objects where bucket_id = 'provas-virtuais' and name = $1", [name])).rows.length);

  it("quem edita produtos envia no caminho do produto; leitura vê e não envia; de fora não vê", async () => {
    const c = await cenario();
    await enviar(c.estilista, foto(c, "a1"));
    await expect(enviar(c.leitura, foto(c, "a2"))).rejects.toThrow(/row-level security/);
    await expect(enviar(c.estilista, `${c.orgId}/${c.productId}/1/a3.jpg`)).rejects.toThrow(/row-level security/);
    await expect(enviar(c.estilista, `${c.orgId}/${c.productId}/a4.webp`)).rejects.toThrow(/row-level security/);
    const outra = await cenario();
    await expect(enviar(c.estilista, `${c.orgId}/${outra.productId}/a5.jpg`)).rejects.toThrow(/row-level security/);
    expect(await ver(c.leitura, foto(c, "a1"))).toBe(1);
    expect(await ver(c.fora, foto(c, "a1"))).toBe(0);
  });

  it("apagar a rodada (Fase 10.5): leitura e de fora não apagam a captura; quem edita produtos apaga", async () => {
    const c = await cenario();
    await enviar(c.estilista, foto(c, "d1"));
    const apagar = (u: User) =>
      as(db, u, async (q) =>
        (await q.query("delete from storage.objects where bucket_id = 'provas-virtuais' and name = $1 returning 1", [foto(c, "d1")])).rows.length,
      );
    expect(await apagar(c.leitura)).toBe(0);
    expect(await apagar(c.fora)).toBe(0);
    expect(await apagar(c.estilista)).toBe(1);
    expect(await ver(c.estilista, foto(c, "d1"))).toBe(0);
  });
});

describe("vídeo 360° da prova virtual (bucket provas-virtuais-video, Fase 10.5)", () => {
  const caminho = (c: Cenario, fittingId: string, ext = "webm") => `${c.orgId}/${c.productId}/${fittingId}/video.${ext}`;
  const enviar = (u: User, name: string) =>
    as(db, u, (q) => q.query("insert into storage.objects (bucket_id, name, metadata) values ('provas-virtuais-video', $1, '{}')", [name]));
  const ver = (u: User, name: string) =>
    as(db, u, async (q) => (await q.query("select 1 from storage.objects where bucket_id = 'provas-virtuais-video' and name = $1", [name])).rows.length);
  const ligar = (u: User, fittingId: string, path: string | null) =>
    as(db, u, (q) => q.query("select public.attach_virtual_fitting_video($1, $2)", [fittingId, path]));
  const videoDe = (u: User, fittingId: string) =>
    as(db, u, async (q) =>
      (await q.query<{ video_path: string | null }>("select video_path from public.product_virtual_fittings where id = $1", [fittingId])).rows[0]
        ?.video_path,
    );

  it("bucket privado de até 10 MB, só MP4 ou WebM (o PGlite não aplica: fica conferido aqui)", async () => {
    const b = (
      await db.query<{ public: boolean; file_size_limit: string; allowed_mime_types: string[] }>(
        "select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'provas-virtuais-video'",
      )
    ).rows[0]!;
    expect(b.public).toBe(false);
    expect(Number(b.file_size_limit)).toBe(10 * 1024 * 1024);
    expect([...b.allowed_mime_types].sort()).toEqual(["video/mp4", "video/webm"]);
  });

  it("quem edita produtos envia no caminho da rodada; leitura vê e não envia; de fora não vê", async () => {
    const c = await cenario();
    const { id } = await virtual(c.estilista, c);
    await enviar(c.estilista, caminho(c, id));
    await expect(enviar(c.leitura, caminho(c, id, "mp4"))).rejects.toThrow(/row-level security/);
    expect(await ver(c.leitura, caminho(c, id))).toBe(1);
    expect(await ver(c.fora, caminho(c, id))).toBe(0);
  });

  it("recusa caminho de outra rodada, de outro produto, nome ou formato errado", async () => {
    const c = await cenario();
    const { id } = await virtual(c.estilista, c);
    const outra = await cenario();
    const deOutra = await virtual(outra.estilista, outra);
    await expect(enviar(c.estilista, `${c.orgId}/${outra.productId}/${id}/video.webm`)).rejects.toThrow(/row-level security/);
    await expect(enviar(c.estilista, `${c.orgId}/${c.productId}/${deOutra.id}/video.webm`)).rejects.toThrow(/row-level security/);
    await expect(enviar(c.estilista, `${c.orgId}/${c.productId}/${id}/filme.webm`)).rejects.toThrow(/row-level security/);
    await expect(enviar(c.estilista, `${c.orgId}/${c.productId}/${id}/video.mov`)).rejects.toThrow(/row-level security/);
    await expect(enviar(c.estilista, `${c.orgId}/${c.productId}/video.webm`)).rejects.toThrow(/row-level security/);
  });

  it("liga o vídeo uma vez, só com o arquivo enviado, no caminho da rodada e por quem edita produtos", async () => {
    const c = await cenario();
    const { id } = await virtual(c.estilista, c);
    await expect(ligar(c.estilista, id, caminho(c, id))).rejects.toThrow(/não foi enviado/);
    await enviar(c.estilista, caminho(c, id));
    await expect(ligar(c.leitura, id, caminho(c, id))).rejects.toThrow(/sem permissão/);
    await expect(ligar(c.fora, id, caminho(c, id))).rejects.toThrow(/sem permissão/);
    await expect(ligar(c.estilista, id, `${c.orgId}/${c.productId}/${id}/outro.webm`)).rejects.toThrow(/inválido/);
    await expect(ligar(c.estilista, id, null)).rejects.toThrow(/inválido/);
    await ligar(c.estilista, id, caminho(c, id));
    expect(await videoDe(c.leitura, id)).toBe(caminho(c, id));
    await enviar(c.estilista, caminho(c, id, "mp4"));
    await expect(ligar(c.dono, id, caminho(c, id, "mp4"))).rejects.toThrow(/já tem vídeo/);
  });

  it("leitura e de fora não apagam o vídeo; quem edita produtos apaga", async () => {
    const c = await cenario();
    const { id } = await virtual(c.estilista, c);
    await enviar(c.estilista, caminho(c, id));
    const apagar = (u: User) =>
      as(db, u, async (q) =>
        (await q.query("delete from storage.objects where bucket_id = 'provas-virtuais-video' and name = $1 returning 1", [caminho(c, id)])).rows
          .length,
      );
    expect(await apagar(c.leitura)).toBe(0);
    expect(await apagar(c.fora)).toBe(0);
    expect(await apagar(c.estilista)).toBe(1);
  });
});
