/**
 * Decimales por moneda — `docs/00-producto.md` § 2.3: 2 para la mayoría de
 * las fiat, 0 para las que no subdividen su unidad menor en la práctica
 * cotidiana, hasta 8 para crypto. Es una tabla, no un supuesto: sumar una
 * moneda nueva es una entrada acá, nunca un cambio de código en otro lado.
 */
const CURRENCY_DECIMALS: Record<string, number> = {
  ARS: 2,
  UYU: 2,
  USD: 2,
  EUR: 2,
  BRL: 2,
  MXN: 2,
  PEN: 2,
  BOB: 2,
  VES: 2,
  CLP: 0,
  COP: 2,
  JPY: 0,
  KRW: 0,
  // ISO 4217 § minor unit — el resto de las monedas SIN subunidad (0
  // decimales). Llegaron con el seed mundial de países/monedas
  // (`20260822090100`); mismo motivo que las de arriba: el default de 2
  // truncaría/inflaría en silencio. ISK queda a propósito FUERA de esta
  // lista: la tabla `currencies` la sembró con 2 decimales
  // (`20260802040000`) y cambiar los decimales de una moneda ya en uso
  // reinterpretaría los `bigint` guardados — cliente y servidor tienen que
  // decir lo mismo.
  BIF: 0,
  DJF: 0,
  GNF: 0,
  KMF: 0,
  PYG: 0,
  RWF: 0,
  UGX: 0,
  VND: 0,
  VUV: 0,
  XAF: 0,
  XOF: 0,
  XPF: 0,
  BTC: 8,
  ETH: 8,
  USDT: 2,
  USDC: 2,
  // ISO 4217 § minor unit — las siete monedas con 3 decimales en vez de 2.
  // Sin esto redondeaban mal por el default de abajo (silencioso: nunca
  // tira error, solo trunca el tercer decimal).
  BHD: 3,
  IQD: 3,
  JOD: 3,
  KWD: 3,
  LYD: 3,
  OMR: 3,
  TND: 3,
};

const DEFAULT_FIAT_DECIMALS = 2;

export function decimalsFor(currency: string): number {
  return CURRENCY_DECIMALS[currency.toUpperCase()] ?? DEFAULT_FIAT_DECIMALS;
}

/** Crypto que la tabla no conoce: hasta 8 decimales (`docs/00-producto.md` § 2.3). */
const DEFAULT_CRYPTO_DECIMALS = 8;

/**
 * #100 — decimales con que se da de alta una moneda nueva en `currencies`
 * (`add_currency`). Si la tabla de arriba la conoce, manda la tabla: así la
 * base y la app nunca discrepan (USDT se había guardado con 8 porque el alta
 * asumía 8 para toda crypto, y la app la formatea con 2). Solo una moneda
 * desconocida cae al default de su tipo.
 */
export function decimalsForNewCurrency(currency: string, kind: "fiat" | "crypto"): number {
  return CURRENCY_DECIMALS[currency.toUpperCase()] ?? (kind === "crypto" ? DEFAULT_CRYPTO_DECIMALS : DEFAULT_FIAT_DECIMALS);
}

/**
 * Decimales para CANTIDADES de instrumento (`numeric(38,12)`, nunca
 * `bigint`) — dominio distinto de la plata. `docs/contrato-componentes.md`
 * § 0: `decimalsFor()` deriva de la moneda para montos, o del instrumento
 * para cantidades; acá vive esa segunda tabla. No hay default por el
 * mismo motivo que `formatNumber` no lo tiene: redondear mal una cantidad
 * de BTC o de cuotas de FCI es tan silencioso y grave como redondear plata.
 */
export interface QuantityDecimalsInput {
  /** Símbolo del instrumento — cubre crypto conocidas (BTC, ETH, ...). */
  symbol?: string;
  /** Nombre del asset class (semilla de `docs/01-arquitectura-datos.md` § 2.8). */
  assetClass?: string;
  /** Override explícito (ej. `instruments.metadata.quantityDecimals`). */
  decimals?: number;
}

const CRYPTO_QUANTITY_DECIMALS: Record<string, number> = {
  BTC: 8,
  ETH: 8,
  USDT: 2,
  USDC: 2,
};

/** Claves tal como las siembra § 2.8: "Acciones, CEDEARs, Bonos soberanos, ONs, Letras, FCI, Plazo fijo, Crypto, ETFs, Inmuebles, Efectivo, Otros". */
const ASSET_CLASS_QUANTITY_DECIMALS: Record<string, number> = {
  Crypto: 8,
  FCI: 4,
};

/** Acciones, CEDEARs, bonos, ONs, letras, ETFs: unidades enteras salvo que se diga lo contrario. */
const DEFAULT_QUANTITY_DECIMALS = 0;

export function decimalsForQuantity(input: QuantityDecimalsInput): number {
  if (typeof input.decimals === "number") return input.decimals;
  const bySymbol = input.symbol ? CRYPTO_QUANTITY_DECIMALS[input.symbol.toUpperCase()] : undefined;
  if (bySymbol !== undefined) return bySymbol;
  const byAssetClass = input.assetClass ? ASSET_CLASS_QUANTITY_DECIMALS[input.assetClass] : undefined;
  if (byAssetClass !== undefined) return byAssetClass;
  return DEFAULT_QUANTITY_DECIMALS;
}
