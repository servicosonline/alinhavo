import type { Variante } from "./variantes";

const TINTA = "var(--tinta)";

/** Metade direita da jaqueta; a esquerda é a mesma, espelhada no centro (x = 260). */
function Metade({ v }: { v: Variante }) {
  const contorno = { stroke: TINTA, strokeWidth: 2.6, strokeLinejoin: "round" as const };
  const pesponto = { fill: "none", stroke: v.linha.cor, strokeWidth: 2.4, strokeDasharray: "7 5", strokeLinecap: "round" as const };
  return (
    <g>
      {/* Manga e punho */}
      <path d="M390 126 C432 146 452 204 464 282 L484 428 L430 440 C424 380 414 300 376 238 C380 198 386 160 390 126 Z" fill={v.tecido.cor} {...contorno} />
      <path d="M484 428 L430 440 L435 470 L488 459 Z" fill={v.tecido.cor} {...contorno} />
      <path d="M445 437 L449 467 M458 434 L463 464 M471 431 L476 461" stroke={TINTA} strokeWidth="1.4" opacity="0.55" />
      {/* Frente, aberta em cima para o forro aparecer */}
      <path d="M302 94 L390 126 C386 160 380 198 376 238 L372 452 L266 456 L268 372 C276 270 296 180 302 94 Z" fill={v.tecido.cor} {...contorno} />
      <path d="M372 452 L266 456 L266 490 L369 485 Z" fill={v.tecido.cor} {...contorno} />
      <path d="M286 456 V488 M304 455 V487 M322 454 V487 M340 454 V486 M357 453 V485" stroke={TINTA} strokeWidth="1.4" opacity="0.55" />
      {/* Recorte do peito, cava e barra pespontados */}
      <path d="M291 190 L381 200" fill="none" stroke={TINTA} strokeWidth="2" />
      <path d="M291 199 L379 209" {...pesponto} />
      <path d="M381 134 C377 166 371 200 367 238" {...pesponto} />
      <path d="M276 446 L364 443" {...pesponto} />
      <path d="M284 372 C291 276 309 188 314 106" {...pesponto} />
      {/* Bolso embutido, com o viés */}
      <path d="M306 366 L346 302" stroke={TINTA} strokeWidth="15" strokeLinecap="square" />
      <path d="M306 366 L346 302" stroke={v.vies.cor} strokeWidth="10.5" strokeLinecap="square" />
      {/* Zíper na borda da frente */}
      <path d="M266 488 L268 372 C276 270 296 180 302 94" fill="none" stroke={TINTA} strokeWidth="10" />
      <path d="M266 488 L268 372 C276 270 296 180 302 94" fill="none" stroke={v.ziper.cor} strokeWidth="6.5" strokeDasharray="3.2 2.4" />
      {/* Gola */}
      <path d="M260 58 C292 58 310 70 316 99 L302 122 C298 100 284 88 260 88 Z" fill={v.tecido.cor} {...contorno} />
      <path d="M260 66 C288 66 302 76 308 98" {...pesponto} />
    </g>
  );
}

/**
 * Desenho técnico da jaqueta de exemplo, frente, com as cores da variante. `chamadas` liga as linhas de
 * chamada com o nome de cada acabamento (o texto completo fica ao lado, em HTML).
 */
export function Jaqueta({ v, chamadas = false, className = "" }: { v: Variante; chamadas?: boolean; className?: string }) {
  return (
    <svg viewBox={chamadas ? "-40 28 600 490" : "24 44 472 460"} className={`est-jaqueta ${className}`} aria-hidden="true">
      <path d="M216 92 C234 80 286 80 304 92 L276 380 L268 486 L252 486 L244 380 Z" fill={v.forro.cor} stroke={TINTA} strokeWidth="2" />
      <path d="M238 86 h44 v20 h-44 Z" fill="var(--papel)" stroke={TINTA} strokeWidth="1.6" />
      <Metade v={v} />
      <g transform="translate(520 0) scale(-1 1)">
        <Metade v={v} />
      </g>
      {chamadas && (
        <g fontFamily="var(--font-geist-sans), sans-serif" fontSize="21" fill="var(--costura)" stroke="none">
          <g fill="none" stroke="var(--costura)" strokeWidth="1.8">
            <path d="M260 160 L108 62 H72" />
            <path d="M424 200 L470 92 H494" />
            <path d="M194 334 L60 250 H34" />
            <path d="M267 420 L400 508 H436" />
          </g>
          {[[260, 160], [424, 200], [194, 334], [267, 420]].map(([cx, cy]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="5" fill="var(--costura)" stroke="#fff" strokeWidth="2" />
          ))}
          <text x="66" y="69" textAnchor="end">forro</text>
          <text x="500" y="99">tecido</text>
          <text x="28" y="257" textAnchor="end">viés</text>
          <text x="442" y="514">zíper</text>
        </g>
      )}
    </svg>
  );
}
