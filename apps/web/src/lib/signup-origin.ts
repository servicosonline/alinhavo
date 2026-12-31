/**
 * De onde a pessoa veio até "Criar conta" (`?de=`): a tela de criar conta e os primeiros passos continuam a conversa
 * da página de origem. Vai só no endereço, numa lista fechada: valor desconhecido é como não ter vindo de lugar nenhum.
 */
import type { StepsTrack } from "./account";

export const SIGNUP_ORIGINS = ["estilistas"] as const;
export type SignupOrigin = (typeof SIGNUP_ORIGINS)[number];

export function readOrigin(value: unknown): SignupOrigin | null {
  return SIGNUP_ORIGINS.find((o) => o === value) ?? null;
}

/** Endereço de "Testar grátis", com a origem quando há uma. */
export const signupHref = (origin: SignupOrigin | null = null) => `/entrar?modo=criar${origin ? `&de=${origin}` : ""}`;

/** Para onde ir depois de entrar quando ninguém pediu outro lugar: o painel, já com os passos de quem veio da página. */
export function homeFor(origin: SignupOrigin | null): string {
  const track: StepsTrack | null = origin === "estilistas" ? "estilista" : null;
  return track ? `/painel?passos=${track}` : "/painel";
}

export interface SignupPitch {
  eyebrow: string;
  title: [string, string];
  /** Só o texto, ou a área da confecção e o que ela ganha. */
  points: (string | { area: string; text: string })[];
  /** "Quer ver antes?" */
  demo: { href: string; label: string };
}

/**
 * O texto de sempre fala com a confecção inteira, uma linha por área: nunca só com quem modela. A facção e a cliente
 * não criam conta (respondem pelo link), então entram como o que a confecção ganha. As áreas são do teste e dos
 * planos pagos; do Grátis, só se promete o molde e a Prova.
 */
const PITCH: SignupPitch = {
  eyebrow: "Criação · Modelagem · Corte · Facção",
  title: ["Prove antes", "de cortar."],
  points: [
    { area: "Criação", text: "coleção, cores, provas e prazos" },
    { area: "Modelagem", text: "molde, gradação e prova 3D no mesmo arquivo" },
    { area: "Corte", text: "encaixe, consumo de tecido e ordem de corte" },
    { area: "Facção", text: "o que saiu, o que voltou e quanto pagar" },
    "Cliente e facção respondem por link, sem criar conta",
    "1 molde grátis para sempre, sem cartão",
  ],
  demo: { href: "/experimentar", label: "Experimente sem cadastro" },
};

/** O texto ao lado do formulário. Só promete o que o papel Estilista faz (a mesma regra de /estilistas). */
export function signupPitch(origin: SignupOrigin | null, trialDays: number): SignupPitch {
  if (origin !== "estilistas") return PITCH;
  return {
    eyebrow: "Coleção · Provas · Ordem de corte",
    title: ["Tire a coleção", "da cabeça."],
    points: [
      "Coleção com cartela, mix e preço-alvo",
      "Forro, zíper, viés e linha de cada cor",
      "Diário de provas, até o lacre da piloto",
      "Ordem de corte em PDF, com um cartão por cor",
      `${trialDays} dias com tudo liberado, sem cartão`,
    ],
    demo: { href: SHOWCASE_HREF, label: "Veja uma peça no 3D, sem cadastro" },
  };
}

/** A peça que /estilistas abre no 3D (as opções são conferidas em `lib/prova/showcase.ts`). */
export const SHOWCASE_HREF = "/experimentar/prova?peca=vestido&corpo=realista&tecido=viscose&de=estilistas";
