-- Fase 14.8: peças no contrafio.
--
-- Em tecido plano, peça girada a 90° (no contrafio) cai e encolhe diferente. O
-- encaixe continua deixando (a decisão é da modelista), mas o risco que tem peça
-- a 90° precisa aparecer marcado na lista, na ficha e na Ordem de Corte.
--
-- `markers.cross_grain_pieces`: quantas posições do layout estão a 90° ou 270°.
-- Coluna gerada, e não gatilho de insert como a `used_width_mm` (13.5): o risco
-- é imutável (`markers_imutavel`) e os que já foram salvos também precisam da
-- marca; a coluna gerada é calculada para as linhas que já existem sem passar
-- pelos gatilhos de update. Conta as peças que giraram de fato, não o modo de
-- giro: um risco "com 90°" em que nada girou não leva a marca.

alter table public.markers add column cross_grain_pieces integer
  generated always as (
    coalesce(jsonb_array_length(jsonb_path_query_array(layout, '$.placements[*] ? (@.rotation == 90 || @.rotation == 270)')), 0)
  ) stored;
