"use client";

import { useState } from "react";
import { Jaqueta } from "./jaqueta";
import { PARTES, VARIANTES } from "./variantes";

/** A prancha da abertura: escolher a cor troca o desenho e todos os acabamentos daquela variante. */
export function Prancha() {
  const [id, setId] = useState(VARIANTES[0]!.id);
  const v = VARIANTES.find((x) => x.id === id) ?? VARIANTES[0]!;
  return (
    <div className="est-prancha">
      <Jaqueta v={v} chamadas className="w-full" />
      <fieldset className="est-cartela">
        <legend className="mb-2 text-sm text-tinta-suave">Troque a cor da jaqueta</legend>
        <div className="flex flex-wrap gap-2.5">
          {VARIANTES.map((x) => (
            <label key={x.id} className="est-retalho">
              <input type="radio" name="variante" value={x.id} checked={x.id === id} onChange={() => setId(x.id)} className="sr-only" />
              <span className="est-retalho-pano" style={{ backgroundColor: x.tecido.cor }} aria-hidden="true" />
              <span>{x.nome}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <dl className="est-specs" aria-live="polite">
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
    </div>
  );
}
