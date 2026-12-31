import type { ReactNode } from "react";
import type { Metadata } from "next";
import Image, { getImageProps, type StaticImageData } from "next/image";
import Link from "next/link";
import { canonical } from "@/lib/canonical";
import { LegalLinks } from "@/components/legal/legal-links";
import { BrandLogo } from "@/components/brand-mark";
import { SharePage } from "@/components/estilistas/share-page";
import { formatMoney } from "@/lib/money";
import { planById, planMonthlyCents, TRIAL_DAYS } from "@/lib/plans";
import custo from "../../../public/landing/dono/custo.jpg";
import custoCelular from "../../../public/landing/dono/custo-celular.jpg";
import enfesto from "../../../public/landing/dono/enfesto.jpg";
import enfestoCelular from "../../../public/landing/dono/enfesto-celular.jpg";
import faccoes from "../../../public/landing/dono/faccoes.jpg";
import faccoesCelular from "../../../public/landing/dono/faccoes-celular.jpg";
import link from "../../../public/landing/dono/link.jpg";
import producao from "../../../public/landing/dono/producao.jpg";
import producaoCelular from "../../../public/landing/dono/producao-celular.jpg";
import resultados from "../../../public/landing/dono/resultados.jpg";
import resultadosCelular from "../../../public/landing/dono/resultados-celular.jpg";
import risco from "../../../public/landing/dono/risco.jpg";

/*
 * Página pública para donos de confecção. Fio condutor: a OP nº 27, uma calça de sarja, do custo ao resultado do mês.
 * As telas são capturas do app com dados de exemplo (marca/landing/dono); os números do texto são os que
 * aparecem nelas. Refez as fotos? Confira EXEMPLO e os textos alternativos.
 */

const titulo = "Sistema para confecção: custo, corte e facção | Sartelia";
const descricao = `Veja o custo da peça, o tecido de cada corte, as OPs atrasadas e o saldo de cada facção. Tudo ligado ao molde. Teste ${TRIAL_DAYS} dias, sem cartão.`;

export const metadata: Metadata = {
  title: { absolute: titulo },
  description: descricao,
  ...canonical("/confeccoes"),
  openGraph: { title: "Veja por onde o lucro escapa", description: descricao, siteName: "Sartelia", locale: "pt_BR", type: "website" },
};

const reais = (cents: number | null | undefined) => (cents == null ? "em breve" : formatMoney(cents).replace(/,00$/, ""));
const confeccao = planById("confeccao");
const completo = reais(confeccao.precoPorUsuarioCents);
const estilista = reais(confeccao.precoEstilistaCents);
const equipe = reais(planMonthlyCents(confeccao, { full: 2, stylists: 1 }));

const CRIAR = "/entrar?modo=criar";
const h2 = "font-display text-4xl leading-[1.04] font-semibold tracking-[-0.025em] text-balance sm:text-5xl";
const botao = "inline-flex min-h-12 items-center justify-center rounded-[10px] px-6 py-3 text-center font-medium";

/** As perguntas do dia e a resposta que está na tela, com a seção que mostra cada uma. */
const EXEMPLO = [
  ["Quanto custa fazer essa calça?", "R$ 51,73", "#custo"],
  ["Quanto tecido vai nesse corte?", "240,14 m", "#corte"],
  ["Cadê a OP 27?", "Na facção, 3 dias atrasada", "#producao"],
  ["Quanto eu devo para as facções?", "R$ 840,00", "#faccoes"],
  ["E no fim do mês, valeu a pena?", "R$ 697 de economia estimada", "#resultado"],
] as const;

const PAPEIS = [
  {
    quem: "Você, dono da confecção",
    faz: "Abre o custo, o quadro de produção e o saldo das facções. Registra os pagamentos e acompanha a economia do mês.",
    nota: "Você decide quem mais pode registrar pagamento.",
  },
  {
    quem: "Modelista e corte",
    faz: "Desenham o molde, provam no 3D e fazem o encaixe. A ordem de corte sai em PDF, com as folhas do enfesto.",
    nota: "O consumo que eles medem já entra no seu custo.",
  },
  {
    quem: "Facção",
    faz: "Recebe um link. Confirma o que chegou e informa o que voltou, por tamanho, pelo celular.",
    nota: "Não cria conta e não ocupa assento.",
  },
] as const;

const PERGUNTAS = [
  {
    p: "Preciso cadastrar tudo antes de começar?",
    r: "Não. Comece por uma peça. Com o molde, o tecido e o preço do metro você já vê o custo do tecido. O que faltar aparece como pendente, e o custo fica marcado como incompleto até você preencher.",
  },
  {
    p: "Não sei o meu custo-minuto. E agora?",
    r: "A calculadora está dentro do app. Você informa quatro números da sua confecção, e ela dá o valor do minuto. Depois, basta o tempo de cada operação da peça.",
  },
  {
    p: "Minha modelista usa outro programa. Ela precisa trocar?",
    r: "Não precisa começar do zero. O molde entra em DXF-AAMA, o formato de troca entre programas de modelagem, e sai no mesmo formato. O encaixe sai em DXF e PLT para o plotter.",
  },
  {
    p: "A facção vai conseguir usar?",
    r: "Ela abre um link no celular, sem baixar nada e sem senha. Vê as remessas dela, confirma o recebimento e informa o retorno. O que ela informa só entra no saldo depois que você confere.",
  },
  {
    p: "A Sartelia paga as facções por mim?",
    r: "Não. Ela calcula o que você deve pelas peças conferidas e guarda os pagamentos que você registra. O dinheiro continua saindo do seu banco.",
  },
  {
    p: "A economia que aparece é garantida?",
    r: "Não, é uma estimativa. Você informa como era antes: aproveitamento do risco, pilotos por mês e preço do tecido. O app compara com o que foi cortado nas suas OPs e com os pilotos que você informar no mês, e desconta a mensalidade do seu plano.",
  },
  {
    p: "Tem fidelidade?",
    r: `Não. Você cancela quando quiser, direto na plataforma. E o teste de ${TRIAL_DAYS} dias não pede cartão.`,
  },
] as const;

/** Captura do app: a de tela larga ou, no celular, a da mesma tela no celular (o navegador baixa uma só). */
function Tela({ larga, celular, alt, sizes, primeira = false }: { larga: StaticImageData; celular?: StaticImageData; alt: string; sizes: string; primeira?: boolean }) {
  const { props } = getImageProps({ src: larga, alt, sizes, ...(primeira ? { loading: "eager", fetchPriority: "high" } : {}) });
  const estreita = celular && getImageProps({ src: celular, alt, sizes: "92vw" }).props;
  return (
    <picture>
      {estreita && <source media="(max-width: 639px)" srcSet={estreita.srcSet} sizes={estreita.sizes} width={estreita.width} height={estreita.height} />}
      <img {...props} alt={alt} className="h-auto w-full rounded-xl border border-tinta/15 shadow-[0_34px_60px_-38px_rgb(29_27_24/0.55)]" />
    </picture>
  );
}

const Legenda = ({ children, className = "text-tinta-suave" }: { children: ReactNode; className?: string }) => <figcaption className={`mt-4 text-sm ${className}`}>{children}</figcaption>;

export default function Confeccoes() {
  return (
    <main className="flex flex-1 flex-col overflow-x-clip">
      <section className="papel-milimetrado">
        <div className="mx-auto max-w-7xl px-5 sm:px-10">
          <header className="flex h-20 items-center gap-8">
            <Link href="/confeccoes" aria-label="Sartelia para donos de confecção" className="rounded-md">
              <BrandLogo />
            </Link>
            <nav className="ml-auto hidden items-center gap-7 text-[15px] text-tinta-suave md:flex" aria-label="Seções">
              <a href="#custo" className="hover:text-tinta">Custo e corte</a>
              <a href="#faccoes" className="hover:text-tinta">Facções</a>
              <a href="#preco" className="hover:text-tinta">Preço</a>
              <a href="#perguntas" className="hover:text-tinta">Perguntas</a>
            </nav>
            <Link href="/entrar" className="ml-auto inline-flex min-h-11 items-center rounded-lg border border-tinta/25 bg-papel px-4 text-[15px] hover:border-tinta md:ml-0">
              Entrar
            </Link>
          </header>

          <div className="grid gap-x-14 gap-y-8 pt-8 lg:grid-cols-[1.15fr_0.85fr] lg:items-end lg:pt-12">
            <div>
              <h1>
                <span className="block text-lg font-medium text-linha">Sistema para donos de confecção</span>
                <span className="mt-4 block font-display text-[3.1rem] leading-[0.97] font-semibold tracking-[-0.03em] text-balance sm:text-7xl">
                  Veja por onde o lucro escapa.
                </span>
              </h1>
              <span className="alinhavo mt-7 w-44" aria-hidden="true" />
            </div>
            <div>
              <p className="text-lg leading-relaxed text-tinta-suave sm:text-xl">
                No retalho que sobra do corte, no lote que atrasou na facção, na peça vendida sem saber o custo. A Sartelia mostra os três, com o número na
                frente.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href={CRIAR} className={`${botao} bg-linha text-white hover:bg-linha-escura`}>
                  Testar grátis por {TRIAL_DAYS} dias
                </Link>
                <a href="#custo" className={`${botao} border-[1.5px] border-tinta bg-papel hover:bg-papel-escuro`}>
                  Ver as telas
                </a>
              </div>
              <p className="mt-4 text-[15px] text-tinta-suave">Sem cartão, sem instalar e sem fidelidade.</p>
            </div>
          </div>

          <figure id="producao" className="mt-12 scroll-mt-6 pb-20 lg:mt-16 lg:pb-24">
            <Tela
              primeira
              larga={producao}
              celular={producaoCelular}
              sizes="(min-width: 1280px) 1200px, 94vw"
              alt="Quadro de produção da Sartelia. A OP 27, de 240 calças, está na facção com 3 dias de atraso e 40 peças por voltar."
            />
            <Legenda>
              O quadro de produção: cada OP na sua etapa, do corte ao pronto, e o atraso em vermelho. As telas desta página são do app, com uma confecção de
              exemplo.
            </Legenda>
          </figure>
        </div>
      </section>

      <section className="bg-tinta text-papel">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-10 lg:py-28">
          <h2 className={`${h2} max-w-3xl`}>Hoje, para responder isso, você liga para três pessoas.</h2>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-papel/80">Na Sartelia, a resposta já está na tela. Veja com uma calça de exemplo.</p>
          <ul className="mt-12 border-t border-papel/20">
            {EXEMPLO.map(([pergunta, resposta, href]) => (
              <li key={href} className="border-b border-papel/20">
                <a href={href} className="group grid gap-x-12 gap-y-1 py-6 lg:grid-cols-[1.1fr_1fr] lg:items-baseline">
                  <span className="text-lg leading-snug text-papel/80 group-hover:text-papel">{pergunta}</span>
                  <span className="font-display text-3xl leading-tight font-semibold text-fita tabular-nums underline-offset-8 group-hover:underline">{resposta}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="custo" className="scroll-mt-4">
        <div className="mx-auto grid max-w-7xl gap-x-16 gap-y-10 px-5 py-20 sm:px-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-center lg:py-28">
          <div>
            <h2 className={h2}>Saiba o custo antes de dar o preço.</h2>
            <div className="mt-6 grid max-w-prose gap-4 text-lg leading-relaxed text-tinta-suave">
              <p>O tecido vem do encaixe daquele molde. A costura vem do tempo de cada operação e do seu custo-minuto. Os aviamentos, da lista da peça.</p>
              <p>Coloque o preço que você quer cobrar e veja quanto sobra. Mudou o preço do metro? O custo muda junto.</p>
            </div>
          </div>
          <figure>
            <Tela larga={custo} celular={custoCelular} sizes="(min-width: 1024px) 700px, 92vw" alt="Custo da peça: R$ 51,73, sendo R$ 32,67 de tecido, R$ 4,08 de aviamentos e R$ 14,98 de costura. Com preço de R$ 119,90, sobram 56,9%." />
            <Legenda>Custo de uma calça no tamanho M. Impostos, frete e despesas de venda não entram nessa conta.</Legenda>
          </figure>
        </div>
      </section>

      <section id="corte" className="scroll-mt-4 bg-papel-escuro">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-10 lg:py-28">
          <div className="grid gap-x-16 gap-y-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-end">
            <h2 className={h2}>O retalho, em metros e em reais. Antes de enfestar.</h2>
            <p className="max-w-xl text-lg leading-relaxed text-tinta-suave">
              A Sartelia encaixa a grade na largura do tecido e compara com o aproveitamento que você tinha antes. Neste corte de 240 calças, a diferença dá
              16,54 metros de sarja.
            </p>
          </div>
          <figure className="mt-12">
            <Tela larga={risco} sizes="(min-width: 1280px) 1200px, 94vw" alt="Encaixe de quatro calças nos tamanhos P, M e G, com todas as partes posicionadas na largura do tecido." />
            <div className="mt-6 grid gap-x-16 gap-y-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
              <Tela
                larga={enfesto}
                celular={enfestoCelular}
                sizes="(min-width: 1024px) 690px, 92vw"
                alt="Enfesto em metros e reais: 60 folhas, 240,14 metros, 240 peças. Economia de 16,54 metros, ou R$ 544,03, contra o aproveitamento anterior de 78%."
              />
              <ul className="grid gap-5 text-[17px] leading-relaxed">
                <li className="border-l-2 border-linha pl-5">Você diz quantas peças precisa, e sai o número de folhas, os metros e o peso.</li>
                <li className="border-l-2 border-linha pl-5">Cadastrou um rolo mais estreito que o risco? O aviso aparece antes do corte.</li>
                <li className="border-l-2 border-linha pl-5">A ordem de corte sai em PDF, com a mesma conta, para a mesa.</li>
              </ul>
            </div>
            <Legenda>Encaixe calculado pelo app. A economia depende do aproveitamento que a sua confecção tinha antes: aqui, 78%.</Legenda>
          </figure>
        </div>
      </section>

      <section id="faccoes" className="scroll-mt-4 bg-costura text-papel">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-10 lg:py-28">
          <div className="grid gap-x-16 gap-y-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-end">
            <h2 className={h2}>Quantas peças estão fora, com quem, e quanto você deve.</h2>
            <p className="max-w-xl text-lg leading-relaxed text-papel/90">
              Cada remessa sai com romaneio, prazo e valor por peça. Quando volta, você confere primeira, segunda e extravio, e o saldo se acerta sozinho.
            </p>
          </div>
          <div className="mt-12 grid gap-x-12 gap-y-14 lg:grid-cols-[1.55fr_0.65fr]">
            <figure>
              <Tela
                larga={faccoes}
                celular={faccoesCelular}
                sizes="(min-width: 1024px) 800px, 92vw"
                alt="Painel de facções: 360 peças fora, 1 remessa atrasada e R$ 840,00 de saldo a pagar. A Facção da Lourdes tem 40 peças, com 3 dias de atraso."
              />
              <Legenda className="text-papel/85">O que você vê: peças, atraso e saldo de cada facção.</Legenda>
              <ul className="mt-10 grid gap-x-8 gap-y-5 text-[17px] leading-relaxed sm:grid-cols-3">
                <li className="border-t border-papel/40 pt-4">Ofereceu menos que o seu custo-minuto? O app avisa quando você digita o valor.</li>
                <li className="border-t border-papel/40 pt-4">Segunda escolha é paga pela porcentagem que vocês combinaram.</li>
                <li className="border-t border-papel/40 pt-4">Quando a facção informa um retorno, você recebe o aviso no app.</li>
              </ul>
            </figure>
            <figure className="mx-auto w-full max-w-[19rem] lg:max-w-none">
              <Image
                src={link}
                sizes="320px"
                alt="Link da facção no celular: a remessa de calças, o valor por peça, o que já foi conferido e os botões para corrigir o recebimento e informar o retorno."
                className="h-auto w-full rounded-[1.75rem] border-[6px] border-tinta shadow-[0_34px_60px_-30px_rgb(29_27_24/0.8)]"
              />
              <Legenda className="text-papel/85">O que ela vê: um link no celular, sem criar conta. Dá para mandar pelo WhatsApp.</Legenda>
            </figure>
          </div>
        </div>
      </section>

      <section id="resultado" className="scroll-mt-4">
        <div className="mx-auto grid max-w-7xl gap-x-16 gap-y-10 px-5 py-20 sm:px-10 lg:grid-cols-[0.75fr_1.25fr] lg:items-center lg:py-28">
          <div>
            <h2 className={h2}>No fim do mês, veja se a Sartelia se pagou.</h2>
            <div className="mt-6 grid max-w-prose gap-4 text-lg leading-relaxed text-tinta-suave">
              <p>O app soma o tecido poupado nos cortes e os pilotos a menos, pelo número que você informa no mês. Depois tira a mensalidade.</p>
              <p>Só entra o que foi cortado. O que ainda está na mesa aparece separado, como previsão.</p>
            </div>
          </div>
          <figure>
            <Tela
              larga={resultados}
              celular={resultadosCelular}
              sizes="(min-width: 1024px) 740px, 92vw"
              alt="Resultados de dezembro: economia bruta de R$ 994, menos R$ 297 de mensalidade, igual a R$ 697 de economia líquida estimada."
            />
            <Legenda>Estimativa de um mês de exemplo, com três pessoas na equipe. A sua depende do que você corta e de como era antes.</Legenda>
          </figure>
        </div>
      </section>

      <section id="equipe" className="scroll-mt-4 border-t border-tinta/15">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-10 lg:py-28">
          <h2 className={`${h2} max-w-3xl`}>Você acompanha. A equipe alimenta enquanto trabalha.</h2>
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
            <h2 className={h2}>Você paga por quem trabalha no app. A facção não conta.</h2>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-tinta-suave">
              No plano Confecção, o assento completo custa {completo} por mês e o de estilista, {estilista}. Quem só acompanha e comenta não paga. Não há limite
              de facções.
            </p>
            <p className="mt-4 max-w-xl text-lg leading-relaxed text-tinta-suave">
              Nos {TRIAL_DAYS} dias de teste, tudo fica liberado. Depois você assina ou fica no Grátis, que guarda um molde com a prova 3D, sem a produção.
            </p>
          </div>
          <div className="self-start bg-white p-6 sm:p-8">
            <p className="font-display text-2xl font-semibold">Exemplo: você, a modelista e a estilista</p>
            <dl className="mt-5 text-[17px]">
              <div className="flex justify-between gap-4 border-b border-tinta/15 py-3">
                <dt>2 assentos completos</dt>
                <dd className="tabular-nums">{reais(planMonthlyCents(confeccao, { full: 2, stylists: 0 }))}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-tinta/15 py-3">
                <dt>1 assento de estilista</dt>
                <dd className="tabular-nums">{estilista}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 pt-4">
                <dt className="font-medium">Total por mês</dt>
                <dd className="font-display text-4xl font-semibold tabular-nums">{equipe}</dd>
              </div>
            </dl>
            <Link href={CRIAR} className={`${botao} mt-7 w-full bg-tinta text-papel hover:bg-black`}>
              Testar grátis por {TRIAL_DAYS} dias
            </Link>
          </div>
        </div>
      </section>

      <section id="perguntas" className="scroll-mt-4">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-20 sm:px-10 lg:grid-cols-[0.7fr_1.3fr] lg:py-28">
          <h2 className={h2}>O que você perguntaria ao vendedor</h2>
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
              Comece pela peça que você mais corta.
            </h2>
            <p className="mt-6 max-w-xl text-lg leading-relaxed">
              Coloque o molde e o tecido dela e compare o encaixe com o seu risco de hoje. Em {TRIAL_DAYS} dias você sabe se a conta fecha.
            </p>
          </div>
          <div className="grid gap-3">
            <Link href={CRIAR} className={`${botao} bg-tinta text-papel hover:bg-black`}>
              Testar grátis por {TRIAL_DAYS} dias
            </Link>
            <SharePage
              path="/confeccoes"
              title="Sartelia para donos de confecção"
              text="Olha este sistema para a nossa confecção: custo da peça, encaixe, OPs e saldo das facções."
              className={`${botao} w-full border-[1.5px] border-papel/80 hover:border-papel hover:bg-linha-escura`}
            />
          </div>
        </div>
      </section>

      <footer className="bg-tinta text-sm text-papel/75">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-6 px-5 py-8 sm:px-10">
          <BrandLogo light />
          <LegalLinks className="text-papel/80 hover:text-papel" />
          <span className="sm:ml-auto">Paulo Tecnologia em Vendas LTDA, Blumenau/SC</span>
        </div>
      </footer>
    </main>
  );
}
