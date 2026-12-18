import { flattenOutline, polygonArea, type PatternDocument } from "@alinhavo/geometry";

/**
 * Regras da tela de importar DXF-AAMA (Fase 12.3). O arquivo é lido no
 * navegador por `importDxfAama` (`@alinhavo/export/dxf-import`); só o molde
 * pronto vai para o servidor.
 */

/** Quantas peças um molde importado pode ter (o leitor corta em 60). */
export const MAX_IMPORTED_PIECES = 60;
/** Maior arquivo aceito, em bytes. Um DXF-AAMA de uma grade inteira costuma ter poucos MB. */
export const MAX_DXF_BYTES = 20 * 1024 * 1024;

/** Confere o arquivo escolhido antes de ler; devolve o erro em português, ou null. */
export function checkDxfFile(file: { name: string; size: number }): string | null {
  if (!/\.dxf$/i.test(file.name)) return "Escolha um arquivo .dxf (DXF-AAMA ou ASTM, em texto).";
  if (file.size === 0) return "O arquivo está vazio.";
  if (file.size > MAX_DXF_BYTES) return "O arquivo passa de 20 MB. Exporte só o modelo que quer trazer.";
  return null;
}

/** Nome sugerido para o molde: o do modelo no DXF (Style Name) ou o do arquivo. */
export function defaultPatternName(styleName: string | null, fileName: string): string {
  const fromStyle = styleName?.trim();
  if (fromStyle) return fromStyle.slice(0, 120);
  return fileName.replace(/\.dxf$/i, "").replace(/[_]+/g, " ").trim().slice(0, 120) || "Molde importado";
}

export type ImportedPieceRow = {
  id: string;
  name: string;
  /** Área da peça no tamanho base, em mm² (para conferir a escala). */
  areaMm2: number;
  /** Tamanhos em que a peça tem gradação (além do base). */
  graded: number;
  notches: number;
  grain: boolean;
};

/** Uma linha por peça, para a pessoa conferir o que veio antes de criar o molde. */
export function importedPieces(doc: PatternDocument): ImportedPieceRow[] {
  return doc.pieces.map((p) => {
    const sizes = new Set<string>();
    for (const bySize of Object.values(p.grading ?? {})) for (const s of Object.keys(bySize)) sizes.add(s);
    return {
      id: p.id,
      name: p.name || p.id,
      areaMm2: Math.abs(polygonArea(flattenOutline(p).polygon)),
      graded: sizes.size,
      notches: p.notches?.length ?? 0,
      grain: !!p.grainline,
    };
  });
}

/** Área em m² com vírgula, para a tabela ("0,42 m²"). */
export function formatAreaM2(mm2: number): string {
  return `${(mm2 / 1_000_000).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²`;
}

/**
 * Avisos de conferência além dos do leitor: peça minúscula ou gigante costuma
 * ser unidade errada (o DXF sem $INSUNITS em polegadas ou em cm).
 */
export function scaleWarnings(rows: ImportedPieceRow[]): string[] {
  const out: string[] = [];
  const tiny = rows.filter((r) => r.areaMm2 < 100 * 100);
  const huge = rows.filter((r) => r.areaMm2 > 2000 * 2000);
  if (tiny.length) out.push(`${tiny.length === 1 ? "Uma peça tem" : `${tiny.length} peças têm`} menos de 10 × 10 cm: confira se o arquivo não está em polegadas ou centímetros.`);
  if (huge.length) out.push(`${huge.length === 1 ? "Uma peça passa" : `${huge.length} peças passam`} de 2 × 2 m: confira a unidade do arquivo.`);
  if (rows.length && rows.every((r) => !r.grain)) out.push("Nenhuma peça trouxe o fio (camada 7): o encaixe usa o eixo vertical do molde.");
  return out;
}
