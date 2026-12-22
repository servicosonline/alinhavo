/**
 * CPF e CNPJ: a mesma regra do banco (private.valid_cpf / valid_cnpj, migrações conta_e_trial e
 * cnpj_com_letras), para avisar na tela antes de salvar. O banco confere de novo.
 *
 * O CNPJ pode ter letras (Receita Federal, julho de 2026): as 12 primeiras posições são letras maiúsculas ou
 * números e os 2 dígitos verificadores, sempre números. Guardado sem pontuação e em maiúsculas.
 */

export type DocumentType = "cpf" | "cnpj";

export const onlyDigits = (s: string) => s.replace(/\D/g, "");

export function validCpf(digits: string): boolean {
  if (!/^\d{11}$/.test(digits) || /^(\d)\1{10}$/.test(digits)) return false;
  const d = [...digits].map(Number);
  const check = (len: number) => {
    let s = 0;
    for (let i = 0; i < len; i++) s += d[i]! * (len + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return check(9) === d[9] && check(10) === d[10];
}

export function validCnpj(code: string): boolean {
  if (!/^[0-9A-Z]{12}\d{2}$/.test(code) || /^(\d)\1{13}$/.test(code)) return false;
  // Regra da Receita: cada caractere vale o código ASCII menos 48 (0 a 9 iguais; A = 17 … Z = 42).
  const d = [...code].map((c) => c.charCodeAt(0) - 48);
  const check = (weights: number[]) => {
    const s = weights.reduce((acc, w, i) => acc + d[i]! * w, 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return check([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === d[12] && check([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === d[13];
}

/** Lê o que a pessoa digitou (com ou sem pontuação, em maiúsculas ou não). Vazio = sem documento. */
export function parseDocument(text: string): { ok: true; value: { type: DocumentType; code: string } | null } | { ok: false; error: string } {
  const code = text
    .toUpperCase()
    .replace(/^\s*(CPF|CNPJ)[\s:]+/, "")
    .replace(/[^0-9A-Z]/g, "");
  if (!code) return { ok: true, value: null };
  if (code.length === 11) {
    return validCpf(code) ? { ok: true, value: { type: "cpf", code } } : { ok: false, error: "Esse CPF não confere. Verifique os números." };
  }
  if (code.length === 14) {
    return validCnpj(code) ? { ok: true, value: { type: "cnpj", code } } : { ok: false, error: "Esse CNPJ não confere. Verifique os números e as letras." };
  }
  return { ok: false, error: "Digite um CPF (11 números) ou um CNPJ (14 números ou letras)." };
}

/** 52998224725 → 529.982.247-25; 11222333000181 → 11.222.333/0001-81; 12ABC34501DE35 → 12.ABC.345/01DE-35. */
export function formatDocument(code: string | null | undefined): string {
  if (!code) return "";
  if (code.length === 11) return code.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  if (code.length === 14) return code.replace(/^(\w{2})(\w{3})(\w{3})(\w{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  return code;
}
