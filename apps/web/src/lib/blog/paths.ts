/** Endereços do blog. Puro: o proxy, as páginas e o robots.txt usam a mesma regra. */

/** A mesma trava do banco (`blog_posts.slug`). */
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const isSlug = (value: string) => value.length <= 80 && SLUG.test(value);

export const articlePath = (slug: string) => `/blog/${slug}`;
export const fileRoute = (slug: string) => `/blog/${slug}/arquivo`;

/** Como o arquivo é guardado no bucket e citado no texto: `<id do artigo>/<uuid>.<ext>`. */
export const IMAGE_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webp|jpg|png)$/;
/** O endereço, no site, de uma imagem do artigo (capa ou citada no texto). */
export const imageRoute = (slug: string, path: string) => `/blog/${slug}/imagem/${path.slice(path.indexOf("/") + 1)}`;
