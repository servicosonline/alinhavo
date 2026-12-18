import { cutCount, type MarkerLayout } from "@alinhavo/nesting";
import { formatEfficiency, formatMeters, formatPerGarment } from "@/lib/encaixe/marker";

/** Os números do risco: comprimento, aproveitamento, por peça pronta e peças cortadas. */
export function MarkerNumbers({ layout }: { layout: MarkerLayout }) {
  return (
    <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
      <div>
        <dt className="text-tinta-suave">Comprimento</dt>
        <dd className="font-semibold" data-length>
          {formatMeters(layout.lengthMm)}
        </dd>
      </div>
      <div>
        <dt className="text-tinta-suave">Aproveitamento</dt>
        <dd className="font-semibold" data-efficiency>
          {formatEfficiency(layout.efficiency)}
        </dd>
      </div>
      <div>
        <dt className="text-tinta-suave">Por peça pronta</dt>
        <dd className="font-semibold">{formatPerGarment(layout.lengthMm, layout.demand)}</dd>
      </div>
      <div>
        <dt className="text-tinta-suave">Peças cortadas</dt>
        <dd className="font-semibold">{cutCount(layout)}</dd>
      </div>
    </dl>
  );
}
