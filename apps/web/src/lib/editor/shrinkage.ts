import type { ShrinkageRecord } from "@alinhavo/geometry";

/**
 * Encolhimento com memória no editor (Fase 12.9): o texto do que foi
 * aplicado e os avisos quando o tecido do produto ligado ao molde mudou
 * (outro tecido, ou outro % no mesmo tecido) depois de aplicar.
 */

/** Tecido do produto ligado ao molde, como o editor recebe (null sem produto ou sem tecido). */
export type EditorFabric = {
  id: string;
  name: string;
  /** Encolhimento cadastrado no tecido, em % (null = não informado). */
  warpPct: number | null;
  weftPct: number | null;
};

/** O tecido do produto como o editor e a Prova recebem (as colunas numeric chegam como texto). */
export function editorFabric(
  f: { id: string; name: string; shrinkage_warp_pct: number | string | null; shrinkage_weft_pct: number | string | null } | null,
): EditorFabric | null {
  if (!f) return null;
  const pct = (v: number | string | null) => (v === null || v === "" ? null : Number(v));
  return { id: f.id, name: f.name, warpPct: pct(f.shrinkage_warp_pct), weftPct: pct(f.shrinkage_weft_pct) };
}

/** "3" ou "2,5": o % com vírgula, sem zeros sobrando. */
export function formatPct(pct: number): string {
  return String(Math.round(pct * 100) / 100).replace(".", ",");
}

const pair = (warp: number, weft: number) => `urdume ${formatPct(warp)}%, trama ${formatPct(weft)}%`;

/** O tecido tem os dois sentidos cadastrados (os dois podem ser 0). */
export function fabricHasShrinkage(f: EditorFabric | null): f is EditorFabric & { warpPct: number; weftPct: number } {
  return !!f && f.warpPct !== null && f.weftPct !== null;
}

/** Valores iniciais dos campos: o % do tecido do produto, ou vazio. */
export function shrinkageDefaults(f: EditorFabric | null): { warp: string; weft: string } {
  if (!f) return { warp: "", weft: "" };
  return { warp: f.warpPct === null ? "" : formatPct(f.warpPct), weft: f.weftPct === null ? "" : formatPct(f.weftPct) };
}

/** "Encolhimento aplicado: urdume 3%, trama 5% (Denim 12 oz)": o nome só quando o tecido ainda é o do produto. */
export function shrinkageAppliedText(s: ShrinkageRecord, f: EditorFabric | null): string {
  const origin = s.fabricId ? (f && f.id === s.fabricId ? ` (${f.name})` : " (de um tecido que não está mais ligado)") : " (digitado à mão)";
  return `Encolhimento aplicado: ${pair(s.warpPct, s.weftPct)}${origin}`;
}

const near = (a: number, b: number) => Math.abs(a - b) < 0.005;

/**
 * Avisos sobre o encolhimento: com ele aplicado, quando o tecido do produto
 * mudou ou o % do tecido mudou; sem ele, quando o tecido não tem o %
 * cadastrado ("a confirmar").
 */
export function shrinkageWarnings(s: ShrinkageRecord | undefined, f: EditorFabric | null): string[] {
  if (!s) {
    if (f && !fabricHasShrinkage(f)) {
      return [`O tecido ${f.name} está sem encolhimento cadastrado (urdume e trama): a confirmar no teste de lavanderia.`];
    }
    return [];
  }
  const out: string[] = [];
  if (s.fabricId) {
    if (!f) out.push("O produto não tem mais o tecido usado no encolhimento. Confira se o molde continua compensado.");
    else if (f.id !== s.fabricId) {
      out.push(`O tecido do produto mudou depois de aplicar (agora: ${f.name}). Desfaça o encolhimento e aplique o do tecido novo.`);
    }
  }
  const same = !s.fabricId || (f && f.id === s.fabricId);
  if (same && fabricHasShrinkage(f) && (!near(f.warpPct, s.warpPct) || !near(f.weftPct, s.weftPct))) {
    out.push(
      s.fabricId
        ? `O encolhimento do tecido mudou depois de aplicar (agora: ${pair(f.warpPct, f.weftPct)}). Desfaça e aplique de novo.`
        : `O tecido do produto tem ${pair(f.warpPct, f.weftPct)}, diferente do aplicado.`,
    );
  }
  return out;
}

/** Lê os campos (vazio = 0) e devolve os % ou o erro em português. */
export function parseShrinkageFields(warp: string, weft: string): { warpPct: number; weftPct: number } | { error: string } {
  const parse = (v: string) => (v.trim() === "" ? 0 : Number(v.trim().replace(",", ".")));
  const warpPct = parse(warp);
  const weftPct = parse(weft);
  const ok = (v: number) => Number.isFinite(v) && v >= 0 && v <= 50;
  if (!ok(warpPct) || !ok(weftPct) || (warpPct === 0 && weftPct === 0)) {
    return { error: "Informe entre 0 e 50% em pelo menos um dos sentidos." };
  }
  return { warpPct, weftPct };
}

/** Se os campos são o % do tecido do produto: só então o registro guarda o tecido. */
export function fieldsMatchFabric(f: EditorFabric | null, warpPct: number, weftPct: number): boolean {
  return fabricHasShrinkage(f) && near(f.warpPct, warpPct) && near(f.weftPct, weftPct);
}
