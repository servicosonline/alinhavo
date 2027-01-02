/**
 * Refaz as telas da página do dono (apps/web/public/landing/dono) com o app de verdade e dados de exemplo.
 *
 * Preparo, uma vez, numa pasta de trabalho fora do repositório:  npm i playwright-core esbuild
 * 1. Riscos: copie riscos.ts para apps/web/src, empacote com o esbuild (--tsconfig do app) e rode uma vez por
 *    roupa: calca-completa 1500, saia 1500, blusa-manga 1450, short 1500, camiseta 1600.
 * 2. Na pasta de trabalho:  node <repo>/marca/landing/dono/fotos.mjs banco   (deixa o banco falso no ar)
 * 3. O app, noutro terminal, com NEXT_PUBLIC_SUPABASE_URL=http://localhost:54399 e
 *    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_exemplo:  npx next dev -p 3055
 *    Nos passos 2 e 3, HOJE=2026-12-29 com o relogio.cjs (veja nele): os textos da página citam dezembro.
 * 4. Na pasta de trabalho:  node <repo>/marca/landing/dono/fotos.mjs [nome da tela]
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { CALCA, cookie, LINK_FACCAO, ORG, subir } from "./banco.mjs";

const SAIDA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../apps/web/public/landing/dono");
const APP = process.env.APP ?? "http://localhost:3055";
const so = process.argv[2];
if (so === "banco") {
  await subir(process.cwd());
  console.log("Banco falso no ar.");
} else {
  const { chromium } = createRequire(path.resolve(process.cwd(), "x.js"))("playwright-core");
  const org = `/painel/${ORG}`;
  const produto = `${org}/produtos/${CALCA}`;
  const folhas = async (p) => {
    await p.fill("[data-spread-plies]", "60");
    await p.evaluate(() => document.activeElement.blur());
  };
  /** nome, endereço, seletores que entram na foto (do primeiro ao último), largura da janela, preparo. */
  const TELAS = [
    ["producao", `${org}/producao`, ["header", "[data-production-totals]", "[role=region]"], 1840],
    ["producao-celular", `${org}/producao`, ["[data-coluna=faccao]"], 390],
    ["custo", `${produto}?aba=materiais`, ["[data-section=custo-da-peca]"], 760],
    ["custo-celular", `${produto}?aba=materiais`, ["[data-section=custo-da-peca]"], 390],
    ["risco", `${produto}/encaixe?risco=1`, ["[data-marker] > :first-child"], 1100],
    ["enfesto", `${produto}/encaixe?risco=1`, ["[data-saved-marker] > section"], 760, folhas],
    ["enfesto-celular", `${produto}/encaixe?risco=1`, ["[data-saved-marker] > section"], 390, folhas],
    ["faccoes", `${org}/faccoes`, ["[data-contractor-totals]", "[data-contractors]"], 1000],
    ["faccoes-celular", `${org}/faccoes`, ["[data-contractor-totals]", "[data-late-list]"], 390],
    ["link", `/faccao/${LINK_FACCAO}`, ["header", "main"], 390],
    ["resultados", `${org}/resultados`, ["[aria-labelledby=este-mes]"], 900],
    ["resultados-celular", `${org}/resultados`, ["[aria-labelledby=este-mes]"], 390],
  ];
  fs.mkdirSync(SAIDA, { recursive: true });
  const nav = await chromium.launch({ channel: "chrome", headless: true });
  for (const [nome, url, alvos, width, preparo] of TELAS.filter(([n]) => !so || n === so)) {
    const ctx = await nav.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
    await ctx.addCookies([cookie("localhost")]);
    const p = await ctx.newPage();
    p.on("pageerror", (e) => console.log("  erro na página:", e.message.slice(0, 200)));
    await p.goto(APP + url, { waitUntil: "load", timeout: 180_000 });
    if (alvos) await p.waitForSelector(alvos.at(-1), { timeout: 60_000 });
    else await p.waitForSelector("h1", { timeout: 60_000 });
    await p.addStyleTag({ content: "nextjs-portal{display:none!important}*{animation:none!important;transition:none!important}" });
    // A barra de baixo do celular é fixa e taparia o meio da foto da página inteira.
    await p.evaluate(() => {
      for (const e of document.querySelectorAll("nav, nav *, body > div, body > div > *")) if (getComputedStyle(e).position === "fixed") e.style.display = "none";
    });
    await p.evaluate(() => document.fonts.ready);
    await preparo?.(p);
    await p.waitForTimeout(500);
    let clip;
    // Um alvo só: a foto do próprio elemento rola até ele (o quadro rola para o lado no celular).
    if (alvos?.length > 1) {
      clip = await p.evaluate(([lista, folga]) => {
        const caixas = lista.map((s) => document.querySelector(s).getBoundingClientRect());
        const x = Math.min(...caixas.map((c) => c.left)) - folga, y = Math.min(...caixas.map((c) => c.top)) + scrollY - folga;
        return { x, y, width: Math.max(...caixas.map((c) => c.right)) + folga - x, height: Math.max(...caixas.map((c) => c.bottom)) + scrollY + folga - y };
      }, [alvos, nome.startsWith("faccoes") ? 16 : 0]);
    }
    const jpg = path.join(SAIDA, `${nome}.jpg`);
    const foto = { path: jpg, type: "jpeg", quality: 88 };
    if (alvos?.length === 1) await p.locator(alvos[0]).screenshot(foto);
    else await p.screenshot({ ...foto, fullPage: true, ...(clip ? { clip } : {}) });
    console.log(nome, clip ? `${Math.round(clip.width)}x${Math.round(clip.height)}` : "elemento", `${Math.round(fs.statSync(jpg).size / 1024)} KB`);
    await ctx.close();
  }
  await nav.close();
}
