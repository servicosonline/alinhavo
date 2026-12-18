import {
  CURRENT_SCHEMA,
  anchorAt,
  FABRIC_ROLES,
  FABRIC_ROLE_PT,
  HOLE_DIAMETER_DEFAULT,
  validatePattern,
  type FabricRole,
  type Hole,
  type InternalLine,
  type Notch,
  type PatternDocument,
  type Piece,
  type Point,
  type Segment,
} from "@alinhavo/geometry";

/**
 * Importação de moldes em DXF-AAMA / ASTM (ASCII DXF R12+).
 * Lê blocos (`BLOCKS`) ou entidades soltas (`ENTITIES`), inverte o eixo Y do DXF,
 * detecta unidades (mm vs. polegadas × 25,4), reconstrói contornos da camada 14
 * (linha de costura) ou camada 1 (linha de corte), fio (camada 7), piques (camada 4),
 * linhas internas (camada 8: LINE e POLYLINE aberta) e furos (camada 13, POINT; o
 * diâmetro não vem no arquivo e entra o padrão `HOLE_DIAMETER_DEFAULT`),
 * metadados (`Piece Name`, `Size`, `Quantity`, `Material`, `Sample Size`) e calcula
 * automaticamente a gradação (`grading`) quando o arquivo traz vários tamanhos da mesma peça.
 */

export type DxfImportResult =
  | { ok: true; doc: PatternDocument; styleName: string | null; warnings: string[] }
  | { ok: false; error: string };

type RawEntity =
  | { type: "POLYLINE"; layer: string; closed: boolean; vertices: Point[] }
  | { type: "LINE"; layer: string; from: Point; to: Point }
  | { type: "POINT"; layer: string; at: Point }
  | { type: "TEXT"; layer: string; at: Point; text: string }
  | { type: "INSERT"; layer: string; name: string; at: Point };

type RawBlock = { name: string; entities: RawEntity[] };

const round1 = (v: number) => Math.round(v * 10) / 10;

function parseFabricRoleLabel(raw: string): FabricRole | undefined {
  const lower = raw.toLowerCase();
  for (const r of FABRIC_ROLES) {
    if (lower.includes(r) || lower.includes(FABRIC_ROLE_PT[r].toLowerCase())) return r === "principal" ? undefined : r;
  }
  if (lower.includes("lining") || lower.includes("forro")) return "forro";
  if (lower.includes("interlining") || lower.includes("fusible") || lower.includes("entretela")) return "entretela";
  if (lower.includes("contrast") || lower.includes("rib")) return "contraste";
  return undefined;
}

// SECTION: DXF_TOKENIZER

type ParsedDxf = {
  insunits: number | null;
  blocks: Map<string, RawBlock>;
  entities: RawEntity[];
};

function parseRawDxf(content: string): ParsedDxf {
  const lines = content.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const pairs: { code: number; val: string }[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i]!.trim());
    if (!Number.isFinite(code)) continue;
    pairs.push({ code, val: lines[i + 1]!.trim() });
  }

  let insunits: number | null = null;
  const blocks = new Map<string, RawBlock>();
  const entities: RawEntity[] = [];

  let section = "";
  let currentBlock: RawBlock | null = null;
  let i = 0;

  const readEntityList = (target: RawEntity[], stopOnEndblk: boolean) => {
    while (i < pairs.length) {
      const p = pairs[i]!;
      if (p.code === 0 && (p.val === "ENDSEC" || (stopOnEndblk && p.val === "ENDBLK"))) {
        if (stopOnEndblk && p.val === "ENDBLK") {
          i++;
          while (i < pairs.length && pairs[i]!.code !== 0) i++;
        }
        return;
      }
      if (p.code !== 0) {
        i++;
        continue;
      }
      const kind = p.val.toUpperCase();
      i++;
      if (kind === "POLYLINE") {
        let layer = "0";
        let flags = 0;
        while (i < pairs.length && pairs[i]!.code !== 0) {
          if (pairs[i]!.code === 8) layer = pairs[i]!.val;
          if (pairs[i]!.code === 70) flags = Number(pairs[i]!.val) || 0;
          i++;
        }
        const vertices: Point[] = [];
        while (i < pairs.length && pairs[i]!.code === 0 && pairs[i]!.val.toUpperCase() === "VERTEX") {
          i++;
          let x = 0;
          let y = 0;
          while (i < pairs.length && pairs[i]!.code !== 0) {
            if (pairs[i]!.code === 10) x = Number(pairs[i]!.val) || 0;
            if (pairs[i]!.code === 20) y = Number(pairs[i]!.val) || 0;
            i++;
          }
          vertices.push({ x, y });
        }
        if (i < pairs.length && pairs[i]!.code === 0 && pairs[i]!.val.toUpperCase() === "SEQEND") {
          i++;
          while (i < pairs.length && pairs[i]!.code !== 0) i++;
        }
        target.push({ type: "POLYLINE", layer, closed: (flags & 1) === 1, vertices });
      } else if (kind === "LWPOLYLINE") {
        let layer = "0";
        let flags = 0;
        const vertices: Point[] = [];
        let curX: number | null = null;
        while (i < pairs.length && pairs[i]!.code !== 0) {
          const c = pairs[i]!.code;
          const v = pairs[i]!.val;
          if (c === 8) layer = v;
          else if (c === 70) flags = Number(v) || 0;
          else if (c === 10) curX = Number(v) || 0;
          else if (c === 20 && curX !== null) {
            vertices.push({ x: curX, y: Number(v) || 0 });
            curX = null;
          }
          i++;
        }
        target.push({ type: "POLYLINE", layer, closed: (flags & 1) === 1, vertices });
      } else if (kind === "LINE") {
        let layer = "0";
        let x1 = 0, y1 = 0, x2 = 0, y2 = 0;
        while (i < pairs.length && pairs[i]!.code !== 0) {
          const c = pairs[i]!.code;
          const v = Number(pairs[i]!.val) || 0;
          if (c === 8) layer = pairs[i]!.val;
          else if (c === 10) x1 = v;
          else if (c === 20) y1 = v;
          else if (c === 11) x2 = v;
          else if (c === 21) y2 = v;
          i++;
        }
        target.push({ type: "LINE", layer, from: { x: x1, y: y1 }, to: { x: x2, y: y2 } });
      } else if (kind === "POINT") {
        let layer = "0";
        let x = 0, y = 0;
        while (i < pairs.length && pairs[i]!.code !== 0) {
          if (pairs[i]!.code === 8) layer = pairs[i]!.val;
          else if (pairs[i]!.code === 10) x = Number(pairs[i]!.val) || 0;
          else if (pairs[i]!.code === 20) y = Number(pairs[i]!.val) || 0;
          i++;
        }
        target.push({ type: "POINT", layer, at: { x, y } });
      } else if (kind === "TEXT" || kind === "MTEXT") {
        let layer = "0";
        let x = 0, y = 0;
        let text = "";
        while (i < pairs.length && pairs[i]!.code !== 0) {
          if (pairs[i]!.code === 8) layer = pairs[i]!.val;
          else if (pairs[i]!.code === 10) x = Number(pairs[i]!.val) || 0;
          else if (pairs[i]!.code === 20) y = Number(pairs[i]!.val) || 0;
          else if (pairs[i]!.code === 1) text = pairs[i]!.val;
          i++;
        }
        target.push({ type: "TEXT", layer, at: { x, y }, text });
      } else if (kind === "INSERT") {
        let layer = "0";
        let name = "";
        let x = 0, y = 0;
        while (i < pairs.length && pairs[i]!.code !== 0) {
          if (pairs[i]!.code === 8) layer = pairs[i]!.val;
          else if (pairs[i]!.code === 2) name = pairs[i]!.val;
          else if (pairs[i]!.code === 10) x = Number(pairs[i]!.val) || 0;
          else if (pairs[i]!.code === 20) y = Number(pairs[i]!.val) || 0;
          i++;
        }
        target.push({ type: "INSERT", layer, name, at: { x, y } });
      } else {
        while (i < pairs.length && pairs[i]!.code !== 0) i++;
      }
    }
  };

  while (i < pairs.length) {
    const p = pairs[i]!;
    if (p.code === 0 && p.val.toUpperCase() === "SECTION") {
      i++;
      if (i < pairs.length && pairs[i]!.code === 2) {
        section = pairs[i]!.val.toUpperCase();
        i++;
      }
      if (section === "ENTITIES") readEntityList(entities, false);
      continue;
    }
    if (p.code === 0 && p.val.toUpperCase() === "ENDSEC") {
      section = "";
      i++;
      continue;
    }
    if (section === "HEADER" && p.code === 9 && p.val === "$INSUNITS") {
      i++;
      if (i < pairs.length && pairs[i]!.code === 70) {
        insunits = Number(pairs[i]!.val);
        i++;
      }
      continue;
    }
    if (section === "BLOCKS" && p.code === 0 && p.val.toUpperCase() === "BLOCK") {
      i++;
      let bName = "";
      while (i < pairs.length && pairs[i]!.code !== 0) {
        if (pairs[i]!.code === 2 || pairs[i]!.code === 3) bName = bName || pairs[i]!.val;
        i++;
      }
      currentBlock = { name: bName || `BLOCK_${blocks.size + 1}`, entities: [] };
      readEntityList(currentBlock.entities, true);
      blocks.set(currentBlock.name, currentBlock);
      currentBlock = null;
      continue;
    }
    i++;
  }
  return { insunits, blocks, entities };
}

// SECTION: PIECE_BUILDER

const dist = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

function dedupPolygon(pts: readonly Point[], scale: number): Point[] {
  const out: Point[] = [];
  for (const raw of pts) {
    const p = { x: round1(raw.x * scale), y: round1(-raw.y * scale) };
    if (out.length === 0 || dist(out.at(-1)!, p) > 0.2) out.push(p);
  }
  if (out.length > 2 && dist(out[0]!, out.at(-1)!) <= 0.5) out.pop();
  return out;
}

function pickCorners(poly: readonly Point[], turnPoints: readonly Point[]): number[] {
  const n = poly.length;
  if (n <= 4) return poly.map((_, i) => i);
  const cornerSet = new Set<number>();
  for (const tp of turnPoints) {
    let bestIdx = -1;
    let bestD = Infinity;
    for (let i = 0; i < n; i++) {
      const d = dist(poly[i]!, tp);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0 && bestD <= 2.5) cornerSet.add(bestIdx);
  }
  if (cornerSet.size >= 3) {
    return [...cornerSet].sort((a, b) => a - b);
  }
  // Sem camada 2 explícita: detecta quinas por mudança de direção (> 22°) + sempre o vértice 0.
  cornerSet.add(0);
  for (let i = 0; i < n; i++) {
    const prev = poly[(i - 1 + n) % n]!;
    const cur = poly[i]!;
    const next = poly[(i + 1) % n]!;
    const v1x = cur.x - prev.x;
    const v1y = cur.y - prev.y;
    const v2x = next.x - cur.x;
    const v2y = next.y - cur.y;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < 1e-3 || l2 < 1e-3) continue;
    const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
    const angleDeg = (Math.acos(cos) * 180) / Math.PI;
    if (angleDeg >= 22) cornerSet.add(i);
  }
  if (cornerSet.size < 3) {
    return poly.map((_, i) => i);
  }
  return [...cornerSet].sort((a, b) => a - b);
}

function buildSegmentBetween(chain: readonly Point[], toId: string): Segment {
  if (chain.length <= 2) return { kind: "line", to: toId };
  const a = chain[0]!;
  const b = chain.at(-1)!;
  const chord = dist(a, b);
  if (chord < 1) return { kind: "line", to: toId };
  let maxDev = 0;
  for (let i = 1; i < chain.length - 1; i++) {
    const p = chain[i]!;
    const dev = Math.abs((b.y - a.y) * p.x - (b.x - a.x) * p.y + b.x * a.y - b.y * a.x) / chord;
    if (dev > maxDev) maxDev = dev;
  }
  if (maxDev <= 0.35) return { kind: "line", to: toId };
  // Ajusta Bezier cúbica simples pelos pontos de 1/3 e 2/3 da polilinha.
  const cum: number[] = [0];
  for (let i = 1; i < chain.length; i++) cum.push(cum[i - 1]! + dist(chain[i - 1]!, chain[i]!));
  const total = cum.at(-1)! || 1;
  const sampleAt = (tTarget: number): Point => {
    const dTarget = tTarget * total;
    for (let i = 1; i < cum.length; i++) {
      if (cum[i]! >= dTarget) {
        const d0 = cum[i - 1]!;
        const span = Math.max(1e-6, cum[i]! - d0);
        const f = (dTarget - d0) / span;
        return {
          x: chain[i - 1]!.x + (chain[i]!.x - chain[i - 1]!.x) * f,
          y: chain[i - 1]!.y + (chain[i]!.y - chain[i - 1]!.y) * f,
        };
      }
    }
    return b;
  };
  const p1 = sampleAt(1 / 3);
  const p2 = sampleAt(2 / 3);
  // Inversão de B(1/3) e B(2/3) para achar c1 e c2.
  const c1 = {
    x: round1((-5 * a.x + 18 * p1.x - 9 * p2.x + 2 * b.x) / 6),
    y: round1((-5 * a.y + 18 * p1.y - 9 * p2.y + 2 * b.y) / 6),
  };
  const c2 = {
    x: round1((2 * a.x - 9 * p1.x + 18 * p2.x - 5 * b.x) / 6),
    y: round1((2 * a.y - 9 * p1.y + 18 * p2.y - 5 * b.y) / 6),
  };
  return { kind: "cubic", c1, c2, to: toId };
}

type ExtractedCandidate = {
  pieceName: string;
  size: string | null;
  quantity: number;
  fabricRole?: FabricRole;
  sewPoly: Point[] | null;
  cutPoly: Point[] | null;
  turnPoints: Point[];
  grainLine: { from: Point; to: Point } | null;
  notchLines: { from: Point; to: Point }[];
  /** Camada 8, em mm com Y para baixo: cada uma é a sequência de pontos da linha. */
  internalChains: Point[][];
  /** Camada 13: centros dos furos. */
  holeCenters: Point[];
};

function extractFromEntityGroup(entities: readonly RawEntity[], offset: Point, scale: number, fallbackName: string): ExtractedCandidate | null {
  const shift = (p: Point): Point => ({ x: p.x + offset.x, y: p.y + offset.y });
  let pieceName = fallbackName;
  let size: string | null = null;
  let quantity = 1;
  let fabricRole: FabricRole | undefined;
  let sewPoly: Point[] | null = null;
  let cutPoly: Point[] | null = null;
  const turnPoints: Point[] = [];
  let grainLine: { from: Point; to: Point } | null = null;
  const notchLines: { from: Point; to: Point }[] = [];
  const internalChains: Point[][] = [];
  const holeCenters: Point[] = [];
  let closedOn8: Point[] | null = null;
  const toMm = (p: Point): Point => {
    const s = shift(p);
    return { x: round1(s.x * scale), y: round1(-s.y * scale) };
  };

  for (const e of entities) {
    const layer = e.layer.trim().toUpperCase();
    if (e.type === "TEXT") {
      const mName = /^Piece\s*Name:\s*(.+)$/i.exec(e.text);
      if (mName) pieceName = mName[1]!.trim();
      const mSize = /^Size:\s*(.+)$/i.exec(e.text);
      if (mSize) size = mSize[1]!.trim();
      const mQty = /^Quantity:\s*(\d+)/i.exec(e.text);
      if (mQty) quantity = Math.max(1, Math.min(20, Number(mQty[1])));
      const mMat = /^Material:\s*(.+)$/i.exec(e.text);
      if (mMat) fabricRole = parseFabricRoleLabel(mMat[1]!);
    } else if (e.type === "POLYLINE" && layer === "8") {
      // Linha interna. Polilinha fechada só vira contorno se o arquivo não tiver outro (abaixo).
      const pts: Point[] = [];
      for (const v of e.vertices) {
        const p = toMm(v);
        if (!pts.length || dist(pts.at(-1)!, p) > 0.2) pts.push(p);
      }
      if (pts.length >= 2) internalChains.push(pts);
      if (e.closed && pts.length >= 3 && (!closedOn8 || pts.length > closedOn8.length)) closedOn8 = pts;
    } else if (e.type === "POLYLINE" && e.vertices.length >= 3) {
      const pts = dedupPolygon(e.vertices.map(shift), scale);
      if (pts.length < 3) continue;
      if (layer === "14" || layer.includes("SEW")) {
        if (!sewPoly || pts.length > sewPoly.length) sewPoly = pts;
      } else if (layer === "1" || layer === "0" || layer.includes("CUT") || layer.includes("BOUNDARY")) {
        if (!cutPoly || pts.length > cutPoly.length) cutPoly = pts;
      } else if (!sewPoly && !cutPoly) {
        cutPoly = pts;
      }
    } else if (e.type === "POINT") {
      if (layer === "13" || layer.includes("DRILL")) {
        holeCenters.push(toMm(e.at));
      } else if (layer === "2" || layer === "3") {
        const s = shift(e.at);
        turnPoints.push({ x: round1(s.x * scale), y: round1(-s.y * scale) });
      }
    } else if (e.type === "LINE") {
      const a = shift(e.from);
      const b = shift(e.to);
      const pA = { x: round1(a.x * scale), y: round1(-a.y * scale) };
      const pB = { x: round1(b.x * scale), y: round1(-b.y * scale) };
      if (layer === "7" || layer.includes("GRAIN")) {
        if (dist(pA, pB) > 1) grainLine = { from: pA, to: pB };
      } else if (layer === "4" || layer.includes("NOTCH") || layer.includes("SLIT")) {
        if (dist(pA, pB) > 0.3) notchLines.push({ from: pA, to: pB });
      } else if (layer === "8") {
        if (dist(pA, pB) > 0.5) internalChains.push([pA, pB]);
      }
    }
  }
  if (!sewPoly && !cutPoly && closedOn8) {
    // Arquivo que desenha a costura na camada 8: a maior polilinha fechada dela é o contorno.
    const contour: Point[] = closedOn8;
    sewPoly = contour;
    internalChains.splice(internalChains.indexOf(contour), 1);
  }
  if (!sewPoly && !cutPoly) return null;
  return { pieceName, size, quantity, fabricRole, sewPoly, cutPoly, turnPoints, grainLine, notchLines, internalChains, holeCenters };
}

function estimateSeamAllowance(cutPoly: readonly Point[], sewPoly: readonly Point[]): number {
  if (cutPoly.length === 0 || sewPoly.length === 0) return 0;
  const pointToPolyDist = (pt: Point, poly: readonly Point[]) => {
    let best = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!;
      const b = poly[(i + 1) % poly.length]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      const t = len2 > 1e-6 ? Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / len2)) : 0;
      const d = Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy));
      if (d < best) best = d;
    }
    return best;
  };
  const samples: number[] = [];
  const step = Math.max(1, Math.floor(sewPoly.length / 24));
  for (let i = 0; i < sewPoly.length; i += step) {
    samples.push(pointToPolyDist(sewPoly[i]!, cutPoly));
  }
  samples.sort((a, b) => a - b);
  const median = samples[Math.floor(samples.length / 2)] ?? 0;
  return median < 0.8 ? 0 : Math.min(100, round1(median));
}

function buildPieceFromCandidate(cand: ExtractedCandidate, id: string): Piece | null {
  const basePoly = cand.sewPoly ?? cand.cutPoly;
  if (!basePoly || basePoly.length < 3) return null;
  const corners = pickCorners(basePoly, cand.turnPoints);
  if (corners.length < 3) return null;

  const points: Record<string, Point> = {};
  const cornerIds = corners.map((_, idx) => `p${idx + 1}`);
  for (let idx = 0; idx < corners.length; idx++) {
    const pt = basePoly[corners[idx]!]!;
    points[cornerIds[idx]!] = { x: pt.x, y: pt.y };
  }

  const outline: Segment[] = [];
  const segRanges: { startIdx: number; endIdx: number; cumLen: number[] }[] = [];
  const n = basePoly.length;
  for (let c = 0; c < corners.length; c++) {
    const startIdx = corners[c]!;
    const endIdx = corners[(c + 1) % corners.length]!;
    const nextCornerId = cornerIds[(c + 1) % corners.length]!;
    const chain: Point[] = [basePoly[startIdx]!];
    let k = (startIdx + 1) % n;
    while (k !== endIdx) {
      chain.push(basePoly[k]!);
      k = (k + 1) % n;
    }
    chain.push(basePoly[endIdx]!);
    outline.push(buildSegmentBetween(chain, nextCornerId));
    const cumLen: number[] = [0];
    for (let j = 1; j < chain.length; j++) cumLen.push(cumLen[j - 1]! + dist(chain[j - 1]!, chain[j]!));
    segRanges.push({ startIdx, endIdx, cumLen });
  }

  const seamAllowance = cand.sewPoly && cand.cutPoly ? estimateSeamAllowance(cand.cutPoly, cand.sewPoly) : 0;

  const notches: Notch[] = [];
  for (const nl of cand.notchLines) {
    // Projeta a ponta do pique mais próxima do contorno base
    let bestSeg = 0;
    let bestT = 0.5;
    let bestD = Infinity;
    for (let s = 0; s < corners.length; s++) {
      const a = points[cornerIds[s]!]!;
      const b = points[cornerIds[(s + 1) % corners.length]!]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      if (len2 < 1e-6) continue;
      for (const probe of [nl.from, nl.to]) {
        const t = Math.max(0.02, Math.min(0.98, ((probe.x - a.x) * dx + (probe.y - a.y) * dy) / len2));
        const d = Math.hypot(probe.x - (a.x + t * dx), probe.y - (a.y + t * dy));
        if (d < bestD) {
          bestD = d;
          bestSeg = s;
          bestT = round1(t * 100) / 100;
        }
      }
    }
    if (bestD <= Math.max(25, seamAllowance * 2 + 10)) {
      notches.push({ id: `n${notches.length + 1}`, segment: bestSeg, t: Math.max(0.05, Math.min(0.95, bestT)) });
    }
  }

  const piece: Piece = {
    id,
    name: cand.pieceName || id,
    points,
    start: cornerIds[0]!,
    outline,
    seamAllowance,
    ...(cand.quantity === 2 ? { cutPair: true as const } : {}),
    ...(notches.length > 0 ? { notches } : {}),
  };
  // Linhas internas e furos presos ao ponto mais perto (seguem a gradação dele).
  const lines: InternalLine[] = [];
  for (const chain of cand.internalChains) {
    const from = anchorAt(piece, chain[0]!);
    const to = anchorAt(piece, chain.at(-1)!);
    if (!from || !to || dist(chain[0]!, chain.at(-1)!) < 0.5) continue;
    const line: InternalLine = { id: `L${lines.length + 1}`, from, to };
    const seg = buildSegmentBetween(chain, "fim");
    if (seg.kind === "cubic") {
      line.c1 = { x: round1(seg.c1.x - chain[0]!.x), y: round1(seg.c1.y - chain[0]!.y) };
      line.c2 = { x: round1(seg.c2.x - chain.at(-1)!.x), y: round1(seg.c2.y - chain.at(-1)!.y) };
    }
    lines.push(line);
  }
  if (lines.length) piece.lines = lines;
  const holes: Hole[] = [];
  for (const c of cand.holeCenters) {
    const at = anchorAt(piece, c);
    if (at) holes.push({ id: `F${holes.length + 1}`, ...at, diameter: HOLE_DIAMETER_DEFAULT });
  }
  if (holes.length) piece.holes = holes;
  if (cand.fabricRole) piece.fabricRole = cand.fabricRole;
  if (cand.grainLine) {
    piece.grainline = { from: { ...cand.grainLine.from }, to: { ...cand.grainLine.to } };
  }
  return piece;
}

function slugPieceId(name: string, index: number, used: Set<string>): string {
  const base =
    name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 32) || `peca_${index + 1}`;
  let id = base;
  let n = 2;
  while (used.has(id)) {
    id = `${base}_${n++}`;
  }
  used.add(id);
  return id;
}

export function importDxfAama(content: string): DxfImportResult {
  if (!content || typeof content !== "string" || !content.includes("SECTION")) {
    return { ok: false, error: "O arquivo não parece ser um DXF ASCII válido." };
  }

  const parsed = parseRawDxf(content);
  // $INSUNITS = 1 => polegadas (× 25,4); 5 => centímetros (× 10); default => milímetros (× 1).
  const scale = parsed.insunits === 1 ? 25.4 : parsed.insunits === 5 ? 10 : 1;
  const warnings: string[] = [];
  if (parsed.insunits === 1) warnings.push("Unidade detectada em polegadas ($INSUNITS=1): convertida para milímetros.");

  let styleName: string | null = null;
  let sampleSize: string | null = null;
  for (const e of parsed.entities) {
    if (e.type === "TEXT") {
      const mStyle = /^Style\s*Name:\s*(.+)$/i.exec(e.text);
      if (mStyle) styleName = mStyle[1]!.trim();
      const mSample = /^Sample\s*Size:\s*(.+)$/i.exec(e.text);
      if (mSample) sampleSize = mSample[1]!.trim();
    }
  }

  const candidates: ExtractedCandidate[] = [];
  const insertedBlocks = new Set<string>();
  for (const e of parsed.entities) {
    if (e.type === "INSERT") {
      const blk = parsed.blocks.get(e.name);
      if (blk) {
        insertedBlocks.add(blk.name);
        const cand = extractFromEntityGroup(blk.entities, e.at, scale, blk.name);
        if (cand) candidates.push(cand);
      }
    }
  }
  for (const [bName, blk] of parsed.blocks) {
    if (insertedBlocks.has(bName) || bName.startsWith("*")) continue;
    const cand = extractFromEntityGroup(blk.entities, { x: 0, y: 0 }, scale, bName);
    if (cand) candidates.push(cand);
  }
  if (candidates.length === 0) {
    // DXF sem blocos (entidades soltas em ENTITIES): separa cada polilinha fechada de costura/corte.
    const loosePolys = parsed.entities.filter((e) => e.type === "POLYLINE" && e.vertices.length >= 3);
    for (let idx = 0; idx < loosePolys.length; idx++) {
      const cand = extractFromEntityGroup([loosePolys[idx]!], { x: 0, y: 0 }, scale, `Peça ${idx + 1}`);
      if (cand) candidates.push(cand);
    }
  }
  if (candidates.length === 0) {
    return { ok: false, error: "Nenhuma peça encontrada no DXF (esperadas polilinhas nas camadas 1 ou 14)." };
  }

  // Agrupa candidatos pelo nome da peça para juntar tamanhos da grade.
  const byName = new Map<string, ExtractedCandidate[]>();
  const sizeOrder: string[] = [];
  for (const c of candidates) {
    const key = c.pieceName.trim() || "Peca";
    const list = byName.get(key) ?? [];
    list.push(c);
    byName.set(key, list);
    if (c.size && !sizeOrder.includes(c.size)) sizeOrder.push(c.size);
  }
  const sizes = sizeOrder.length > 0 ? sizeOrder : [sampleSize || "M"];
  const baseSize = sampleSize && sizes.includes(sampleSize) ? sampleSize : sizes[Math.floor((sizes.length - 1) / 2)]!;

  const pieces: Piece[] = [];
  const usedIds = new Set<string>();
  for (const [pName, group] of byName) {
    const baseCand = group.find((g) => g.size === baseSize) ?? group[0]!;
    const id = slugPieceId(pName, pieces.length, usedIds);
    const basePiece = buildPieceFromCandidate({ ...baseCand, pieceName: pName }, id);
    if (!basePiece) continue;

    // Se há mais tamanhos com o mesmo número de quinas, reconstrói a gradação.
    if (group.length > 1) {
      const pointNames = Object.keys(basePiece.points);
      const grading: NonNullable<Piece["grading"]> = {};
      for (const other of group) {
        if (!other.size || other.size === baseSize) continue;
        const otherPiece = buildPieceFromCandidate(other, `${id}_${other.size}`);
        if (!otherPiece) continue;
        for (const pId of pointNames) {
          const bPt = basePiece.points[pId];
          const oPt = otherPiece.points[pId];
          if (!bPt || !oPt) continue;
          const dx = round1(oPt.x - bPt.x);
          const dy = round1(oPt.y - bPt.y);
          if (Math.abs(dx) >= 0.1 || Math.abs(dy) >= 0.1) {
            grading[pId] ??= {};
            grading[pId]![other.size] = { x: dx, y: dy };
          }
        }
      }
      if (Object.keys(grading).length > 0) basePiece.grading = grading;
    }
    pieces.push(basePiece);
  }

  if (pieces.length === 0) {
    return { ok: false, error: "Não foi possível converter os contornos do DXF em peças válidas." };
  }
  const doc: PatternDocument = {
    schema: CURRENT_SCHEMA,
    unit: "mm",
    sizes,
    baseSize,
    pieces: pieces.slice(0, 60),
    seams: [],
  };
  const errs = validatePattern(doc);
  if (errs.length > 0) {
    return { ok: false, error: errs[0]! };
  }
  return { ok: true, doc, styleName, warnings };
}
