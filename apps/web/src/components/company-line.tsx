import { COMPANY } from "@/lib/company";

/** Razão social, CNPJ, cidade e e-mail, no rodapé das páginas públicas. */
export function CompanyLine() {
  return (
    <span className="sm:ml-auto">
      {COMPANY.name} · CNPJ {COMPANY.cnpj} · {COMPANY.city} ·{" "}
      <a href={`mailto:${COMPANY.email}`} className="text-papel/80 hover:text-papel">
        {COMPANY.email}
      </a>
    </span>
  );
}
