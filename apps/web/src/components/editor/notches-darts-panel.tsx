"use client";

import { type Dart, type NewDart, type NewNotch, type Notch, type Piece } from "@alinhavo/geometry";
import type { NotchPairState } from "@/lib/editor/seam-alerts";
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
  /** Situação do par de cada pique da parte (pelo id). */
  pairStates: Record<string, NotchPairState>;
  /** "Repetir do outro lado": cria o pique na costura parceira e liga os dois. */
  onPairNotch: (id: string) => void;
  onUnlinkNotch: (id: string) => void;
  /** Leva o par de volta ao lugar certo do outro lado. */
  onRealignNotch: (id: string) => void;
  /** Piques antitorção na lateral e na entreperna, com os pares (só na perna da calça). */
  onAntiTwist?: () => void;
  onAddDart: (dart: NewDart) => void;
  onUpdateDart: (id: string, patch: Partial<NewDart>) => void;
  onRemoveDart: (id: string) => void;
  /** Começa a transferir a pence (o lugar novo é escolhido no quadro). */
  onTransferDart?: (id: string) => void;
};

/**
 * Painel de piques (notches) e pences (darts) de um segmento selecionado.
 * Cada pique mostra o par do outro lado da costura (Fase 12.8); na perna da
 * calça, o atalho dos piques antitorção divide entre lateral e entreperna.
 */
export function SegmentNotchesAndDartsPanel({
  piece,
  segment,
  segmentLength,
  readOnly,
  onAddNotch,
  onUpdateNotch,
  onRemoveNotch,
  pairStates,
  onPairNotch,
  onUnlinkNotch,
  onRealignNotch,
  onAntiTwist,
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
            pair={pairStates[n.id] ?? { kind: "sem-costura" }}
            onPair={() => onPairNotch(n.id)}
            onUnlink={() => onUnlinkNotch(n.id)}
            onRealign={() => onRealignNotch(n.id)}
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
            {onAntiTwist && (
              <button
                type="button"
                className={`${ui.buttonGhost} col-span-2`}
                onClick={onAntiTwist}
                title="Quadril, gancho e joelho na lateral; joelho e barra na entreperna. Cada pique já vai também para o outro lado da costura, no mesmo ponto"
                data-add-notch="antitorcao"
              >
                + Piques antitorção (jeans)
              </button>
            )}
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
  pair,
  onPair,
  onUnlink,
  onRealign,
}: {
  notch: Notch;
  number: number;
  segmentLength: number;
  readOnly: boolean;
  onUpdate: (patch: Partial<NewNotch>) => void;
  onRemove: () => void;
  pair: NotchPairState;
  onPair: () => void;
  onUnlink: () => void;
  onRealign: () => void;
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
      <NotchPairLine pair={pair} readOnly={readOnly} onPair={onPair} onUnlink={onUnlink} onRealign={onRealign} />
    </div>
  );
}

/** O par do pique do outro lado da costura: ligado, solto ou desencontrado. */
function NotchPairLine({
  pair,
  readOnly,
  onPair,
  onUnlink,
  onRealign,
}: {
  pair: NotchPairState;
  readOnly: boolean;
  onPair: () => void;
  onUnlink: () => void;
  onRealign: () => void;
}) {
  const link = "text-tinta underline-offset-2 hover:underline";
  if (pair.kind === "sem-costura") return null;
  if (pair.kind === "gancho") return <p className="text-tinta-suave">O par espelhado leva o mesmo pique.</p>;
  if (pair.kind === "solto") {
    return (
      <div className="flex items-center justify-between gap-2" data-notch-pair="solto">
        <span className="text-tinta-suave">Só deste lado da costura.</span>
        {!readOnly && (
          <button type="button" className={link} onClick={onPair} data-pair-notch title="Cria o mesmo pique na borda costurada com esta, no ponto que encontra este">
            Repetir do outro lado
          </button>
        )}
      </div>
    );
  }
  if (pair.kind === "ligado") {
    return (
      <div className="flex items-center justify-between gap-2" data-notch-pair="ligado">
        <span className="text-costura">Par em {pair.partner}.</span>
        {!readOnly && (
          <button type="button" className={link} onClick={onUnlink}>
            Desligar
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-1 rounded bg-linha/10 px-2 py-1.5 text-linha" data-notch-pair="problema">
      <p>{pair.text}</p>
      {!readOnly && (
        <div className="flex gap-3">
          {pair.canRealign && (
            <button type="button" className="underline-offset-2 hover:underline" onClick={onRealign} data-realign-notch>
              Pôr o par no lugar
            </button>
          )}
          <button type="button" className="underline-offset-2 hover:underline" onClick={onUnlink}>
            Desligar
          </button>
        </div>
      )}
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
