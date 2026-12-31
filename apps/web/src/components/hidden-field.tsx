import { HIDDEN_VALUE } from "@/lib/member-access";
import { ui } from "./ui";

/** No lugar do campo de valor, para quem não tem "Ver valores": o formulário não o tem nem o envia (Fase 18.5). */
export function HiddenField({ label, note, className }: { label: string; note?: string; className?: string }) {
  return (
    <p className={`text-sm ${className ?? ""}`} data-value-hidden>
      <span className={ui.label}>{label}</span>
      <span className="block text-tinta-suave">
        {HIDDEN_VALUE}.{note && ` ${note}`}
      </span>
    </p>
  );
}
