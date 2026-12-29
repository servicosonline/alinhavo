# 22 · Auditoria de SEO do site público (22/12/2026)

Site: https://alinhavo-chi.vercel.app/ · 7 endereços rastreados (todos os que se alcançam por links a partir da inicial).

## Resumo

**Nota: 55 de 100** (julgamento meu, com os pesos da ferramenta; a conta está no fim). O Google consegue ler o site: o texto vem pronto no HTML e nada bloqueia a leitura. O que falta é o resto:

1. **O site mora num endereço provisório** (`alinhavo-chi.vercel.app`). O que ele ganhar de reputação fica preso a esse endereço, então o domínio próprio vem antes de divulgar.
2. **O título e o título principal são um slogan.** "Prove antes de cortar" não diz a quem busca que isto é um software de modelagem de roupas.
3. **Só existe uma página de conteúdo.** Cada assunto (encaixe, prova 3D, ficha técnica, preço) é um trecho da mesma página, sem endereço próprio para aparecer na busca.
4. **Duas respostas das Perguntas estão erradas:** uma diz que o Alinhavo não importa de outros CADs (importa DXF-AAMA) e a outra promete exportar "quando quiser" (o plano Grátis não exporta).
5. **No celular a página é lenta** no teste de laboratório.

## O que não foi medido

| Item | Motivo |
|---|---|
| Se o Google já indexou o site | Precisa do Search Console. A busca que usei não achou o site, mas ela não é o Google do Brasil: é um indício, não prova. |
| Volume e posição das buscas | Sem fonte de dados. Nenhum número de volume aparece aqui. |
| Velocidade para usuários reais | Só laboratório (Lighthouse 12, neste computador). |
| Links de outros sites | Não consultei. |
| Telas depois do login | Fora do escopo: o Google não entra. |

## Achados

### Alta

**A1. Endereço provisório.** Não há domínio próprio registrado em `dados.js` (pendência `ti-dominio-email`). Trocar depois de divulgar custa redirecionamentos e parte do ganho.

**A2. Resposta errada sobre importar moldes.** Em `apps/web/src/app/page.tsx:116`: "ainda não importa arquivos de outros programas". Já `/experimentar/importar` diz: "Escolha um molde em DXF-AAMA exportado do Audaces, do Lectra ou de outro CAD". Quem já usa outro CAD lê a resposta e vai embora, e o Google e as IAs podem repetir o erro. O código da `main` ainda tem o texto.

**A2b. Promessa de exportar que o plano Grátis não cumpre.** A resposta "Meus moldes ficam seguros? E se eu sair?" diz: "baixe em DXF-AAMA ou em PDF 1:1 quando quiser". No app, exportar é só do Modelista e do Confecção (`lib/plans.ts:175`), e quem deixa de pagar volta ao Grátis. A promessa falha justamente para quem sai. Ou o texto muda, ou o app passa a deixar sempre baixar os próprios moldes: é uma decisão de produto.

**A3. Título sem o que a pessoa busca.** Título: "Alinhavo · prove antes de cortar". H1: "Prove antes de cortar." Dos títulos de seção, nenhum fala em "software" ou "modelagem de roupas". "Alinhavo" também é palavra comum de costura: buscando o nome com "software", só vieram trabalhos acadêmicos e outros programas.

**A4. Uma página para todos os assuntos.** São cerca de 2.000 palavras boas em `/`. As outras seis são o login (em dois endereços) e as ferramentas de demonstração, com pouco texto explicativo. A inicial também não tem link para Prova, Scan e Importar DXF: só se chega a eles pelo `/experimentar`.

**A5. Lentidão no celular.** Quatro medições da página inicial como ela é e quatro com "reduzir movimento" ligado, que desliga as animações:

| Medida | Celular, normal | Celular, sem animações | Computador (1 vez) | Bom |
|---|---|---|---|---|
| Nota de desempenho | 47 a 64 | 60 a 80 | 77 | 90 ou mais |
| Maior elemento na tela (LCP) | 3,9 a 4,9 s | 3,9 a 4,0 s | 1,0 s | até 2,5 s |
| Tempo travado (TBT) | 0,8 a 4,3 s | 0,3 a 2,1 s | 0,43 s | até 0,2 s |
| Velocidade visual (Speed Index) | 4,1 a 5,6 s | 2,1 a 2,5 s | 1,6 s | até 3,4 s |
| Salto de layout (CLS) | 0 | 0 | 0 | até 0,1 |

- **As animações pesam:** sem elas, a tela se completa em cerca de metade do tempo e o travamento tende a cair. O tempo travado varia muito entre medições, então vale como direção, não como número exato. Descartei uma quinta medição normal (11 s travados), porque o computador estava abrindo outra janela.
- **O LCP não melhora sem as animações.** Ali o problema é outro, e a imagem da abertura é a primeira suspeita. As três fontes, com 174 KB (121 KB num arquivo só), são a segunda.
- O que já se vê: a imagem do notebook não tem `fetchpriority="high"` nem `sizes`, e o celular a recebe com 1280 px para mostrar 328. A mesma cena baixa três vezes: imagem otimizada, JPG do pôster e vídeo de 217 KB.
- Na primeira visita, o texto da abertura espera 1,3 s pela animação "Costurando as partes…".

### Média

**M1. Sem `robots.txt` e sem `sitemap.xml`** (os dois dão 404). Não impede a leitura. O sitemap ajuda o Google a achar as páginas novas e mostra no Search Console o que foi indexado.

**M2. Sem endereço canônico em nenhuma página.** `/entrar` e `/entrar?modo=criar` são dois endereços com o mesmo título e a mesma descrição.

**M3. Compartilhar qualquer página mostra o cartão da inicial.** As telas do `/experimentar` têm título e descrição próprios, mas o Open Graph delas é o genérico.

**M4. O título principal do editor é "Saia-base Exemplo · Demonstração: nada é salvo".** Não diz que é um editor de moldes.

**M5. Faltam sinais de confiança.** O rodapé só tem o nome da empresa e a cidade. Não há CNPJ, contato, política de privacidade nem termos, e o site cria contas. Privacidade e termos passam pelo Diretor Jurídico e por um advogado antes de publicar.

**M6. Sem dados estruturados.** Descrever empresa e software ajuda buscadores e IAs a entender o que é o produto. Não dá estrelas no resultado, porque não há avaliações, e nenhuma deve ser inventada.

### Baixa

- **B1.** Contraste fraco nos números "01, 02, 03" da seção da Prova (1,54 para 1).
- **B2.** O exemplo de aprovação mostra "vale até 28/11/2026", data que já passou (`page.tsx:208`).
- **B3.** Faltam cabeçalhos de segurança (CSP, `X-Content-Type-Options`, `Referrer-Policy` e proteção contra moldura). Pesa pouco em SEO.
- **B4.** `llms.txt` não existe. É opcional, e o Google não usa. Não priorize.

### O que já está bom

- HTML completo sem JavaScript, igual para o Google e para os robôs de IA (testei com os nomes Googlebot e GPTBot).
- HTTPS certo, com redirecionamento permanente. Página inexistente devolve 404.
- Links privados (aprovação, acompanhamento, facção, convite) com `noindex`.
- Um H1 por página, `lang="pt-BR"`, nenhuma imagem de conteúdo sem descrição, sem rolagem lateral no celular.
- Preço aberto, demonstração sem cadastro e respostas francas. No Capterra e no Software Advice, o preço do Audaces 360 aparece como não divulgado ou sob consulta: é uma vantagem para explorar.

## Plano de ação

### Primeira semana

| # | O que fazer | Quem | Esforço | Como saber que deu certo |
|---|---|---|---|---|
| 1 | Escolher e registrar o domínio próprio | Paulo, com o Diretor de TI | Baixo | O domínio abre o site e o `.vercel.app` redireciona |
| 2 | Corrigir as duas respostas erradas (A2 e A2b) | Paulo decide o A2b; código | Baixo | O texto novo no ar |
| 3 | Trocar títulos, descrições e o H1 do editor (A3, M4) | Código | Baixo | Conferir o HTML publicado |
| 4 | `robots.ts`, `sitemap.ts`, canônico e Open Graph por página (M1 a M3); links da inicial para Prova, Scan e Importar (A4) | Código | Baixo | Os dois endereços dão 200; cada página aponta para si |
| 5 | Search Console: verificar o domínio e enviar o sitemap (depois do 1) | Paulo | Baixo | "Página indexada" na inspeção da inicial |

**Ao trocar o domínio:** atualizar `NEXT_PUBLIC_SITE_URL`, os endereços de retorno do login no Supabase e os do Stripe. Os links de aprovação, de facção e de indicação já enviados precisam continuar abrindo pelo endereço antigo.

### Semanas 2 a 4

| # | O que fazer | Quem | Esforço | Como saber que deu certo |
|---|---|---|---|---|
| 6 | Tirar um perfil do carregamento no celular e corrigir a imagem da abertura (A5) | Código | Médio | LCP até 2,5 s e TBT bem menor em 3 medições |
| 7 | Rodapé com contato e CNPJ; privacidade e termos (M5) | Jurídico e código | Médio | Links no rodapé, texto revisto por advogado |
| 8 | Dados estruturados (M6) | Código | Baixo | Sem erro em validator.schema.org |
| 9 | Primeiras páginas por assunto (abaixo) | Marketing e código | Alto | Impressões por página no Search Console |

### Páginas novas, em ordem

A ordem vem do que o produto já faz e dos resultados que vi nas buscas. **É hipótese:** a ferramenta de busca que usei só cobre os Estados Unidos e não representa o Google do Brasil. Confirme com o Search Console ou o Planejador do Google antes de investir em todas.

| Página | Busca que atende | O que vi nos resultados |
|---|---|---|
| `/prova-3d` | prova virtual 3D de roupas para confecção | Muito provador de loja virtual, pouco para quem modela |
| `/encaixe` | software de encaixe e risco | Audaces e trabalhos acadêmicos; só um programa com preço, o PatternSmith (US$ 4.000) |
| `/precos` | quanto custa um CAD de vestuário | Não achei preço publicado do Audaces |
| `/ferramentas/consumo-de-tecido` | calcular consumo de tecido por peça | Principalmente calculadoras de uso geral |
| `/modelos/ficha-tecnica` | modelo de ficha técnica de roupa | Não achei planilha de vestuário pronta para baixar |
| `/comparar/audaces` | alternativa ao Audaces | Diretórios em inglês com programas que não substituem |

A comparação com o Audaces só entra com fatos conferidos e fonte. Cada página precisa de conteúdo próprio, com telas reais, e não de um trecho copiado da inicial.

### Reavaliar em 21/01/2027

Repetir as medições no celular e olhar no Search Console: páginas indexadas, impressões por busca e se "alinhavo software" já traz o site. Se as páginas estiverem indexadas e sem impressões, o problema é o tema escolhido, não a parte técnica.

## Textos prontos

**Títulos e descrições**

| Página | Título | Descrição |
|---|---|---|
| `/` | Software de modelagem de roupas com prova 3D \| Alinhavo | Crie o molde, vista a peça em 3D e faça o encaixe no navegador, sem instalar. Teste 15 dias com tudo, sem cartão, ou fique no grátis com 1 molde. |
| `/experimentar` | Editor de moldes de roupas online \| Alinhavo | Edite uma saia, uma calça ou uma camiseta no navegador e prove em 3D, sem cadastro. Nada é salvo. |
| `/experimentar/prova` | Prova 3D de roupas online, sem cadastro \| Alinhavo | Veja o molde costurado e vestido num manequim, simulado no seu navegador. Nada é salvo. |
| `/experimentar/scan` | Molde de papel para DXF pela foto do celular \| Alinhavo | A atual serve. |
| `/experimentar/importar` | Abrir DXF-AAMA no navegador \| Alinhavo | A atual serve. |

**H1 da inicial:** o slogan pode ficar. Ponha "Software de modelagem, prova 3D e encaixe para confecções" no lugar do rótulo "Molde · Prova 3D · Encaixe", logo acima dele.

**Resposta sobre outro CAD** (conferida com `lib/plans.ts` e com o importador):

> Sim. Exporte o molde do seu CAD em DXF-AAMA e abra no Alinhavo: as partes, o fio, os piques e a gradação vêm junto. Dá para testar sem cadastro; salvar o molde importado faz parte dos planos Modelista e Confecção. Molde de papel entra pelo Scan, com a foto do celular (ainda em testes com fotos reais).

**Endereço do site** (`apps/web/src/lib/site-url.ts`), usado pelos dois arquivos abaixo. Não conferi se `NEXT_PUBLIC_SITE_URL` está definida na Vercel, por isso a reserva:

```ts
const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;

export const siteUrl = (
  process.env.NEXT_PUBLIC_SITE_URL || (vercel ? `https://${vercel}` : "http://localhost:3000")
).replace(/\/$/, "");
```

**`apps/web/src/app/robots.ts`**

```ts
import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-url";

export default function robots(): MetadataRoute.Robots {
  return {
    // Os links com token (/aprovar, /acompanhar, /faccao, /convite) ficam fora daqui de propósito:
    // bloqueados, o Google não leria o noindex deles.
    rules: { userAgent: "*", allow: "/", disallow: ["/painel", "/api/"] },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
```

**`apps/web/src/app/sitemap.ts`** (sem `/entrar`; acrescente as páginas novas)

```ts
import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-url";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/experimentar", "/experimentar/prova", "/experimentar/scan", "/experimentar/importar"].map(
    (path) => ({ url: `${siteUrl}${path}` }),
  );
}
```

**Canônico:** `alternates: { canonical: "/experimentar" }` no `metadata` de **cada** página. Nunca no `app/layout.tsx`: as páginas herdariam e todas diriam que são a inicial. Em `/entrar`, o canônico é `/entrar`.

**Dados estruturados da inicial** (preços de `lib/plans.ts`; gere a partir dele para não ficarem velhos)

```json
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "name": "Alinhavo",
      "legalName": "Paulo Tecnologia em Vendas LTDA",
      "address": { "@type": "PostalAddress", "addressLocality": "Blumenau", "addressRegion": "SC", "addressCountry": "BR" }
    },
    {
      "@type": "SoftwareApplication",
      "name": "Alinhavo",
      "applicationCategory": "DesignApplication",
      "operatingSystem": "Navegador (Chrome ou Edge)",
      "inLanguage": "pt-BR",
      "description": "Software de modelagem 2D, prova virtual 3D, encaixe e ficha técnica para confecções.",
      "offers": [
        { "@type": "Offer", "name": "Grátis", "price": "0", "priceCurrency": "BRL" },
        { "@type": "Offer", "name": "Modelista, por usuário ao mês", "price": "69", "priceCurrency": "BRL" },
        { "@type": "Offer", "name": "Confecção, por usuário ao mês", "price": "119", "priceCurrency": "BRL" }
      ]
    }
  ]
}
```

Depois do domínio, acrescente `url` e `logo` com o endereço definitivo.

Os trechos de código são propostas: não foram aplicados nem testados no projeto.

## Conta da nota

| Área | Nota | Peso | Pontos |
|---|---|---|---|
| Técnica | 60 | 22 | 13,2 |
| Conteúdo | 62 | 23 | 14,3 |
| Títulos e textos da página | 60 | 20 | 12,0 |
| Dados estruturados | 10 | 10 | 1,0 |
| Desempenho | 50 | 10 | 5,0 |
| Prontidão para buscas por IA | 50 | 10 | 5,0 |
| Imagens | 90 | 5 | 4,5 |
| **Total** | | **100** | **55** |

## Fontes

- Medições: Lighthouse 12 e leitura direta do site em 22/12/2026.
- Buscas (ferramenta só dos Estados Unidos): [Capterra, Audaces 360](https://www.capterra.com/p/207192/Audaces-360/), [Software Advice, Audaces 360](https://www.softwareadvice.com/fashion-design/audaces-360-profile/), [Capterra, alternativas](https://www.capterra.com/p/207192/Audaces-360/alternatives/), [Audaces, aproveitamento de tecido](https://audaces.com/pt-br/blog/aproveitamento-tecido), [Omni, calculadora de tecido](https://www.omnicalculator.com/pt/dia-a-dia/calculadora-tecido), [ClickUp, fichas técnicas](https://clickup.com/pt-BR/blog/65025/modelos-de-fichas-tecnicas), [Shopify, provadores virtuais](https://www.shopify.com/br/blog/provadores-virtuais).
