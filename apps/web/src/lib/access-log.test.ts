import { NextRequest, NextResponse } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { ACCESS_COOKIE, clientIp, recordAccess } from "./access-log";

const pedido = (headers: Record<string, string>) => new NextRequest("https://exemplo.com/painel", { headers });

describe("registro de acesso", () => {
  it("lê o IP e recusa o que não é IP", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
    expect(clientIp(new Headers({ "x-real-ip": "2001:db8::1" }))).toBe("2001:db8::1");
    expect(clientIp(new Headers({ "x-real-ip": "<script>" }))).toBeNull();
    expect(clientIp(new Headers())).toBeNull();
  });

  it("registra uma vez e lembra pelo cookie; IP novo registra de novo", async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null });
    const res = NextResponse.next();
    await recordAccess(pedido({ "x-real-ip": "203.0.113.7" }), res, rpc);
    expect(res.cookies.get(ACCESS_COOKIE)?.value).toBe("203.0.113.7");
    await recordAccess(pedido({ "x-real-ip": "203.0.113.7", cookie: `${ACCESS_COOKIE}=203.0.113.7` }), NextResponse.next(), rpc);
    await recordAccess(pedido({ "x-real-ip": "203.0.113.8", cookie: `${ACCESS_COOKIE}=203.0.113.7` }), NextResponse.next(), rpc);
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(["203.0.113.7", "203.0.113.8"]);
  });

  it("falha do banco não derruba a página nem marca como feito", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = NextResponse.next();
    await recordAccess(pedido({ "x-real-ip": "203.0.113.7" }), res, () => Promise.resolve({ error: { code: "X" } }));
    await recordAccess(pedido({ "x-real-ip": "203.0.113.7" }), res, () => Promise.reject(new Error("tempo")));
    expect(res.cookies.get(ACCESS_COOKIE)).toBeUndefined();
    log.mockRestore();
  });
});
