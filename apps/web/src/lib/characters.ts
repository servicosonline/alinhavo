/**
 * Os personagens da marca em line art (marca/README.md, seção 10). Os arquivos saem de
 * `marca/personagens/desenhar.py` para `public/personagens`; as medidas aqui são as do desenho recortado.
 */
export const CHARACTERS = {
  modelista: { width: 464, height: 719 },
  alfaiate: { width: 474, height: 658 },
  estilista: { width: 458, height: 756 },
  tesourinha: { width: 526, height: 555 },
  garca: { width: 487, height: 621 },
  gato: { width: 440, height: 638 },
} as const;

export type CharacterName = keyof typeof CHARACTERS;

/**
 * A estilista homenageia uma pessoa de verdade, a Camila Ogliari, que autorizou o uso.
 * Se ela mudar de ideia: `false` aqui, tire "estilista" de NO_APP em
 * `marca/personagens/desenhar.py` e apague `public/personagens/estilista.svg` (lib/characters.test.ts confere).
 */
export const STYLIST_AUTHORIZED: boolean = true;

export const isCharacterOn = (name: CharacterName) => name !== "estilista" || STYLIST_AUTHORIZED;
