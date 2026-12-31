"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { ActionForm } from "@/components/action-form";
import { ProductionGateFields } from "@/components/production-gate";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { isMainFabricMarker } from "@/lib/encaixe/marker-role";
import { HIDDEN_VALUE } from "@/lib/member-access";
import { formatMoney } from "@/lib/money";
import { orderMarkerLabel, orderSpread, orderStock, staleText, stockText, suggestMarker, type OrderMarker, type OrderRolls } from "@/lib/new-order";
import type { PieceCost } from "@/lib/piece-cost";
import { gradeText, orderGrade, readGrade, sumCounts, type OrderProductOption } from "@/lib/production";
import type { RepeatDraft } from "@/lib/repeat-order";
import { formatCm } from "@/lib/units";
import { createOrder } from "../actions";

/** Tudo o que a tela sabe do produto escolhido. As contas da grade são feitas aqui, sem voltar ao servidor. */
export type NewOrderProduct = {
  option: OrderProductOption;
  markers: OrderMarker[];
  rolls: OrderRolls;
  fabric: { id: string; name: string; priceCents: number | null | "falhou" } | null;
  /** O mesmo custo da aba Materiais; null quando a leitura falhou. */
  cost: PieceCost | null;
  /** Sem "Ver valores": nenhum preço vem do servidor. */
  valuesHidden: boolean;
  canNest: boolean;
  hasPattern: boolean;
  repeat: RepeatDraft | null;
};

export function NewOrderScreen({
  orgId,
  products,
  product,
  startKey,
}: {
  orgId: string;
  products: { id: string; label: string }[];
  product: NewOrderProduct | null;
  /** Produto e OP repetida: ao mudar, o formulário começa de novo. */
  startKey: string;
}) {
  const router = useRouter();
  const [opening, startOpening] = useTransition();
  const [picked, setPicked] = useState<string | null>(null);
  // Depois de criar, a tela fica guardada escondida (`cacheComponents`): sem recomeçar, a próxima "Nova OP" abriria com a
  // grade da que acabou de sair.
  const [round, setRound] = useState(0);
  const current = product?.option.id ?? "";
  const here = `/painel/${orgId}/producao/nova`;
  return (
    <div className="space-y-6">
      {product?.repeat ? (
        <div className="space-y-3 text-sm" data-repeat={product.repeat.orderNumber}>
          <p>
            <strong>{product.option.label}</strong>. Confira a grade e ponha a entrega: a OP só é criada quando você confirmar.{" "}
            <Link href={here} className={ui.link}>
              Criar uma do zero
            </Link>
          </p>
          {product.repeat.notices.length > 0 && (
            <div className={ui.error} role="status" data-repeat-notices={product.repeat.notices.length}>
              <p>Confira o que mudou:</p>
              <ul className="list-disc pl-5">
                {product.repeat.notices.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <label className="block max-w-xl">
          <span className={ui.label}>Produto</span>
          <select
            value={opening && picked !== null ? picked : current}
            disabled={opening}
            aria-busy={opening}
            onChange={(e) => {
              const id = e.target.value;
              setPicked(id);
              startOpening(() => router.replace(id ? `${here}?produto=${id}` : here, { scroll: false }));
            }}
            className={`${ui.input} max-sm:min-h-11`}
            data-product-picker
          >
            {(!current || opening) && <option value="">Escolha o produto</option>}
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {product && (
        <div inert={opening} className={opening ? "opacity-50" : undefined}>
          <NewOrderForm key={`${startKey}:${round}`} orgId={orgId} product={product} onLeaveCreated={() => setRound((r) => r + 1)} />
        </div>
      )}
      <p role="status" className="sr-only">
        {opening ? "Abrindo o produto…" : ""}
      </p>
    </div>
  );
}

/**
 * Cor, grade, entrega e risco, com o enfesto, o tecido e o custo ao lado (Fase 20.4). O risco segue o sugerido até a
 * pessoa escolher outro; repetindo uma OP, começa no dela. Sem a piloto lacrada, mostra o que falta e pede o motivo
 * (Fase 13.4). Criar a OP passa o produto para Produção, e a tela avisa antes (Fase 14.7).
 */
export function NewOrderForm({ orgId, product, onLeaveCreated }: { orgId: string; product: NewOrderProduct; onLeaveCreated: () => void }) {
  const { option, repeat, markers, rolls } = product;
  const [state, action, pending] = useActionState(createOrder.bind(null, orgId), undefined);
  const first = repeat ? option.colorways.find((c) => c.id === repeat.colorwayId) : option.colorways[0];
  const [colorwayId, setColorwayId] = useState(first?.id ?? "");
  const colorway = option.colorways.find((c) => c.id === colorwayId);
  // A grade como foi digitada. `null`: ninguém mexeu, vale a da cor escolhida.
  const [typed, setTyped] = useState<Record<string, string> | null>(repeat ? asText(repeat.quantities) : null);
  const raw = typed ?? asText(colorway?.quantities ?? {});
  // Os tamanhos que já apareceram continuam na tela: apagar o número para digitar outro não some com o campo.
  const shown = Object.fromEntries(Object.keys(typed ?? {}).map((s) => [s, 1]));
  const sizes = orderGrade(option.sizes, shown, colorway?.quantities);
  const grade = readGrade((s) => raw[s] ?? "", sizes);
  const quantities = "error" in grade ? null : grade.quantities;

  // Com um número inválido na grade, a sugestão olha só quais tamanhos foram pedidos, para o risco não trocar no meio da digitação.
  const asked = quantities ?? Object.fromEntries(sizes.filter((s) => raw[s]?.trim() && Number(raw[s]) !== 0).map((s) => [s, 1]));
  const suggestion = suggestMarker({ markers, quantities: asked, rolls });
  // `null`: segue o sugerido.
  const [chosenId, setChosenId] = useState<string | null>(repeat ? repeat.markerId : null);
  const followed = chosenId === null || (chosenId !== "" && !markers.some((m) => m.id === chosenId));
  const marker = followed ? suggestion.marker : (markers.find((m) => m.id === chosenId) ?? null);

  // Criada a OP, a tela sai (ou fica escondida) com o envio em aberto: é a hora de começar do zero.
  const sent = useRef(false);
  useEffect(() => {
    sent.current = false;
  }, [state]);
  const leave = useRef(onLeaveCreated);
  useEffect(() => {
    leave.current = onLeaveCreated;
  });
  useEffect(
    () => () => {
      if (sent.current) leave.current();
    },
    [],
  );

  const colorGrade = colorway && sumCounts(colorway.quantities) > 0 ? colorway.quantities : null;
  const canUseColorGrade = typed !== null && colorGrade !== null && gradeText(colorGrade) !== gradeText(quantities ?? {});

  return (
    <ActionForm
      action={(data) => {
        sent.current = true;
        action(data);
      }}
      state={state}
      pending={pending}
      resetOnOk={false}
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:grid-rows-[auto_1fr] lg:items-start"
      data-form="nova-op"
    >
      <input type="hidden" name="productId" value={option.id} />
      <input type="hidden" name="sizes" value={sizes.join(",")} />

      <div className={`${ui.card} space-y-5`}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className={ui.label}>Cor</span>
            <select name="colorwayId" value={colorwayId} onChange={(e) => setColorwayId(e.target.value)} className={`${ui.input} max-sm:min-h-11`}>
              {option.colorways.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value="">Sem variante de cor</option>
            </select>
          </label>
          <label className="block">
            <span className={ui.label}>Entrega</span>
            <input name="dueOn" type="date" className={`${ui.input} max-sm:min-h-11`} />
          </label>
        </div>
        <fieldset>
          <legend className={ui.label}>Grade (peças por tamanho)</legend>
          {option.sizesUnread && (
            <p className={`${ui.error} mt-1 text-sm`} role="status" data-op-sizes-unread>
              Não foi possível ler os tamanhos do molde. Confira a grade antes de criar, ou atualize a página.
            </p>
          )}
          <div className="mt-1 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">
            {sizes.map((s) => (
              <label key={s} className="block">
                <span className="text-xs text-tinta-suave">{s}</span>
                <input
                  name={`qty_${s}`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100000}
                  placeholder="0"
                  value={raw[s] ?? ""}
                  onChange={(e) => {
                    const value = e.target.value;
                    setTyped((t) => ({ ...(t ?? raw), [s]: value }));
                  }}
                  className={`${ui.input} tabular-nums max-sm:min-h-11`}
                />
              </label>
            ))}
          </div>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-op-total>
            {"error" in grade ? (
              <span className="text-linha">{grade.error}</span>
            ) : (
              <span>
                Total: <strong>{pieces(grade.total)}</strong>
              </span>
            )}
            {canUseColorGrade && (
              <button type="button" onClick={() => setTyped(null)} className={`${ui.link} py-1 text-left`}>
                Usar a grade da cor {colorway!.name} ({gradeText(colorGrade)})
              </button>
            )}
          </p>
        </fieldset>
      </div>

      <section className={`${ui.card} space-y-5 lg:col-start-2 lg:row-span-2`} aria-labelledby="antes-de-criar" data-op-preview>
        <h2 id="antes-de-criar" className={ui.eyebrow}>
          Antes de criar
        </h2>
        <MarkerField
          orgId={orgId}
          product={product}
          quantities={asked}
          suggestion={suggestion}
          marker={marker}
          followed={followed}
          onChoose={setChosenId}
        />
        <Preview product={product} marker={marker} quantities={quantities} colorway={colorway?.name ?? null} />
        <Cost orgId={orgId} product={product} />
      </section>

      <div className="space-y-4">
        <label className="block">
          <span className={ui.label}>Observação</span>
          <input name="notes" maxLength={600} placeholder="Ex.: pedido da loja Centro" className={`${ui.input} max-sm:min-h-11`} />
        </label>
        <ProductionGateFields gate={option.gate} />
        {option.toProduction && (
          <p className="text-sm text-tinta-suave" data-op-status>
            Ao criar a OP, o produto passa para Produção.
          </p>
        )}
        {state?.error && (
          <p className={ui.error} role="alert">
            {state.error}
          </p>
        )}
        <SubmitButton pendingText="Criando…">{option.gate.needsReason ? "Criar mesmo assim" : "Criar OP"}</SubmitButton>
      </div>
    </ActionForm>
  );
}

const asText = (counts: Record<string, number>) => Object.fromEntries(Object.entries(counts).map(([s, n]) => [s, String(n)]));
const pieces = (n: number) => `${n} peça${n === 1 ? "" : "s"}`;
/** Metros do enfesto como na Ordem de Corte, com uma casa. */
const cutMeters = (m: number) => `${m.toFixed(1).replace(".", ",")} m`;

const sheetText = (mm: number) => `${(mm / 1000).toFixed(2).replace(".", ",")} m`;

function MarkerField({
  orgId,
  product,
  quantities,
  suggestion,
  marker,
  followed,
  onChoose,
}: {
  orgId: string;
  product: NewOrderProduct;
  quantities: Record<string, number>;
  suggestion: ReturnType<typeof suggestMarker>;
  marker: OrderMarker | null;
  followed: boolean;
  /** `null` volta a seguir o sugerido. */
  onChoose: (id: string | null) => void;
}) {
  const { markers, rolls, option } = product;
  const isSuggested = marker !== null && marker.id === suggestion.marker?.id;
  const nest = `/painel/${orgId}/produtos/${option.id}/encaixe`;
  return (
    <div className="space-y-2">
      <label className="block">
        <span className={ui.label}>Risco</span>
        <select name="markerId" value={marker?.id ?? ""} onChange={(e) => onChoose(e.target.value)} className={`${ui.input} max-sm:min-h-11`}>
          {markers.map((m) => (
            <option key={m.id} value={m.id}>
              {orderMarkerLabel(m, quantities, rolls)}
            </option>
          ))}
          <option value="">Sem risco</option>
        </select>
      </label>
      {suggestion.marker ? (
        <p className="text-sm text-tinta-suave" data-op-suggested={suggestion.marker.number}>
          {isSuggested ? (
            <>
              <strong className="text-tinta">Risco sugerido.</strong> {suggestion.why}
            </>
          ) : (
            <>
              O sugerido é o nº {suggestion.marker.number}. {suggestion.why}{" "}
              <button type="button" onClick={() => onChoose(null)} className={`${ui.link} py-1`}>
                Usar o nº {suggestion.marker.number}
              </button>
            </>
          )}
        </p>
      ) : (
        <div className="space-y-1 text-sm" role="status" data-op-no-marker>
          <p className={ui.error}>
            <strong>Nenhum risco serve para este pedido.</strong> {suggestion.why}
          </p>
          <p>
            {!product.hasPattern ? (
              <Link href={`/painel/${orgId}/produtos/${option.id}`} className={ui.link}>
                Ligar um molde ao produto
              </Link>
            ) : product.canNest ? (
              <Link href={suggestion.renestWidthMm ? `${nest}?largura=${suggestion.renestWidthMm}` : nest} className={ui.link}>
                {suggestion.renestWidthMm ? `Rodar o encaixe em ${formatCm(suggestion.renestWidthMm)} cm` : "Rodar o encaixe"}
              </Link>
            ) : (
              <span className="text-tinta-suave">Quem roda o encaixe é dono, admin ou modelista.</span>
            )}
          </p>
        </div>
      )}
      {!followed && marker?.stale && <p className="text-sm text-linha">{staleText(marker)}</p>}
    </div>
  );
}

function Preview({
  product,
  marker,
  quantities,
  colorway,
}: {
  product: NewOrderProduct;
  marker: OrderMarker | null;
  /** null: a grade tem um valor inválido. */
  quantities: Record<string, number> | null;
  colorway: string | null;
}) {
  const box = "space-y-2 border-t border-tinta/10 pt-4 text-sm";
  if (!marker) {
    return (
      <p className={`${box} text-tinta-suave`} role="status" data-op-no-spread>
        Sem risco não dá para saber quanto tecido vai.
      </p>
    );
  }
  if (quantities === null || sumCounts(quantities) === 0) {
    return (
      <p className={`${box} text-tinta-suave`} role="status" data-op-no-spread>
        {quantities === null ? "Corrija a grade para ver as folhas e os metros." : "Preencha a grade para ver as folhas e os metros."}
      </p>
    );
  }
  const spread = orderSpread(marker, quantities);
  const over = Object.entries(spread.overcut).map(([s, n]) => `${s} +${n}`);
  const partial = spread.missingSizes.length > 0;
  const main = isMainFabricMarker(marker);
  const stock = main && spread.plies > 0 ? stockText(orderStock(marker, spread.meters, product.rolls), spread.meters, colorway, partial) : null;
  const price = product.fabric?.priceCents ?? null;
  return (
    <div className={box} role="status" data-op-spread>
      {spread.plies > 0 && (
        <>
          <p className="font-display text-2xl font-semibold tabular-nums">
            <span data-op-plies={spread.plies}>
              {spread.plies} folha{spread.plies === 1 ? "" : "s"}
            </span>{" "}
            · <span data-op-meters={spread.meters}>{cutMeters(spread.meters)}</span>
          </p>
          <p className="text-tinta-suave">
            Folha de {sheetText(spread.sheetLengthMm)}, com 3 cm de pontas.{" "}
            {over.length > 0 ? `Sobra do enfesto (peças a mais): ${over.join(", ")}.` : "Sem peça a mais."}
          </p>
        </>
      )}
      {partial && (
        <p className={ui.error} data-op-missing-sizes>
          O risco não tem {spread.missingSizes.join(", ")}: esses tamanhos não saem deste enfesto{spread.plies > 0 && " nem entram nos metros"}.
        </p>
      )}
      {!main && (
        <p className="text-tinta-suave" data-op-other-role>
          Este risco não é só do tecido principal: os metros dele não se comparam com os rolos nem com o preço do tecido.
        </p>
      )}
      {stock && (
        <div data-op-stock>
          <p className={stock.alert ? "font-medium text-linha" : "font-medium"}>{stock.text}</p>
          {stock.detail && <p className="text-tinta-suave">{stock.detail}</p>}
        </div>
      )}
      {main && spread.plies > 0 && product.fabric && (
        <p data-op-fabric-cost>
          Tecido do enfesto:{" "}
          {product.valuesHidden ? (
            <span className="text-tinta-suave">{HIDDEN_VALUE.toLowerCase()}.</span>
          ) : price === "falhou" ? (
            <span className="text-linha">não foi possível ler o preço do metro. Atualize a página para tentar de novo.</span>
          ) : price === null ? (
            <span className="text-tinta-suave">falta o preço do metro de {product.fabric.name}.</span>
          ) : (
            <>
              <strong>{formatMoney(Math.round(spread.meters * price))}</strong>
              <span className="text-tinta-suave">
                {" "}
                · {product.fabric.name}, {formatMoney(price)} o metro
              </span>
            </>
          )}
        </p>
      )}
    </div>
  );
}

function Cost({ orgId, product }: { orgId: string; product: NewOrderProduct }) {
  const { cost } = product;
  if (product.valuesHidden) {
    return (
      <p className="border-t border-tinta/10 pt-4 text-sm" data-op-piece-cost>
        Custo da peça: <span className="text-tinta-suave">{HIDDEN_VALUE.toLowerCase()}.</span>
      </p>
    );
  }
  const fabricLine = cost?.lines.find((l) => l.key === "tecido");
  return (
    <div className="space-y-1 border-t border-tinta/10 pt-4 text-sm" data-op-piece-cost>
      {cost ? (
        <>
          <p>
            Custo da peça:{" "}
            {!cost.complete && cost.totalCents === 0 ? (
              <span className="text-tinta-suave">ainda sem valor</span>
            ) : (
              <>
                <strong>{formatMoney(cost.totalCents)}</strong>
                {!cost.complete && <span className="text-tinta-suave"> parcial</span>}
              </>
            )}
          </p>
          {fabricLine?.note && <p className="text-tinta-suave">Tecido: {fabricLine.note}.</p>}
          {cost.missing.length > 0 && <p className="text-tinta-suave">Para fechar o custo, falta: {cost.missing.join("; ")}.</p>}
          <p>
            <Link href={`/painel/${orgId}/produtos/${product.option.id}?aba=materiais`} className={ui.link}>
              {cost.complete ? "Ver a conta em Materiais" : "Completar em Materiais"}
            </Link>
          </p>
        </>
      ) : (
        <p className="text-linha">Não foi possível calcular o custo da peça agora. Atualize a página para tentar de novo.</p>
      )}
    </div>
  );
}
