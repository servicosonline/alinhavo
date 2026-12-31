import { CHARACTERS, isCharacterOn, type CharacterName } from "@/lib/characters";

export type { CharacterName };

/**
 * Personagem da marca, um por tela, em telas de começo, espera ou resposta; nunca no editor, na Prova nem no
 * Encaixe. É enfeite (`alt=""`): o texto ao lado diz tudo. O desligado não desenha nada.
 */
export function Character({ name, className = "" }: { name: CharacterName; className?: string }) {
  if (!isCharacterOn(name)) return null;
  const { width, height } = CHARACTERS[name];
  return (
    // eslint-disable-next-line @next/next/no-img-element -- SVG pequeno do próprio app, sem o que otimizar
    <img src={`/personagens/${name}.svg`} alt="" width={width} height={height} data-character={name} className={`block h-32 w-auto sm:h-40 ${className}`} />
  );
}
