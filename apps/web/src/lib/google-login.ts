/**
 * Entrar com o Google. O botão só aparece com `GOOGLE_LOGIN=1`: com o provedor desligado no Supabase, a pessoa cairia
 * numa página de erro fora do app. Ordem para ligar em docs/07-deploy.md.
 */
export const googleLoginOn = (value: string | undefined = process.env.GOOGLE_LOGIN) => value?.trim() === "1";

/** Para onde o Google devolve a pessoa (passando pelo Supabase). `next` já conferido por `safeNext`. */
export const callbackUrl = (origin: string, next: string) => `${origin}/auth/callback?via=google&next=${encodeURIComponent(next)}`;

/** O aviso em /entrar quando a volta falha: quem cancelou no Google não usou link nenhum. */
export const loginError = (via: string | null) => (via === "google" ? "google" : "link");
