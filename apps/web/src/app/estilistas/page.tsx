import type { CSSProperties, ReactNode } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { BrandLogo } from "@/components/brand-mark";
import { Jaqueta } from "@/components/estilistas/jaqueta";
import { Prancha } from "@/components/estilistas/prancha";
import { SharePage } from "@/components/estilistas/share-page";
import { PARTES, VARIANTES } from "@/components/estilistas/variantes";
import { FITTING_CRITERIA, FITTING_MAX_ROUNDS } from "@/lib/fittings";
import { formatMoney } from "@/lib/money";
import { ANNUAL_MONTHS, FOUNDER, planById, planChargeCents, TRIAL_DAYS } from "@/lib/plans";
import "./estilistas.css";

/*
 * Página pública para estilistas, a primeira com a marca nova (docs/23-plano-troca-de-nome.md).
 * Fio condutor: uma jaqueta de exemplo, da cartela à facção. Só promete o que o papel Estilista faz no app:
 * molde é de quem tem o assento completo; encaixe e aprovação da cliente por link vêm desligados para a
 * estilista e o dono pode ligar, sem mudar o preço (docs/21, lib/member-access.ts).
 */

const titulo = "Software para estilistas de moda e confecção | Sartelia";
const descricao = `Coleção, cartela, prova 3D, diário de provas e variantes de cor num lugar só. A facção recebe tudo por escrito. Teste ${TRIAL_DAYS} dias, sem cartão.`;

export const metadata: Metadata = {
  title: { absolute: titulo },
  description: descricao,
  // Sem o endereço do site definido, um canônico relativo apontaria para o lugar errado.
  ...(process.env.NEXT_PUBLIC_SITE_URL ? { alternates: { canonical: "/estilistas" } } : {}),
  openGraph: { title: "Tire a coleção da cabeça", description: descricao, siteName: "Sartelia", locale: "pt_BR", type: "website" },
};

const reais = (cents: number | null | undefined) => (cents == null ? "em breve" : formatMoney(cents).replace(/,00$/, ""));
const confeccao = planById("confeccao");
const completo = reais(confeccao.precoPorUsuarioCents);
const assento = reais(confeccao.precoEstilistaCents);
/** Os dois jeitos mais comuns de contratar. Preço só de `lib/plans.ts`. */
const CASOS = [
  { quem: "Só você", como: "Você faz o molde ou recebe o DXF da modelista de fora.", conta: "1 assento completo", seats: { full: 1, stylists: 0 } },
  { quem: "Você e a modelista na equipe", como: "Cada uma com o seu acesso, na mesma peça.", conta: "1 completo + 1 de estilista", seats: { full: 1, stylists: 1 } },
].map((c) => ({ ...c, mes: reais(planChargeCents(confeccao, c.seats, "mensal")), ano: reais(planChargeCents(confeccao, c.seats, "anual")) }));

const CRIAR = "/entrar?modo=criar";
const h2 = "font-display text-4xl leading-[1.04] font-semibold tracking-[-0.025em] text-balance sm:text-5xl";
const botao = "inline-flex min-h-12 items-center justify-center rounded-[10px] px-6 py-3 text-center font-medium";

const FRASES = [
  ["“Sobe a barra dois dedos.”", "No diário de provas, com a data, a foto e o nome de quem decidiu."],
  ["“O forro da verde é o mostarda.”", "Na variante de cor, com zíper, viés e linha, e daí para a ordem de corte."],
  ["“O comercial quer essa peça mais barata.”", "No preço-alvo do produto, ao lado do custo que a ficha calcula."],
  ["“Essa já pode cortar?”", "No lacre da piloto. Sem ele, só vai para a produção com o motivo escrito."],
] as const;

const PAPEIS = [
  {
    quem: "Você, estilista",
    faz: "Monta a coleção, a cartela e o mix. Vê a peça no 3D, registra as provas, lacra a piloto e fecha as cores.",
    nota: "Não precisa mexer no molde. Se o dono liberar, também manda o link de aprovação para a cliente.",
  },
  {
    quem: "Modelista",
    faz: "Desenha, gradua e ajusta o molde. A mudança feita na prova 3D vira versão nova, e a anterior fica guardada.",
    nota: "Também faz o encaixe e pede a aprovação da cliente por link.",
  },
  {
    quem: "Corte e facção",
    faz: "Recebem a ordem de corte em PDF, com um cartão para cada cor, a grade e os avisos.",
    nota: "A facção confirma o recebimento pelo celular, sem criar conta.",
  },
] as const;

const PERGUNTAS = [
  {
    p: "Preciso saber modelar?",
    r: "Não. O molde é da modelista, e você trabalha na mesma peça: vê no 3D, comenta e registra a prova. Quando ela salva uma versão, você já abre a peça nova.",
  },
  {
    p: "Posso mandar a peça para a cliente aprovar?",
    r: "Pode, se o dono ou um admin ligar esse acesso para você na aba Equipe. O preço do assento não muda. A cliente abre o link no celular, sem criar conta, e aprova ou pede ajuste.",
  },
  {
    p: "E se eu fizer tudo, inclusive o molde?",
    r: `Aí você usa o assento completo do plano Confecção, de ${completo} por mês, que inclui molde, encaixe e tudo o que está nesta página. Dá para começar por um molde de exemplo ou por uma base sua.`,
  },
  {
    p: "A prova 3D substitui a piloto?",
    r: "Não. Ela mostra onde aperta e onde sobra antes de cortar, para a piloto já sair ajustada. O toque do tecido, o vestir e o lacre continuam na peça física.",
  },
  {
    p: "A Sartelia desenha o croqui para mim?",
    r: "Não. Continue criando onde você cria hoje. O desenho técnico de frente e costas sai do molde, já para a ficha. A IA pode sugerir uma cartela e um texto de conceito para a coleção, e você muda o que quiser.",
  },
  {
    p: "Minha modelista é de fora e usa outro programa. Funciona?",
    r: "Funciona. Ela manda o molde em DXF-AAMA, o formato de troca entre programas de modelagem, e quem tem o assento completo importa e marca as costuras no editor. Se preferir, ela entra na sua equipe por convite, com o assento completo.",
  },
  {
    p: "Tem fidelidade? E se eu não assinar depois do teste?",
    r: "Não tem fidelidade: você cancela quando quiser, direto na plataforma. Se não assinar, a coleção, as provas e as fichas que você montou continuam abertas para consulta. Só não dá para criar nem mudar.",
  },
  {
    p: "Consigo mandar a ficha para quem não usa a Sartelia?",
    r: "Sim. A ficha técnica sai em PDF e em planilha do Excel, e a ordem de corte sai em PDF.",
  },
] as const;

function Etapa({ n, titulo, texto, children }: { n: number; titulo: string; texto: ReactNode; children: ReactNode }) {
  return (
    <li className="grid gap-x-10 gap-y-8 lg:grid-cols-[3rem_minmax(0,0.8fr)_minmax(0,1.2fr)]">
      <span className="est-numero font-display font-semibold" aria-hidden="true">
        {n}
      </span>
      <div>
        <h3 className="font-display text-3xl leading-tight font-semibold tracking-[-0.02em] text-balance">{titulo}</h3>
        <div className="mt-4 grid max-w-prose gap-3 text-[17px] leading-relaxed text-tinta-suave">{texto}</div>
      </div>
      <div>{children}</div>
    </li>
  );
}

/** Mix, cartela e preço-alvo da coleção de exemplo. */
function Colecao() {
  const mix = [
    ["Básico", 50, 45, "var(--costura)"],
    ["Elaborado", 35, 35, "var(--fita)"],
    ["Fashion", 15, 20, "var(--linha)"],
  ] as const;
  return (
    <figure className="bg-white p-6 sm:p-8">
      <div className="grid gap-5">
        {mix.map(([nome, meta, real, cor]) => (
          <div key={nome}>
            <div className="flex justify-between gap-4 text-[15px]">
              <span className="font-medium">{nome}</span>
              <span className="text-tinta-suave tabular-nums">
                {real}%, meta de {meta}%
              </span>
            </div>
            <div className="relative mt-2 h-4 bg-papel-escuro" aria-hidden="true">
              <div className="h-full" style={{ width: `${real}%`, backgroundColor: cor }} />
              <div className="absolute -inset-y-1 w-0.5 bg-tinta" style={{ left: `${meta}%` }} />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-8 grid grid-cols-5" aria-hidden="true">
        {["#5d6442", "#2c3c5c", "#dfd2b6", "#d9a441", "#b83a2c"].map((c) => (
          <span key={c} className="aspect-[4/3]" style={{ backgroundColor: c }} />
        ))}
      </div>
      <figcaption className="mt-3 text-sm text-tinta-suave">Coleção de exemplo: o mix planejado, o realizado e a cartela de cores.</figcaption>
    </figure>
  );
}

function Ficha() {
  const estagios = [
    ["Desenvolvimento", "Tecido, molde e desenho técnico"],
    ["Piloto", "As provas e o consumo medido na peça"],
    ["Definitiva", "Lacre, encaixe e grade de corte"],
  ] as const;
  return (
    <ol className="grid items-end gap-3 sm:grid-cols-3">
      {estagios.map(([nome, conteudo], i) => (
        <li key={nome} className="flex flex-col border border-tinta/20 bg-white p-5" style={{ minHeight: `${11 + i * 2.5}rem` }}>
          <p className="font-display text-xl font-semibold">{nome}</p>
          <p className="mt-1 text-[15px] leading-snug text-tinta-suave">{conteudo}</p>
          <span className="mt-auto grid gap-2 pt-5" aria-hidden="true">
            {Array.from({ length: 2 + i * 2 }, (_, l) => (
              <span key={l} className="h-1.5 bg-papel-escuro" style={{ width: `${[100, 72, 88, 60, 94, 78][l]}%` }} />
            ))}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Prova() {
  const vistas = [
    ["/landing/moletom-frente.jpg", "Frente", "Prova 3D: blusão de moletom vestido, de frente"],
    ["/landing/moletom-lado.jpg", "Lado", "Prova 3D: o mesmo blusão, de lado"],
    ["/landing/moletom-costas.jpg", "Costas", "Prova 3D: o mesmo blusão, de costas"],
  ] as const;
  return (
    <figure>
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {vistas.map(([src, nome, alt]) => (
          <div key={nome}>
            {/* Recorte no blusão: é o que a legenda descreve. */}
            <div className="relative aspect-square overflow-hidden">
              <Image src={src} fill sizes="(min-width: 1024px) 230px, 32vw" alt={alt} className="origin-[50%_36%] scale-[1.75] object-cover object-[50%_30%]" />
            </div>
            <p className="mt-2 text-sm text-tinta-suave">{nome}</p>
          </div>
        ))}
      </div>
      <figcaption className="mt-2 text-sm text-tinta-suave">Capturas reais da Prova 3D, num molde de moletom.</figcaption>
    </figure>
  );
}

function Diario() {
  const notas: Record<(typeof FITTING_CRITERIA)[number]["key"], string> = {
    grain: "No prumo.",
    hang: "Repuxa na cava direita. Abrir 0,5 cm.",
    line: "Ombro no lugar.",
    balance: "Barra das costas 1 cm mais baixa. Corrigir.",
    ease: "Fecha por cima de um tricô. Manter.",
    donning: "Veste bem com o zíper aberto.",
  };
  return (
    <figure>
      <div className="bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-display text-2xl font-semibold">2ª prova</p>
          <p className="font-medium text-linha">Ajustar</p>
        </div>
        <dl className="mt-4 divide-y divide-tinta/12">
          {FITTING_CRITERIA.map((c) => (
            <div key={c.key} className="grid gap-x-4 py-2.5 sm:grid-cols-[8.5rem_1fr]">
              <dt className="font-medium">{c.label}</dt>
              <dd className="text-tinta-suave">{notas[c.key]}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="est-lacre mt-4 ml-auto w-fit max-w-full">
        <p className="font-display text-2xl leading-tight font-semibold">Piloto lacrada</p>
        <p className="mt-1">3ª prova aprovada. Ficha, aviamentos e cores travados.</p>
      </div>
      <figcaption className="mt-3 text-sm text-tinta-suave">Exemplo com os seis pontos que o diário pergunta em cada prova.</figcaption>
    </figure>
  );
}

export default function Estilistas() {
  return (
    <main className="flex flex-1 flex-col overflow-x-clip">
      <section className="papel-milimetrado">
        <div className="mx-auto max-w-7xl px-5 sm:px-10">
          <header className="flex h-20 items-center gap-8">
            <Link href="/estilistas" aria-label="Sartelia para estilistas" className="rounded-md">
              <BrandLogo />
            </Link>
            <nav className="ml-auto hidden items-center gap-7 text-[15px] text-tinta-suave md:flex" aria-label="Seções">
              <a href="#caminho" className="hover:text-tinta">O caminho da peça</a>
              <a href="#equipe" className="hover:text-tinta">Quem faz o quê</a>
              <a href="#preco" className="hover:text-tinta">Preço</a>
              <a href="#perguntas" className="hover:text-tinta">Perguntas</a>
            </nav>
            <Link href="/entrar" className="ml-auto inline-flex min-h-11 items-center rounded-lg border border-tinta/25 bg-papel px-4 text-[15px] hover:border-tinta md:ml-0">
              Entrar
            </Link>
          </header>

          <div className="grid items-center gap-14 pt-8 pb-20 lg:grid-cols-[1fr_1.02fr] lg:pt-10 lg:pb-24">
            <div>
              <h1>
                <span className="block text-lg font-medium text-linha">Software para estilistas de moda</span>
                <span className="mt-4 block font-display text-[3.1rem] leading-[0.97] font-semibold tracking-[-0.03em] text-balance sm:text-7xl">
                  Tire a coleção da cabeça.
                </span>
              </h1>
              <span className="alinhavo mt-7 w-44" aria-hidden="true" />
              <p className="mt-7 max-w-xl text-lg leading-relaxed text-tinta-suave sm:text-xl">
                O forro de cada cor, o ajuste da segunda prova, o preço que o comercial pediu. A Sartelia guarda tudo junto da peça,
                e a modelista, o corte e a facção trabalham com o que você decidiu.
              </p>
              <div className="mt-9 flex flex-wrap gap-3">
                <Link href={CRIAR} className={`${botao} bg-linha text-white hover:bg-linha-escura`}>
                  Testar grátis por {TRIAL_DAYS} dias
                </Link>
                <Link href="/experimentar/prova" className={`${botao} border-[1.5px] border-tinta bg-papel hover:bg-papel-escuro`}>
                  Ver uma peça no 3D
                </Link>
              </div>
              <p className="mt-4 text-[15px] text-tinta-suave">Sem cartão e sem instalar. O 3D abre sem cadastro.</p>
            </div>
            <div>
              <Prancha />
              <p className="mt-3 text-sm text-tinta-suave">Jaqueta de exemplo. No app, você cadastra as cores e os acabamentos da sua peça.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-tinta text-papel">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-10 lg:py-28">
          <h2 className={`${h2} max-w-3xl`}>Você já mandou isso por áudio.</h2>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-papel/80">
            Uma semana depois, ninguém acha a mensagem. Aqui, cada decisão tem lugar certo.
          </p>
          <dl className="mt-12 border-t border-papel/20">
            {FRASES.map(([frase, lugar]) => (
              <div key={frase} className="grid gap-x-12 gap-y-2 border-b border-papel/20 py-6 lg:grid-cols-[1.1fr_1fr] lg:items-baseline">
                <dt className="font-display text-2xl leading-snug font-medium sm:text-[1.75rem]">{frase}</dt>
                <dd className="text-[17px] leading-relaxed text-papel/80">{lugar}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section id="caminho" className="scroll-mt-4">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-10 lg:py-28">
          <h2 className={`${h2} max-w-3xl`}>Da cartela à piloto lacrada, a mesma peça.</h2>
          <ol className="est-caminho mt-16 grid gap-20 lg:gap-28">
            <Etapa
              n={1}
              titulo="Monte a coleção com o preço na mesa"
              texto={
                <>
                  <p>Reúna conceito, cartela de cores e tecidos. Planeje quantos modelos são básicos, elaborados e fashion.</p>
                  <p>Cada produto leva preço-alvo e teto de custo. Se a ficha passar do teto, você vê antes da reunião com o comercial.</p>
                </>
              }
            >
              <Colecao />
            </Etapa>
            <Etapa
              n={2}
              titulo="A ficha cresce junto com a peça"
              texto={
                <>
                  <p>Ninguém preenche tudo no croqui. A ficha técnica passa por três estágios e mostra o que falta para ser definitiva.</p>
                  <p>Medidas, desenho técnico e consumo de tecido vêm do molde ligado ao produto. Você completa aviamentos e acabamentos.</p>
                </>
              }
            >
              <Ficha />
            </Etapa>
            <Etapa
              n={3}
              titulo="Veja no corpo antes da piloto"
              texto={
                <>
                  <p>O molde da modelista veste um corpo com a sua tabela de medidas, em qualquer tamanho da grade. Gire a peça, troque o tecido e veja onde aperta.</p>
                  <p>Registre o que viu como prova virtual, com as fotos. Ela entra no mesmo diário das provas físicas.</p>
                </>
              }
            >
              <Prova />
            </Etapa>
            <Etapa
              n={4}
              titulo="Prove, anote e lacre"
              texto={
                <>
                  <p>São até {FITTING_MAX_ROUNDS} provas físicas por peça, com foto e um campo para cada ponto do caimento.</p>
                  <p>Com a prova aprovada, você lacra a piloto. Se alguém precisar mudar depois, destrava com o motivo, e tudo fica no histórico.</p>
                  <p>Vai reeditar um modelo com outro tecido? O lacre pede uma prova nova.</p>
                </>
              }
            >
              <Diario />
            </Etapa>
          </ol>
        </div>
      </section>

      <section className="bg-costura text-papel">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-10 lg:py-28">
          <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-end">
            <h2 className={h2}>A facção recebe uma piloto. E três cores para costurar.</h2>
            <p className="max-w-xl text-lg leading-relaxed text-papel/90">
              A ordem de corte sai em PDF com um cartão para cada cor. Tecido, forro, zíper, viés, linha e avisos ficam lado a lado,
              sem depender de alguém lembrar da combinação.
            </p>
          </div>
          <ul className="mt-12 grid gap-5 md:grid-cols-3">
            {VARIANTES.map((v) => (
              <li key={v.id} className="est-ordem flex flex-col p-6 text-tinta" style={{ "--pano": v.tecido.cor } as CSSProperties}>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="font-display text-2xl font-semibold">{v.nome}</h3>
                    <p className="text-tinta-suave">{v.grade.reduce((s, [, q]) => s + q, 0)} peças</p>
                  </div>
                  <Jaqueta v={v} className="w-28 shrink-0" />
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
                  {PARTES.map(([chave, rotulo]) => (
                    <div key={chave}>
                      <dt>{rotulo}</dt>
                      <dd>
                        <span className="est-amostra" style={{ backgroundColor: v[chave].cor }} aria-hidden="true" />
                        {v[chave].nome}
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-5 text-[15px] tabular-nums">{v.grade.map(([t, q]) => `${t} ${q}`).join(", ")}</p>
                <p className="mt-auto pt-4 font-medium">
                  <span className="bg-fita box-decoration-clone px-1.5 py-0.5">{v.aviso}</span>
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-papel/85">Exemplo ilustrativo, com os mesmos campos da ordem de corte do app.</p>
        </div>
      </section>

      <section id="equipe" className="scroll-mt-4">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-10 lg:py-28">
          <h2 className={`${h2} max-w-3xl`}>Cada pessoa mexe no que é dela.</h2>
          <div className="mt-12 grid border-t-2 border-tinta md:grid-cols-3 md:divide-x md:divide-tinta/15">
            {PAPEIS.map((p) => (
              <div key={p.quem} className="border-b border-tinta/15 py-7 md:border-b-0 md:px-8 md:first:pl-0 md:last:pr-0">
                <h3 className="font-display text-2xl font-semibold">{p.quem}</h3>
                <p className="mt-3 text-[17px] leading-relaxed text-tinta-suave">{p.faz}</p>
                <p className="mt-3 text-[17px] leading-relaxed">{p.nota}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="preco" className="scroll-mt-4 bg-papel-escuro">
        <div className="mx-auto grid max-w-7xl gap-12 px-5 py-20 sm:px-10 lg:grid-cols-[1fr_1fr] lg:py-28">
          <div>
            <h2 className={h2}>{assento} por estilista, junto de quem modela.</h2>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-tinta-suave">
              É o preço mensal do assento de estilista no plano Confecção. Ele precisa de pelo menos um assento completo na equipe, de {completo}, para quem
              faz o molde. Quem só acompanha e comenta não paga.
            </p>
            <p className="mt-4 max-w-xl text-lg leading-relaxed text-tinta-suave">
              Nos {TRIAL_DAYS} dias de teste, tudo fica liberado. Depois você assina ou fica no Grátis, com um molde e a prova 3D. A coleção que você montou continua aberta para consulta.
            </p>
            <ul className="mt-8 grid max-w-xl gap-3 border-t border-tinta/15 pt-6 text-[17px] leading-relaxed">
              <li>
                <strong className="font-medium">Anual com {12 - ANNUAL_MONTHS} meses grátis:</strong> você paga {ANNUAL_MONTHS} e usa 12.
              </li>
              <li>
                <strong className="font-medium">Preço de lançamento:</strong> os {FOUNDER.clientes} primeiros clientes mantêm o valor por {FOUNDER.meses} meses.
              </li>
              <li>
                <strong className="font-medium">Sem fidelidade</strong> e sem taxa de entrada.
              </li>
            </ul>
          </div>
          <div className="self-start bg-white p-6 sm:p-8">
            <p className="font-display text-2xl font-semibold">Quanto fica para você</p>
            <dl className="mt-5 text-[17px]">
              {CASOS.map((c) => (
                <div key={c.quem} className="flex items-start justify-between gap-5 border-t border-tinta/15 py-5">
                  <dt>
                    <span className="font-medium">{c.quem}</span>
                    <span className="mt-1 block text-[15px] leading-relaxed text-tinta-suave">{c.como}</span>
                    <span className="mt-1 block text-[15px] text-tinta-suave">{c.conta}</span>
                  </dt>
                  <dd className="shrink-0 text-right tabular-nums">
                    <span className="font-display text-3xl font-semibold">{c.mes}</span>
                    <span className="block text-[15px] text-tinta-suave">por mês</span>
                    <span className="mt-1 block text-[15px] text-tinta-suave">ou {c.ano} no ano</span>
                  </dd>
                </div>
              ))}
            </dl>
            <Link href={CRIAR} className={`${botao} mt-7 w-full bg-tinta text-papel hover:bg-black`}>
              Testar grátis por {TRIAL_DAYS} dias
            </Link>
          </div>
        </div>
      </section>

      <section id="perguntas" className="scroll-mt-4">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-20 sm:px-10 lg:grid-cols-[0.7fr_1.3fr] lg:py-28">
          <h2 className={h2}>Antes de você testar</h2>
          <div className="divide-y divide-tinta/15 border-y border-tinta/15">
            {PERGUNTAS.map((q) => (
              <details key={q.p} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-lg font-medium">
                  {q.p}
                  <span className="text-2xl leading-none text-linha transition-transform group-open:rotate-45 motion-reduce:transition-none" aria-hidden="true">
                    +
                  </span>
                </summary>
                <p className="mt-3 max-w-2xl text-[17px] leading-relaxed text-tinta-suave">{q.r}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-linha text-papel">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-20 sm:px-10 lg:grid-cols-[1.3fr_0.7fr] lg:items-center lg:py-28">
          <div>
            <h2 className="font-display text-5xl leading-none font-semibold tracking-[-0.03em] text-balance sm:text-6xl">
              Comece pela peça que mais deu trabalho na última coleção.
            </h2>
            <p className="mt-6 max-w-xl text-lg leading-relaxed">
              Cadastre as cores, anote a última prova e gere a ordem de corte. Se a sua equipe se entender melhor com ela, você já sabe a resposta.
            </p>
          </div>
          <div className="grid gap-3">
            <Link href={CRIAR} className={`${botao} bg-tinta text-papel hover:bg-black`}>
              Testar grátis por {TRIAL_DAYS} dias
            </Link>
            <SharePage className={`${botao} w-full border-[1.5px] border-papel/80 hover:border-papel hover:bg-linha-escura`} />
          </div>
        </div>
      </section>

      <footer className="bg-tinta text-sm text-papel/75">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-6 px-5 py-8 sm:px-10">
          <BrandLogo light />
          <span className="sm:ml-auto">Paulo Tecnologia em Vendas LTDA, Blumenau/SC</span>
        </div>
      </footer>
    </main>
  );
}
