/**
 * Arruma as partes no papel da plotter (PDF em A0 ou rolo). É só para gastar
 * menos papel: não é o encaixe no tecido, então gira a parte 90° sem olhar o fio.
 * Medidas em mm, Y para baixo.
 */

/** Folga entre as partes e até a borda da área. */
export const PLOT_PAD = 5;

export type Placement = { x: number; y: number; /** Girada 90°. */ turned: boolean };

type Page = { width: number; pageHeight: number; top: number };
type Arranged = { placements: Placement[]; width: number; height: number };

/**
 * Fileiras na largura do papel, as partes mais altas primeiro, cada uma na primeira fileira em que cabe.
 * `top` fica livre no alto da primeira página, e a parte que cabe numa página não é cortada entre duas.
 * A parte mais larga que o papel passa da largura: o PDF a divide em folhas para emendar.
 */
export function arrange(items: readonly { w: number; h: number }[], page: Page): Arranged {
  const flat = shelves(items, page, true);
  const upright = shelves(items, page, false);
  const cols = (a: Arranged) => Math.ceil(a.width / page.width);
  if (cols(flat) !== cols(upright)) return cols(flat) < cols(upright) ? flat : upright;
  // Empate: de pé, como no editor.
  return flat.height < upright.height ? flat : upright;
}

/** `lay`: deita a parte (o lado menor na altura) sempre que couber; senão, só gira a que não cabe de pé. */
function shelves(items: readonly { w: number; h: number }[], page: Page, lay: boolean): Arranged {
  const room = page.width - PLOT_PAD * 2;
  const boxes = items.map(({ w, h }, i) => {
    const fits = w <= room;
    const fitsTurned = h <= room;
    const turned = (lay && h > w && fitsTurned) || (!fits && (fitsTurned || h < w));
    return { i, turned, w: turned ? h : w, h: turned ? w : h };
  });
  boxes.sort((a, b) => b.h - a.h || b.w - a.w || a.i - b.i);

  const placements: Placement[] = new Array(items.length);
  const rows: { y: number; h: number; x: number }[] = [];
  let next = page.top + PLOT_PAD;
  let width = 0;
  for (const b of boxes) {
    let row = rows.find((r) => b.h <= r.h && r.x + b.w <= page.width - PLOT_PAD);
    if (!row) {
      const end = (Math.floor(next / page.pageHeight) + 1) * page.pageHeight;
      if (next + b.h + PLOT_PAD > end && b.h + PLOT_PAD * 2 <= page.pageHeight) next = end + PLOT_PAD;
      row = { y: next, h: b.h, x: PLOT_PAD };
      rows.push(row);
      next += b.h + PLOT_PAD;
    }
    placements[b.i] = { x: row.x, y: row.y, turned: b.turned };
    row.x += b.w + PLOT_PAD;
    width = Math.max(width, row.x);
  }
  return { placements, width, height: next };
}
