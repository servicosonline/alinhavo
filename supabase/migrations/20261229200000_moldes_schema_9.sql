-- Documento do molde, formato 9 (Fase 17.3): a imagem da estampa e do bordado
-- sai de dentro do acabamento e vai uma vez para a lista `images` do
-- documento; o acabamento aponta para ela (`imageId`). Na estampa, campos
-- opcionais novos (nome, escondida, opacidade, modo no par e ajustes).
--
-- Versões já gravadas (1 a 8) continuam como estão; o app as converte na
-- leitura (migratePattern em packages/geometry). O teto de 2 MB não muda.

alter table public.pattern_versions drop constraint pattern_versions_document_check;

alter table public.pattern_versions add constraint pattern_versions_document_check check (
  -- coalesce: campo ausente dá NULL, e CHECK com NULL passaria. Aqui reprova.
  coalesce(
    document ->> 'unit' = 'mm'
    and jsonb_typeof(document -> 'sizes') = 'array'
    and jsonb_typeof(document -> 'pieces') = 'array'
    and pg_column_size(document) < 2000000
    and (
      document ->> 'schema' = '1'
      or (
        document ->> 'schema' in ('2', '3', '4', '5', '6', '7', '8', '9')
        and jsonb_typeof(document -> 'seams') = 'array'
        -- A lista de imagens é opcional; se vier, é uma lista.
        and (not document ? 'images' or jsonb_typeof(document -> 'images') = 'array')
      )
    ),
    false
  )
);
