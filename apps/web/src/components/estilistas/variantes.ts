/** A jaqueta de exemplo da página /estilistas: a mesma peça em três cores, cada uma com o seu acabamento. */

export interface Acabamento {
  nome: string;
  cor: string;
}

export interface Variante {
  id: string;
  nome: string;
  tecido: Acabamento;
  forro: Acabamento;
  ziper: Acabamento;
  vies: Acabamento;
  linha: Acabamento;
  /** Aviso que vai em destaque na Ordem de Corte. */
  aviso: string;
  /** Peças por tamanho. */
  grade: readonly (readonly [string, number])[];
}

export const VARIANTES: readonly Variante[] = [
  {
    id: "musgo",
    nome: "Verde-musgo",
    tecido: { nome: "Sarja musgo", cor: "#5d6442" },
    forro: { nome: "Tricoline mostarda", cor: "#d9a441" },
    ziper: { nome: "Latão, 60 cm", cor: "#c9a24b" },
    vies: { nome: "Caramelo", cor: "#a8672f" },
    linha: { nome: "Mostarda", cor: "#e7bd5c" },
    aviso: "O forro é mostarda, não musgo.",
    grade: [["P", 20], ["M", 30], ["G", 20]],
  },
  {
    id: "marinho",
    nome: "Azul-marinho",
    tecido: { nome: "Sarja marinho", cor: "#2c3c5c" },
    forro: { nome: "Tricoline vermelha", cor: "#b83a2c" },
    ziper: { nome: "Níquel, 60 cm", cor: "#c4c7cb" },
    vies: { nome: "Marinho escuro", cor: "#18233a" },
    linha: { nome: "Crua", cor: "#efe6d2" },
    aviso: "Pesponto cru em toda a peça.",
    grade: [["P", 15], ["M", 25], ["G", 15]],
  },
  {
    id: "cru",
    nome: "Cru",
    tecido: { nome: "Sarja crua", cor: "#dfd2b6" },
    forro: { nome: "Tricoline azul", cor: "#4a78b3" },
    ziper: { nome: "Preto fosco, 60 cm", cor: "#2a2825" },
    vies: { nome: "Preto", cor: "#1d1b18" },
    linha: { nome: "Preta", cor: "#1d1b18" },
    aviso: "Forrar a mesa: o cru marca.",
    grade: [["P", 10], ["M", 20], ["G", 10]],
  },
];

export const PARTES = [
  ["tecido", "Tecido"],
  ["forro", "Forro"],
  ["ziper", "Zíper"],
  ["vies", "Viés"],
  ["linha", "Linha"],
] as const;
