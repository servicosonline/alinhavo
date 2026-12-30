import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CHARACTERS, isCharacterOn, type CharacterName } from "./characters";

const file = (name: string) => path.resolve(__dirname, "../../public/personagens", `${name}.svg`);

describe("personagens", () => {
  it.each(Object.keys(CHARACTERS) as CharacterName[])("%s: o arquivo público existe só se estiver ligado, com as medidas certas", (name) => {
    // O que está em public/ abre por endereço direto, mesmo sem aparecer em tela nenhuma.
    expect(existsSync(file(name))).toBe(isCharacterOn(name));
    if (!isCharacterOn(name)) return;
    const { width, height } = CHARACTERS[name];
    expect(readFileSync(file(name), "utf8")).toContain(`width="${width}" height="${height}"`);
  });
});
