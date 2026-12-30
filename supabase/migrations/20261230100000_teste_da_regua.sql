-- Teste da régua no cadastro do tecido (fase E de docs/10-calibracao-tecidos.md).
--
-- A confecção mede quanto a ponta de uma tira cai na borda da mesa, e a Prova
-- usa a flexão daquele tecido no lugar do caimento de 1 a 5 (drape).
--
--   * ruler_overhang_mm: quanto da tira ficou para fora da mesa.
--   * ruler_drop_warp_mm / ruler_drop_weft_mm: quanto a ponta caiu, na tira
--     cortada no fio e na cortada na trama (média do direito e do avesso).
--   * ruler_measured_on: dia da medida.
--   * bending_length_mm: o comprimento de flexão calculado no navegador; é o
--     que a Prova lê. A faixa é FABRIC_TUNING_RANGE.bendingLengthMm.
--
-- Tudo ou nada: sem as cinco, o tecido segue pelo comportamento e pelo
-- caimento, como antes. Os tecidos já cadastrados não mudam.

alter table public.fabrics
  add column ruler_overhang_mm numeric(4, 1) check (ruler_overhang_mm between 40 and 300),
  add column ruler_drop_warp_mm numeric(4, 1) check (ruler_drop_warp_mm > 0),
  add column ruler_drop_weft_mm numeric(4, 1) check (ruler_drop_weft_mm > 0),
  add column ruler_measured_on date check (ruler_measured_on >= date '2000-01-01'),
  add column bending_length_mm numeric(3, 1) check (bending_length_mm between 5 and 80);

alter table public.fabrics
  add constraint fabrics_ruler_complete check (
    num_nonnulls(ruler_overhang_mm, ruler_drop_warp_mm, ruler_drop_weft_mm, ruler_measured_on, bending_length_mm) in (0, 5)
  ),
  add constraint fabrics_ruler_drop check (
    ruler_drop_warp_mm <= ruler_overhang_mm and ruler_drop_weft_mm <= ruler_overhang_mm
  );

grant insert (ruler_overhang_mm, ruler_drop_warp_mm, ruler_drop_weft_mm, ruler_measured_on, bending_length_mm) on public.fabrics to authenticated;
grant update (ruler_overhang_mm, ruler_drop_warp_mm, ruler_drop_weft_mm, ruler_measured_on, bending_length_mm) on public.fabrics to authenticated;
