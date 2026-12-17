"use client";

import { type Dart, type NewDart, type NewNotch, type Notch, type Piece } from "@alinhavo/geometry";
import { formatCm } from "@/lib/units";
import { CmField } from "../fields";
import { ui } from "../ui";

type Props = {
  piece: Piece;
  segment: number;
  segmentLength: number;
  readOnly: boolean;
  onAddNotch: (notch: NewNotch) => void;
  onUpdateNotch: (id: string, patch: Partial<NewNotch>) => void;
  onRemoveNotch: (id: string) => void;
  onAddJeansNotches: () => void;
  onAddDart: (dart: NewDart) => void;
  onUpdateDart: (id: string, patch: Partial<NewDart>) => void;
  onRemoveDart: (id: string) => void;
  /** Começa a transferir a pence (o lugar novo é escolhido no quadro). */
  onTransferDart?: (id: string) => void;
};

/**
 * Painel de piques (notches) e pences (darts) de um segmento selecionado.
 * Inclui atalho de 5 piques de equilíbrio antitorção para perna de jeans/calça.
 */
export function SegmentNotchesAndDartsPanel({
  piece,
  segment,
  segmentLength,
  readOnly,
  onAddNotch,
  onUpdateNotch,
  onRemoveNotch,
  onAddJeansNotches,
  onAddDart,
  onUpdateDart,
  onRemoveDart,
  onTransferDart,
}: Props) {
  if (piece.fold === segment) return null;
  const notches = (piece.notches ?? []).filter((n) => n.segment === segment);
  const darts = (piece.darts ?? []).filter((d) => d.segment === segment);

  return (
    <div className="space-y-4 border-t border-tinta/10 pt-3" data-notches-darts-panel>
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-medium">Piques neste segmento</h4>
          <span className="text-[11px] text-tinta-suave">{notches.length}</span>
        </div>
        {notches.map((n, idx) => (
          <NotchRow
            key={n.id}
            notch={n}
            number={idx + 1}
            segmentLength={segmentLength}
            readOnly={readOnly}
            onUpdate={(patch) => onUpdateNotch(n.id, patch)}
            onRemove={() => onRemoveNotch(n.id)}
          />
        ))}
        {!readOnly && (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              className={ui.buttonGhost}
              onClick={() => onAddNotch({ segment, t: 0.5, count: 1 })}
              data-add-notch="single"
            >
              + Pique simples
            </button>
            <button
              type="button"
              className={ui.buttonGhost}
              onClick={() => onAddNotch({ segment, t: 0.5, count: 2 })}
              data-add-notch="double"
            >
              + Pique duplo
            </button>
            <button
              type="button"
              className={`${ui.buttonGhost} col-span-2`}
              onClick={onAddJeansNotches}
              title="Adiciona 5 piques de equilíbrio (quadril, coxa, joelho, panturrilha, tornozelo) para alinhar a costura lateral/entrepernas e evitar torção de perna"
              data-add-notch="jeans-balance"
            >
              + 5 piques antitorção (jeans)
            </button>
          </div>
        )}
      </div>

      <div className="space-y-2 border-t border-tinta/10 pt-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-medium">Pences neste segmento</h4>
          <span className="text-[11px] text-tinta-suave">{darts.length}</span>
        </div>
        {darts.map((d, idx) => (
          <DartRow
            key={d.id}
            dart={d}
            number={idx + 1}
            segmentLength={segmentLength}
            readOnly={readOnly}
            onUpdate={(patch) => onUpdateDart(d.id, patch)}
            onRemove={() => onRemoveDart(d.id)}
            onTransfer={onTransferDart ? () => onTransferDart(d.id) : undefined}
          />
        ))}
        {!readOnly && (
          <button
            type="button"
            className={`${ui.buttonGhost} w-full`}
            onClick={() => onAddDart({ segment, t: 0.5, width: 25, depth: 100 })}
            data-add-dart
          >
            + Pence (2,5 × 10 cm)
          </button>
        )}
      </div>
    </div>
  );
}

function NotchRow({
  notch,
  number,
  segmentLength,
  readOnly,
  onUpdate,
  onRemove,
}: {
  notch: Notch;
  number: number;
  segmentLength: number;
  readOnly: boolean;
  onUpdate: (patch: Partial<NewNotch>) => void;
  onRemove: () => void;
}) {
  return (
    <div className="space-y-2 rounded-md border border-tinta/15 p-2 text-xs" data-notch-row={notch.id}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">
          Pique {number} ({notch.count === 2 ? "duplo" : "simples"}){notch.label ? ` · ${notch.label}` : ""}
        </span>
        {!readOnly && (
          <button type="button" className="text-linha hover:underline" onClick={onRemove} aria-label={`Tirar pique ${number}`}>
            Tirar
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <CmField
          label="Posição (do início)"
          valueMm={Math.round(notch.t * segmentLength)}
          min={Math.round(segmentLength * 0.02)}
          max={Math.round(segmentLength * 0.98)}
          disabled={readOnly}
          onCommit={(mm) => mm !== null && segmentLength > 0 && onUpdate({ t: Math.max(0.02, Math.min(0.98, mm / segmentLength)) })}
        />
        <label className="block text-xs">
          <span className="font-medium">Tipo</span>
          <select
            className={`${ui.input} mt-1 py-1.5 text-sm`}
            value={notch.count ?? 1}
            disabled={readOnly}
            onChange={(e) => onUpdate({ count: Number(e.target.value) as 1 | 2 })}
          >
            <option value={1}>Simples (1 traço)</option>
            <option value={2}>Duplo (costas/par)</option>
          </select>
        </label>
      </div>
    </div>
  );
}

function DartRow({
  dart,
  number,
  segmentLength,
  readOnly,
  onUpdate,
  onRemove,
  onTransfer,
}: {
  dart: Dart;
  number: number;
  segmentLength: number;
  readOnly: boolean;
  onUpdate: (patch: Partial<NewDart>) => void;
  onRemove: () => void;
  onTransfer?: () => void;
}) {
  return (
    <div className="space-y-2 rounded-md border border-tinta/15 p-2 text-xs" data-dart-row={dart.id}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">
          Pence {number} ({formatCm(dart.width)} × {formatCm(dart.depth)} cm)
        </span>
        {!readOnly && (
          <span className="flex gap-3">
            {onTransfer && (
              <button
                type="button"
                className="text-tinta hover:underline"
                onClick={onTransfer}
                data-transfer-dart={dart.id}
                title="Leva a pence para outro lugar do contorno, girando em volta da ponta (o ângulo não muda)"
              >
                Transferir
              </button>
            )}
            <button type="button" className="text-linha hover:underline" onClick={onRemove} aria-label={`Tirar pence ${number}`}>
              Tirar
            </button>
          </span>
        )}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <CmField
          label="Centro"
          valueMm={Math.round(dart.t * segmentLength)}
          min={Math.round(segmentLength * 0.05)}
          max={Math.round(segmentLength * 0.95)}
          disabled={readOnly}
          onCommit={(mm) => mm !== null && segmentLength > 0 && onUpdate({ t: Math.max(0.05, Math.min(0.95, mm / segmentLength)) })}
        />
        <CmField
          label="Boca"
          valueMm={dart.width}
          min={4}
          max={120}
          disabled={readOnly}
          onCommit={(mm) => mm !== null && onUpdate({ width: mm })}
        />
        <CmField
          label="Profund."
          valueMm={dart.depth}
          min={10}
          max={400}
          disabled={readOnly}
          onCommit={(mm) => mm !== null && onUpdate({ depth: mm })}
        />
      </div>
    </div>
  );
}
