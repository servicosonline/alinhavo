import { BIRD, BIRD_IN_LOGO, BIRD_SMALL, LOGO_BOX, NAME, STITCH, STITCH_SMALL, STITCH_SMALL_WIDTH, STITCH_WIDTH, SYMBOL_BOX } from "@alinhavo/export/brand-paths";
import { BRAND } from "@/lib/brand";

/**
 * O símbolo da Sartelia (marca/README.md, seção 4): a tesourinha pousada no alinhavo. `pieces` e `stitch` trocam
 * as cores (ex.: ave clara sobre fundo escuro). `small`: o desenho sem asa nem olho, para menos de 32 px.
 */
export function BrandSymbol({
  className = "size-8",
  pieces = "var(--tinta)",
  stitch = "var(--linha)",
  small = false,
}: {
  className?: string;
  pieces?: string;
  stitch?: string;
  small?: boolean;
}) {
  return (
    <svg viewBox={SYMBOL_BOX} className={`shrink-0 ${className}`} aria-hidden="true">
      <path d={small ? BIRD_SMALL : BIRD} fill={pieces} />
      <path d={small ? STITCH_SMALL : STITCH} fill="none" stroke={stitch} strokeWidth={small ? STITCH_SMALL_WIDTH : STITCH_WIDTH} strokeLinecap="round" />
    </svg>
  );
}

/** Logo horizontal: a tesourinha e o nome em curvas (não depende de a fonte carregar). */
export function BrandLogo({
  className = "",
  light = false,
  size = "md",
}: {
  className?: string;
  light?: boolean;
  /** md: página inicial; sm: barra do app. */
  size?: "sm" | "md";
}) {
  const ink = light ? "var(--papel)" : "var(--tinta)";
  return (
    <svg viewBox={LOGO_BOX} className={`w-auto shrink-0 ${size === "sm" ? "h-8" : "h-9"} ${className}`} role="img" aria-label={BRAND}>
      <g transform={`translate(${BIRD_IN_LOGO.x} ${BIRD_IN_LOGO.y}) scale(${BIRD_IN_LOGO.scale})`}>
        <path d={BIRD} fill={ink} />
        <path d={STITCH} fill="none" stroke="var(--linha)" strokeWidth={STITCH_WIDTH} strokeLinecap="round" />
      </g>
      <path d={NAME} fill={ink} />
    </svg>
  );
}
