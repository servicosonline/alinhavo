/**
 * Um Supabase de mentira, só com dados de exemplo, para fotografar as telas do app sem banco e sem conta.
 * Responde o pouco do PostgREST que as páginas usam. O app roda sem nenhuma mudança: só o endereço é outro.
 * As contas (custo, saldo, atraso, economia) são do app; aqui entram só as linhas das tabelas.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

export const PORTA = 54399;
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const ORG = id(1);
export const DONO = id(2);
export const CALCA = id(101);
export const LINK_FACCAO = id(9001);

const DIA = 86_400_000;
const agora = Date.now();
/** Dia de Brasília a `n` dias de hoje. */
const dia = (n) => new Date(agora + n * DIA).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const hora = (n) => new Date(agora + n * DIA).toISOString();

export function dados(pasta) {
  const risco = (nome) => JSON.parse(fs.readFileSync(path.join(pasta, `risco-${nome}.json`), "utf8"));
  const org = { org_id: ORG };

  // Tecidos: [id, nome, preset, composição, largura mm, g/m², preço do metro em centavos]
  const fabrics = [
    [201, "Sarja com elastano", "sarja", "97% algodão, 3% elastano", 1500, 260, 3290],
    [202, "Viscose lisa", "viscose", "100% viscose", 1450, 140, 2490],
    [203, "Linho misto", "linho", "55% linho, 45% viscose", 1400, 190, 4680],
    [204, "Meia malha 30.1", "malha", "100% algodão", 1600, 165, 2150],
  ].map(([n, name, preset, composition, width_mm, weight_gsm, price_cents]) => ({
    id: id(n), ...org, name, preset, composition, width_mm, weight_gsm, price_cents,
    shrinkage_warp_pct: 2, shrinkage_weft_pct: 1, selvage_mm: null, tubular: false, rapport_warp_mm: null, rapport_weft_mm: null, created_at: hora(-90),
  }));
  const tecido = (n) => fabrics.find((f) => f.id === id(n));

  // Produtos: [id, referência, nome, tecido, molde, costura, preço-alvo]
  const linhas = [
    [101, "CAL-014", "Calça reta de sarja", 201, "calca-completa", null, 11990],
    [102, "SAI-008", "Saia evasê", 201, "saia", 980, 8990],
    [103, "BLU-021", "Blusa manga longa", 202, "blusa-manga", 1250, 9990],
    [104, "SHO-005", "Short de sarja", 201, "short", 1100, 7990],
    [105, "CAM-030", "Camiseta básica", 204, "camiseta", 520, 4990],
  ];
  const patterns = [], pattern_versions = [], products = [], markers = [];
  for (const [n, reference, name, fab, molde, sewing_cents, target_price_cents] of linhas) {
    const { doc, layout } = risco(molde);
    const pattern_id = id(n + 200);
    patterns.push({ id: pattern_id, ...org, name, current_version: 3, block_of: null, block_label: null, archived_at: null, created_at: hora(-80) });
    pattern_versions.push({ id: id(n + 300), ...org, pattern_id, number: 3, document: doc, origin: "editor", created_at: hora(-40) });
    products.push({
      id: id(n), ...org, reference, name, status: "producao", pattern_id, fabric_id: id(fab), collection_id: id(50), due_on: null,
      sewing_cents, laundry_cents: null, waste_pct: null, sealed_at: hora(-30), seal_revision: 1, sourcing_mode: "propria", target_price_cents,
      cost_ceiling_cents: null, mix_tier: "basico", reissued_from_product_id: null, pilot_consumption_m: null, pilot_measurements: null,
      sketch_board_decision: "aprovado", surface_briefing: null, laundry_briefing: null, photo_path: null, updated_at: hora(-3),
      sales_description: null, technical_description: null, collections: { name: "Verão 27", cost_ceiling_cents: null },
      operational_sequence:
        n === 101
          ? [
              ["Montar bolso faca", "Reta 1 agulha", 3.2],
              ["Fechar gancho e entrepernas", "Overloque 4 fios", 3.6],
              ["Pregar zíper e vista", "Reta 1 agulha", 4.1],
              ["Fechar laterais", "Overloque 4 fios", 2.4],
              ["Pregar cós", "Reta 1 agulha", 4.2],
              ["Fazer barra", "Reta 1 agulha", 2.1],
              ["Casear e pregar botão", "Caseadeira", 1.2],
            ].map(([operation, machine, timeMinutes]) => ({ operation, machine, timeMinutes, seamAllowanceCm: 1 }))
          : [],
    });
    markers.push({
      id: id(n + 400), ...org, product_id: id(n), fabric_id: id(fab), number: 1, pattern_version: 3, block_version: null, demand: layout.demand,
      width_mm: tecido(fab).width_mm, used_width_mm: layout.usedWidthMm ?? null, length_mm: layout.lengthMm, efficiency: layout.efficiency,
      cross_grain_pieces: 0, fabric_role: null, layout, layout_length: layout.lengthMm, layout_efficiency: layout.efficiency,
      fabrics: { price_cents: tecido(fab).price_cents }, created_at: hora(-20),
    });
  }

  // OPs: [número, produto, cor, etapa, P, M, G, entrega em dias, entradas nas etapas]
  const ops = [
    [31, 102, "Preto", "corte", 40, 80, 40, 12, [["corte", -1]]],
    [30, 104, "Caqui", "corte", 30, 60, 30, 9, [["corte", -2]]],
    [29, 103, "Off-white", "costura", 25, 50, 25, 6, [["corte", -6], ["costura", -4]]],
    [28, 105, "Branca", "faccao", 80, 160, 80, 5, [["corte", -9], ["costura", -8], ["faccao", -7]]],
    [27, 101, "Caqui", "faccao", 60, 120, 60, -3, [["corte", -21], ["costura", -19], ["faccao", -17]]],
    [26, 102, "Terracota", "acabamento", 30, 60, 30, 2, [["corte", -18], ["costura", -16], ["faccao", -14], ["acabamento", -2]]],
    [25, 105, "Preta", "pronto", 60, 120, 60, -2, [["corte", -24], ["costura", -22], ["faccao", -20], ["acabamento", -6], ["pronto", -4]]],
  ];
  const production_order_events = [];
  const production_orders = ops.map(([number, prod, colorway_name, stage, P, M, G, due, entradas]) => {
    const oid = id(1000 + number);
    const eventos = entradas.map(([s, d], i) => ({ id: id(number * 100 + i), ...org, order_id: oid, stage: s, entered_at: hora(d) }));
    production_order_events.push(...eventos);
    const p = products.find((x) => x.id === id(prod));
    const m = markers.find((x) => x.product_id === id(prod));
    return {
      id: oid, ...org, number, product_id: id(prod), colorway_id: null, colorway_name, quantities: { P, M, G }, due_on: dia(due), stage,
      marker_id: m.id, notes: null, laundry_name: null, laundry_due_on: null, laundry_sent_on: null, created_at: hora(entradas[0][1]), updated_at: hora(entradas.at(-1)[1]),
      products: { name: p.name, reference: p.reference, fabrics: { price_cents: tecido(Number(p.fabric_id.slice(-3))).price_cents } },
      markers: m, production_order_events: eventos, fabric_roll_reservations: [],
    };
  });

  const contractors = [
    [601, "Facção da Lourdes", "(47) 90000-0001", 50],
    [602, "Costura Três Irmãs", "(47) 90000-0002", 50],
    [603, "Ateliê do Nando", "(47) 90000-0003", 0],
  ].map(([n, name, contact, second_quality_pct]) => ({ id: id(n), ...org, name, contact, document: null, second_quality_pct, active: true, notes: null }));

  // Remessas: [romaneio, facção, OP, produto, cor, valor, enviado, 1ª, 2ª, extravio, prazo, status, extra]
  const lotes = [
    [42, 602, 28, 105, "Branca", 520, [80, 160, 80], 0, 0, 0, 5, "enviado", {}],
    [41, 601, 27, 101, "Caqui", 1500, [30, 60, 30], 76, 4, 0, -3, "parcial", { received_at: hora(-16), received_quantities: { P: 30, M: 60, G: 30 } }],
    [40, 603, 27, 101, "Caqui", 1500, [30, 60, 30], 118, 2, 0, -4, "concluido", {}],
    [39, 602, 26, 102, "Terracota", 980, [30, 60, 30], 120, 0, 0, -5, "concluido", {}],
  ];
  const product_subcontract_lots = lotes.map(([number, con, op, prod, colorway_name, rate_cents, [P, M, G], f, s, l, due, status, extra]) => {
    const c = contractors.find((x) => x.id === id(con));
    return {
      id: id(7000 + number), ...org, number, contractor_id: c.id, contractor_name: c.name, contractor_contact: c.contact, second_quality_pct: c.second_quality_pct,
      order_id: id(1000 + op), product_id: id(prod), colorway_name, rate_cents, sent_quantities: { P, M, G }, returned_first_qty: f, returned_second_qty: s,
      lost_qty: l, returned_by_size: null, received_quantities: null, received_at: null, declared_at: null, return_checked_at: f ? hora(-5) : null, declared_by_size: null,
      due_on: dia(due), sent_on: dia(due - 14), returned_on: status === "concluido" ? dia(-5) : null, status, seam_notes: null, return_notes: null, ...extra,
    };
  });

  const mes = dia(0).slice(0, 7);
  const lote41 = product_subcontract_lots.find((l) => l.number === 41);

  return {
    tabelas: {
      orgs: [{ id: ORG, name: "Confecção Exemplo", minute_cost_cents: 72, thumbnail_path: null }],
      org_members: ["owner", "modelista", "estilista"].map((role, i) => ({ ...org, user_id: i === 0 ? DONO : id(10 + i), role, access: null, can_create_orgs: true })),
      profiles: [{ id: DONO, user_id: DONO, first_name: "Renata", last_name: "Exemplo", avatar_path: null }],
      collections: [{ id: id(50), ...org, name: "Verão 27", archived_at: null }],
      product_trims: [["Zíper de metal 15 cm", 1, "un", 210], ["Botão de cós", 1, "un", 65], ["Etiqueta e composição", 1, "un", 38], ["Linha", 1, "un", 95]].map(
        ([name, quantity, unit, unit_price_cents], i) => ({ id: id(800 + i), ...org, product_id: CALCA, name, quantity, unit, unit_price_cents, position: i, created_at: hora(-50) }),
      ),
      contractor_payments: [[601, 60000], [602, 117600], [603, 150000]].map(([c, amount_cents], i) => ({ id: id(850 + i), ...org, contractor_id: id(c), amount_cents, paid_on: dia(-3), lot_id: null, note: null })),
      // Os Termos aceitos: sem isto, o painel para na tela do aceite.
      legal_acceptances: [{ user_id: DONO, version: fs.readFileSync(new URL("../../../apps/web/src/content/legal-version.ts", import.meta.url), "utf8").match(/= "([\d-]+)"/)?.[1] }],
      roi_settings: [
        {
          ...org, pilots_per_month: 6, fabric_per_pilot_mm: 1600, price_per_meter_cents: 3200, hours_per_pilot: 5, hour_rate_cents: 2400,
          monthly_fabric_mm: 1_200_000, efficiency_pct: 78, goal_monthly_cents: 120000,
        },
      ],
      roi_months: [{ ...org, month: `${mes}-01`, pilots_cut: 4 }],
      fabrics, patterns, pattern_versions, products, markers, production_orders, production_order_events, contractors, product_subcontract_lots,
    },
    funcoes: {
      org_plan_status: [{ plan_id: "confeccao", status: "ativa", trial_ends_at: null, days_left: null, seats: 3, payment_due_at: null, billing: "mensal" }],
      public_contractor: {
        org_name: "Confecção Exemplo",
        contractor_name: "Facção da Lourdes",
        second_quality_pct: 50,
        lots: [{ ...lote41, product_name: "Calça reta de sarja", product_reference: "CAL-014", seam_notes: "Pesponto caqui. Conferir o par do bolso.", declared_first_qty: 95, declared_second_qty: 5, declared_lost_qty: 0, declared_at: hora(-0.1), return_checked_at: hora(-5) }],
      },
      my_platform_role: null,
      ai_limit_for: 50,
      ai_generations_this_month: 0,
    },
  };
}

function filtrar(linhas, params) {
  let r = linhas;
  for (const [col, v] of params) {
    if (["select", "order", "limit", "offset", "or", "on_conflict", "columns"].includes(col)) continue;
    const [, nao, op, valor] = v.match(/^(not\.)?(\w+)\.([\s\S]*)$/) ?? [];
    if (!op) continue;
    const texto = (x) => (x == null ? null : String(x));
    const teste = {
      eq: (x) => texto(x) === valor,
      neq: (x) => texto(x) !== valor,
      is: (x) => (valor === "null" ? x == null : texto(x) === valor),
      in: (x) => valor.slice(1, -1).split(",").map((s) => s.replace(/^"|"$/g, "")).includes(texto(x)),
      gt: (x) => x > (typeof x === "number" ? Number(valor) : valor),
      gte: (x) => x >= (typeof x === "number" ? Number(valor) : valor),
      lt: (x) => x < (typeof x === "number" ? Number(valor) : valor),
      lte: (x) => x <= (typeof x === "number" ? Number(valor) : valor),
    }[op];
    if (!teste) throw new Error(`Filtro que o banco falso não conhece: ${col}=${v}`);
    r = r.filter((l) => teste(l[col] ?? null) !== Boolean(nao));
  }
  for (const o of (params.get("order") ?? "").split(",").filter(Boolean).reverse()) {
    const [col, sentido] = o.split(".");
    r = r.toSorted((a, b) => ((a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (sentido === "desc" ? -1 : 1)));
  }
  return r;
}

/** As funções que devolvem valores e contatos, cada uma com a tabela de onde saem. */
const VALORES = {
  org_values: "orgs", product_values: "products", fabric_values: "fabrics", trim_values: "product_trims", collection_values: "collections",
  roi_values: "roi_settings", contractor_details: "contractors", subcontract_lot_values: "product_subcontract_lots", subcontract_lot_contacts: "product_subcontract_lots",
};

/** Sobe o banco. As tabelas que ninguém preencheu respondem vazias e saem no aviso. */
export function subir(pasta) {
  const { tabelas, funcoes } = dados(pasta);
  const usuario = { id: DONO, aud: "authenticated", role: "authenticated", email: "renata@exemplo.test", app_metadata: {}, user_metadata: {}, created_at: hora(-90) };
  const avisados = new Set();
  const avisar = (t) => !avisados.has(t) && (avisados.add(t), console.log("  vazio:", t));
  const servidor = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${PORTA}`);
    const mandar = (corpo, status = 200, extra = {}) => {
      res.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "*", ...extra });
      res.end(JSON.stringify(corpo));
    };
    if (req.method === "OPTIONS") return mandar({});
    if (url.pathname === "/auth/v1/user") return mandar(usuario);
    const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/(\w+)/)?.[1];
    if (rpc in VALORES) {
      let corpo = "";
      for await (const c of req) corpo += c;
      const { p_ids, p_product_id } = corpo ? JSON.parse(corpo) : {};
      const todas = tabelas[VALORES[rpc]].filter((l) => (!p_ids || p_ids.includes(l.id)) && (!p_product_id || l.product_id === p_product_id));
      const linhas = todas.slice(Number(url.searchParams.get("offset")) || 0);
      return mandar(linhas, 200, { "content-range": `${linhas.length ? `0-${linhas.length - 1}` : "*"}/${todas.length}` });
    }
    if (rpc) {
      if (!(rpc in funcoes)) avisar(`rpc ${rpc}`);
      return mandar(rpc in funcoes ? funcoes[rpc] : []);
    }
    const tabela = url.pathname.match(/^\/rest\/v1\/(\w+)/)?.[1];
    if (!tabela) return mandar({}, 404);
    if (!(tabela in tabelas)) avisar(tabela);
    const todas = filtrar(tabelas[tabela] ?? [], url.searchParams);
    const limite = Number(url.searchParams.get("limit")) || todas.length;
    const linhas = todas.slice(0, limite);
    if (String(req.headers.accept).includes("vnd.pgrst.object")) {
      return linhas.length === 1 ? mandar(linhas[0]) : mandar({ code: "PGRST116", details: `The result contains ${linhas.length} rows`, message: "x", hint: null }, 406);
    }
    mandar(linhas, 200, { "content-range": `${linhas.length ? `0-${linhas.length - 1}` : "*"}/${todas.length}` });
  });
  return new Promise((ok) => servidor.listen(PORTA, () => ok(servidor)));
}

/** O cookie de sessão que o @supabase/ssr espera, com um token sem valor fora daqui. */
export function cookie(dominio) {
  const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
  const exp = Math.floor(agora / 1000) + 86_400;
  const token = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: DONO, email: "renata@exemplo.test", role: "authenticated", aud: "authenticated", exp })}.${b64("exemplo")}`;
  const sessao = { access_token: token, refresh_token: "exemplo", token_type: "bearer", expires_in: 86_400, expires_at: exp, user: { id: DONO, email: "renata@exemplo.test" } };
  return { name: "sb-localhost-auth-token", value: `base64-${b64(sessao)}`, domain: dominio, path: "/" };
}
