-- Alinhavo · CNPJ com letras (formato da Receita Federal desde julho de 2026).
--
-- Regra oficial: as 12 primeiras posições são letras maiúsculas ou números, os 2 dígitos
-- verificadores são sempre números, e a conta é a mesma de antes (módulo 11, mesmos pesos),
-- com cada caractere valendo o código ASCII menos 48 (0 a 9 = 0 a 9, A = 17 … Z = 42).
-- Fonte: https://www.serpro.gov.br/menu/noticias/videos/calculodvcnpjalfanaumerico.pdf
--
-- O CNPJ só de números confere igual. Fica guardado sem pontuação e em maiúsculas: minúscula
-- é recusada aqui, senão o mesmo CNPJ teria duas escritas (e dois testes grátis). O app passa
-- para maiúsculas antes de gravar. A mesma regra está em apps/web/src/lib/document.ts.

create or replace function private.valid_cnpj(p text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  d int[];
  w1 int[] := array[5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  w2 int[] := array[6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  s int;
  r int;
begin
  if p collate "C" !~ '^[0-9A-Z]{12}[0-9]{2}$' or p ~ '^(\d)\1{13}$' then
    return false;
  end if;
  select array_agg(ascii(substr(p, i, 1)) - 48 order by i) into d from generate_series(1, 14) i;
  s := 0;
  for i in 1..12 loop s := s + d[i] * w1[i]; end loop;
  r := s % 11; r := case when r < 2 then 0 else 11 - r end;
  if r <> d[13] then return false; end if;
  s := 0;
  for i in 1..13 loop s := s + d[i] * w2[i]; end loop;
  r := s % 11; r := case when r < 2 then 0 else 11 - r end;
  return r = d[14];
end;
$$;
