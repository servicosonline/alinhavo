-- Fase 12.17: o que o Encaixe precisa saber do tecido.
--
--   * rapport_warp_mm / rapport_weft_mm: de quanto em quanto o desenho se
--     repete no fio (comprimento) e na trama (largura), em mm. Listra
--     atravessada só tem o do fio; listra ao comprido, só o da trama; xadrez,
--     os dois. Duas casas: 0,05 mm a menos vira 5 mm em cem repetições.
--   * selvage_mm: a ourela de cada lado, fora da largura útil (tecido ramado).
--   * tubular: malha em tubo. width_mm continua sendo a largura do tecido
--     ABERTO (a volta do tubo), para o consumo e o peso não mudarem.

alter table public.fabrics
  add column rapport_warp_mm numeric(6, 2) check (rapport_warp_mm between 2 and 1000),
  add column rapport_weft_mm numeric(6, 2) check (rapport_weft_mm between 2 and 1000),
  add column selvage_mm numeric(4, 1) check (selvage_mm between 0 and 100),
  add column tubular boolean not null default false;

grant insert (rapport_warp_mm, rapport_weft_mm, selvage_mm, tubular) on public.fabrics to authenticated;
grant update (rapport_warp_mm, rapport_weft_mm, selvage_mm, tubular) on public.fabrics to authenticated;
