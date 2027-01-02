// O app e o banco falso no dia HOJE (AAAA-MM-DD), para as fotos baterem com os textos da página, que citam dezembro.
// Uso: NODE_OPTIONS="--require <este arquivo>" HOJE=2026-12-29 antes do comando do banco e do comando do app.
if (process.env.HOJE) {
  const Real = Date;
  const atraso = Real.parse(`${process.env.HOJE}T15:00:00Z`) - Real.now();
  globalThis.Date = class extends Real {
    constructor(...a) {
      super(...(a.length ? a : [Real.now() + atraso]));
    }
    // O Next refaz o Date copiando só o que é próprio dele: o herdado se perde.
    static parse = Real.parse;
    static UTC = Real.UTC;
    static now() {
      return Real.now() + atraso;
    }
  };
}
