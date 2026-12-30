/**
 * Refaz as imagens da Prova 3D da página inicial (apps/web/public/landing) com a tela real do app.
 *
 * A simulação roda aqui no Node, com o mesmo Worker da Prova, e a página só reproduz o resultado:
 * simular e desenhar juntos derrubava o navegador num computador de 8 GB. Nada muda no app.
 *
 * Preparo, uma vez, numa pasta de trabalho fora do repositório:  npm i playwright-core esbuild
 * Depois, nessa pasta, com o app no ar (APP=http://localhost:3000, o padrão) e ffmpeg no PATH:
 *   node <repo>/marca/landing/gerar.mjs pedido            monta os moldes e anota a configuração
 *   node <repo>/marca/landing/gerar.mjs previa jeans      ~1 min
 *   node <repo>/marca/landing/gerar.mjs acabado jeans     vários minutos (malha fina); idem moletom
 *   node <repo>/marca/landing/gerar.mjs fotos jeans       idem moletom
 *   node <repo>/marca/landing/gerar.mjs video             só o jeans
 * O app no ar tem de ser deste mesmo código: a página e o Worker conversam pelo mesmo protocolo.
 */
import fs from "node:fs";
import path from "node:path";
import v8 from "node:v8";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SAIDA = path.join(REPO, "apps/web/public/landing");
const APP = process.env.APP ?? "http://localhost:3000";
const TECIDO = { jeans: "p:jeans", moletom: "p:moletom" };
const PREVIA_S = Number(process.env.PREVIA_S ?? 5);
const pasta = (nome) => path.resolve(process.cwd(), nome);
const daPasta = createRequire(pasta("x.js"));
const ler = (nome) => v8.deserialize(fs.readFileSync(pasta(nome)));
const [, , etapa, roupa = "jeans"] = process.argv;

function empacotar(entrada, saida) {
  daPasta("esbuild").buildSync({ entryPoints: [path.join(REPO, entrada)], bundle: true, platform: "node", format: "esm", outfile: pasta(saida), logLevel: "error" });
}

/** Mensagem do Worker em JSON + bytes: os arrays viram { $: [tipo, início, tamanho] }. */
function pacote(msg) {
  const partes = [];
  let fim = 0;
  const json = JSON.stringify(msg, (_, v) => {
    if (v === Infinity) return { $inf: 1 };
    if (!ArrayBuffer.isView(v)) return v;
    const bytes = Buffer.from(v.buffer, v.byteOffset, v.byteLength);
    const sobra = (8 - (bytes.length % 8)) % 8;
    const ref = { $: [v.constructor.name, fim, v.length] };
    partes.push(bytes, Buffer.alloc(sobra));
    fim += bytes.length + sobra;
    return ref;
  });
  return { json, bin: Buffer.concat(partes) };
}

/** Roda na página no lugar do Worker: anota o pedido e, depois de `soltar`, entrega o que foi gravado. */
function workerGravado() {
  const g = (window.__gravado = { pedido: null, solto: false, quadros: 0 });
  const baixar = async (nome) => {
    const [json, bin] = await Promise.all([fetch(`/__gravado/${nome}.json`).then((r) => r.text()), fetch(`/__gravado/${nome}.bin`).then((r) => r.arrayBuffer())]);
    return JSON.parse(json, (_, v) => (v?.$ ? new window[v.$[0]](bin, v.$[1], v.$[2]).slice() : v?.$inf ? Infinity : v));
  };
  let previa;
  window.Worker = class {
    vivo = true;
    vez = 0;
    terminate() {
      this.vivo = false;
    }
    async postMessage(m) {
      const mandar = (data) => this.vivo && this.onmessage?.({ data });
      if (m.type === "init") {
        g.pedido = JSON.stringify(m.setup);
        g.soltar = () => {
          g.solto = true;
          this.postMessage(m);
        };
        const vez = ++this.vez;
        setTimeout(async () => {
          if (vez !== this.vez) return;
          if (!g.solto) return mandar({ type: "error", message: "gravando" });
          previa ??= await baixar("previa");
          mandar(structuredClone(previa.ready));
        }, 30);
      } else if (m.type === "play" && previa) {
        g.quadro = (i) => mandar({ ...previa.frames[i], positions: previa.frames[i].positions.slice() });
        g.quadros = previa.frames.length;
      } else if (m.type === "finish") mandar(await baixar("acabado"));
    }
  };
}

async function abrir(nome, { width, height }) {
  const { moldes } = await import(pathToFileURL(pasta("moldes.mjs")).href);
  const navegador = await daPasta("playwright-core").chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-extensions"],
  });
  const p = await navegador.newPage({ viewport: { width, height } });
  await p.addInitScript((doc) => {
    try {
      sessionStorage.setItem("alinhavo:prova:demo", doc);
    } catch {
      // Página em branco: sem armazenamento.
    }
  }, JSON.stringify({ version: 0, doc: moldes()[nome] }));
  await p.addInitScript(workerGravado);
  await p.goto(`${APP}/experimentar/prova`, { waitUntil: "commit" });
  await p.waitForFunction(() => window.__gravado?.pedido);
  await p.selectOption("[data-body-kind]", "makehuman");
  await p.selectOption("[data-fabric-select]", TECIDO[nome]);
  await p.selectOption("[data-quality]", "alta");
  await p.selectOption("[data-backdrop]", "liso");
  await p.click('[data-tone="areia"]');
  await p.check("[data-wrinkles-shots]");
  await p.waitForTimeout(600);
  return { navegador, p };
}

/** Entrega a simulação gravada à página. */
async function reproduzir(p, gravados) {
  const pacotes = Object.fromEntries(Object.entries(gravados).map(([k, v]) => [k, pacote(v)]));
  await p.route("**/__gravado/*", (r) => {
    const [nome, tipo] = r.request().url().split("/").pop().split(".");
    return r.fulfill({ body: pacotes[nome][tipo], contentType: "application/octet-stream" });
  });
  await p.evaluate(() => window.__gravado.soltar());
  await p.waitForFunction(() => window.__gravado.quadros > 0);
}

async function pedido() {
  empacotar("marca/landing/moldes.ts", "moldes.mjs");
  empacotar("apps/web/src/lib/prova/prova.worker.ts", "worker.mjs");
  for (const nome of Object.keys(TECIDO)) {
    const { navegador, p } = await abrir(nome, { width: 1100, height: 760 });
    fs.writeFileSync(pasta(`${nome}-pedido.json`), await p.evaluate(() => window.__gravado.pedido));
    await navegador.close();
  }
}

async function simular(nome, tipo) {
  const setup = JSON.parse(fs.readFileSync(pasta(`${nome}-pedido.json`), "utf8"));
  const frames = [];
  let ready;
  let recebidos = 0;
  let aviso = 0;
  const guardar = (o) => {
    fs.writeFileSync(pasta(`${nome}-${tipo}.bin`), v8.serialize(o));
    process.exit(0);
  };
  const mandar = (data) => globalThis.onmessage({ data });
  globalThis.self = globalThis;
  globalThis.postMessage = (m) => {
    if (m.type === "error") throw new Error(m.message);
    if (m.time >= aviso + 0.5) console.log(`${(aviso = m.time).toFixed(1)} s simulados`);
    if (m.type === "ready") {
      ready = structuredClone(m);
      setImmediate(() => mandar({ type: "play" }));
    } else if (m.type === "frame") {
      // A simulação anda a 60 quadros por segundo; o vídeo sai a 30.
      if (recebidos++ % 2 === 0) frames.push(m);
      if (m.time >= PREVIA_S) guardar({ ready, frames });
    } else if (m.type === "finish-ready") {
      console.log(`maior vão das costuras: ${m.seamGap.toFixed(1)} mm`);
      guardar(m);
    }
  };
  await import(pathToFileURL(pasta("worker.mjs")).href);
  mandar({ type: tipo === "previa" ? "init" : "finish", setup });
}

async function fotos(nome) {
  const { navegador, p } = await abrir(nome, { width: 1100, height: 760 });
  // A foto é do Acabado; da Prévia basta um quadro com os mapas.
  const { ready, frames } = ler(`${nome}-previa.bin`);
  await reproduzir(p, { previa: { ready, frames: [frames.findLast((f) => f.maps)] }, acabado: ler(`${nome}-acabado.bin`) });
  await p.evaluate(() => window.__gravado.quadro(0));
  await p.click("[data-finish-start]");
  await p.waitForSelector('[data-finish="done"]');
  await p.waitForTimeout(2500);
  await p.click('[data-capture="tres"]');
  await p.waitForFunction(() => document.querySelectorAll("[data-captures] img").length === 3);
  const imagens = await p.$$eval("[data-captures] img", (x) => x.map((i) => i.src));
  const angulos = nome === "jeans" ? ["frente"] : ["frente", "costas", "lado"];
  angulos.forEach((a, i) => fs.writeFileSync(path.join(SAIDA, `${nome}-${a}.jpg`), Buffer.from(imagens[i].split(",")[1], "base64")));
  await navegador.close();
}

/** A costura e, girando a câmera, o mapa de pressão: 1280 × 800, quadro a quadro. */
async function video() {
  const { navegador, p } = await abrir("jeans", { width: 1280, height: 800 });
  await reproduzir(p, { previa: ler("jeans-previa.bin") });
  // Só as faixas da demonstração saem, para a cena caber inteira.
  await p.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await p.evaluate(() => {
    for (const e of document.querySelectorAll("p,div")) {
      const texto = e.textContent.trim();
      if (e.children.length > 1 || !/^(Demonstração ·|Provando o molde)/i.test(texto)) continue;
      (/^D/i.test(texto) && e.parentElement.textContent.trim() === texto ? e.parentElement : e).style.display = "none";
    }
    for (const e of document.querySelectorAll("main a, main p")) {
      if (!/teste 15 dias/.test(e.textContent)) continue;
      let x = e;
      while (x.parentElement && x.parentElement.tagName !== "MAIN") x = x.parentElement;
      x.style.display = "none";
    }
    scrollTo(0, 0);
  });
  const c = await p.locator("[data-prova-stage] canvas").boundingBox();
  const [cx, cy] = [c.x + c.width / 2, c.y + c.height / 2];
  await p.mouse.move(cx, cy);
  await p.mouse.wheel(0, 260);
  await p.waitForTimeout(400);
  const dir = pasta("quadros-video");
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir);
  const cdp = await p.context().newCDPSession(p);
  let k = 0;
  const foto = async () => {
    const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 95 });
    fs.writeFileSync(path.join(dir, `${String(k++).padStart(4, "0")}.jpg`), Buffer.from(data, "base64"));
  };
  const parado = async (n) => {
    for (let i = 0; i < n; i++) await foto();
  };
  const girar = async (n, dx) => {
    await p.mouse.move(cx, cy);
    await p.mouse.down();
    for (let i = 1; i <= n; i++) {
      const s = i / n;
      await p.mouse.move(cx + dx * s * s * (3 - 2 * s), cy);
      await foto();
    }
    await p.mouse.up();
  };
  const total = await p.evaluate(() => window.__gravado.quadros);
  for (let i = 0; i < total; i++) {
    await p.evaluate((n) => new Promise((r) => (window.__gravado.quadro(n), requestAnimationFrame(() => requestAnimationFrame(r)))), i);
    await foto();
  }
  const capa = k - 1;
  await parado(12);
  await girar(55, -85);
  await p.click('[data-view="pressao"]');
  await p.evaluate(() => scrollTo(0, 0));
  await p.waitForTimeout(500);
  await girar(85, 165);
  await parado(25);
  await navegador.close();
  const entrada = ["-v", "error", "-y", "-framerate", "30", "-i", path.join(dir, "%04d.jpg"), "-pix_fmt", "yuv420p"];
  execFileSync("ffmpeg", [...entrada, "-c:v", "libx264", "-crf", "26", "-preset", "slow", "-movflags", "+faststart", path.join(SAIDA, "prova-jeans.mp4")]);
  execFileSync("ffmpeg", [...entrada, "-c:v", "libvpx-vp9", "-crf", "43", "-b:v", "0", "-row-mt", "1", "-cpu-used", "3", path.join(SAIDA, "prova-jeans.webm")]);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", path.join(dir, `${String(capa).padStart(4, "0")}.jpg`), "-q:v", "4", path.join(SAIDA, "prova-jeans.jpg")]);
}

const etapas = { pedido, previa: () => simular(roupa, "previa"), acabado: () => simular(roupa, "acabado"), fotos: () => fotos(roupa), video };
if (!etapas[etapa] || !TECIDO[roupa]) throw new Error("Use: pedido | previa | acabado | fotos | video, e jeans ou moletom.");
await etapas[etapa]();
