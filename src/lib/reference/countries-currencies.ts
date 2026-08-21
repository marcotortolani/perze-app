/**
 * Referencia estática de países para los selectores de país (A4, perfil,
 * alta de cuenta). Cobertura ISO 3166-1 alfa-2 completa — antes era un
 * recorte de 6 mercados y un usuario de España (o de cualquier otro lado)
 * directamente no podía elegir su país.
 *
 * Los NOMBRES ya no viven acá ni en `messages/*.json`: salen de
 * `Intl.DisplayNames` vía `countryDisplayName()`/`currencyDisplayName()`,
 * que localiza los ~250 países en los tres idiomas de la app sin mantener
 * 750 strings a mano. La tabla `countries` de Supabase se siembra espejo de
 * esta lista (`20260822090100_seed_world_countries_currencies.sql`) porque
 * `accounts.country_code` tiene FK contra ella — sumar un país nuevo es una
 * entrada acá MÁS una fila en un seed nuevo.
 */
export interface CountryRef {
  code: string;
  defaultCurrency: string;
}

export const COUNTRIES: CountryRef[] = [
  // América
  { code: "AR", defaultCurrency: "ARS" },
  { code: "BO", defaultCurrency: "BOB" },
  { code: "BR", defaultCurrency: "BRL" },
  { code: "BZ", defaultCurrency: "BZD" },
  { code: "CA", defaultCurrency: "CAD" },
  { code: "CL", defaultCurrency: "CLP" },
  { code: "CO", defaultCurrency: "COP" },
  { code: "CR", defaultCurrency: "CRC" },
  { code: "CU", defaultCurrency: "CUP" },
  { code: "DO", defaultCurrency: "DOP" },
  { code: "EC", defaultCurrency: "USD" },
  { code: "GT", defaultCurrency: "GTQ" },
  { code: "GY", defaultCurrency: "GYD" },
  { code: "HN", defaultCurrency: "HNL" },
  { code: "HT", defaultCurrency: "HTG" },
  { code: "JM", defaultCurrency: "JMD" },
  { code: "MX", defaultCurrency: "MXN" },
  { code: "NI", defaultCurrency: "NIO" },
  { code: "PA", defaultCurrency: "PAB" },
  { code: "PE", defaultCurrency: "PEN" },
  { code: "PY", defaultCurrency: "PYG" },
  { code: "SR", defaultCurrency: "SRD" },
  { code: "SV", defaultCurrency: "USD" },
  { code: "TT", defaultCurrency: "TTD" },
  { code: "US", defaultCurrency: "USD" },
  { code: "UY", defaultCurrency: "UYU" },
  { code: "VE", defaultCurrency: "VES" },
  // Caribe y territorios americanos
  { code: "AG", defaultCurrency: "XCD" },
  { code: "AI", defaultCurrency: "XCD" },
  { code: "AW", defaultCurrency: "AWG" },
  { code: "BB", defaultCurrency: "BBD" },
  { code: "BM", defaultCurrency: "BMD" },
  { code: "BQ", defaultCurrency: "USD" },
  { code: "BS", defaultCurrency: "BSD" },
  { code: "CW", defaultCurrency: "ANG" },
  { code: "DM", defaultCurrency: "XCD" },
  { code: "FK", defaultCurrency: "FKP" },
  { code: "GD", defaultCurrency: "XCD" },
  { code: "GF", defaultCurrency: "EUR" },
  { code: "GL", defaultCurrency: "DKK" },
  { code: "GP", defaultCurrency: "EUR" },
  { code: "KN", defaultCurrency: "XCD" },
  { code: "KY", defaultCurrency: "KYD" },
  { code: "LC", defaultCurrency: "XCD" },
  { code: "MF", defaultCurrency: "EUR" },
  { code: "MQ", defaultCurrency: "EUR" },
  { code: "MS", defaultCurrency: "XCD" },
  { code: "PM", defaultCurrency: "EUR" },
  { code: "PR", defaultCurrency: "USD" },
  { code: "SX", defaultCurrency: "ANG" },
  { code: "TC", defaultCurrency: "USD" },
  { code: "VC", defaultCurrency: "XCD" },
  { code: "VG", defaultCurrency: "USD" },
  { code: "VI", defaultCurrency: "USD" },
  { code: "BL", defaultCurrency: "EUR" },
  // Europa
  { code: "AD", defaultCurrency: "EUR" },
  { code: "AL", defaultCurrency: "ALL" },
  { code: "AT", defaultCurrency: "EUR" },
  { code: "AX", defaultCurrency: "EUR" },
  { code: "BA", defaultCurrency: "BAM" },
  { code: "BE", defaultCurrency: "EUR" },
  { code: "BG", defaultCurrency: "BGN" },
  { code: "BY", defaultCurrency: "BYN" },
  { code: "CH", defaultCurrency: "CHF" },
  { code: "CY", defaultCurrency: "EUR" },
  { code: "CZ", defaultCurrency: "CZK" },
  { code: "DE", defaultCurrency: "EUR" },
  { code: "DK", defaultCurrency: "DKK" },
  { code: "EE", defaultCurrency: "EUR" },
  { code: "ES", defaultCurrency: "EUR" },
  { code: "FI", defaultCurrency: "EUR" },
  { code: "FO", defaultCurrency: "DKK" },
  { code: "FR", defaultCurrency: "EUR" },
  { code: "GB", defaultCurrency: "GBP" },
  { code: "GG", defaultCurrency: "GBP" },
  { code: "GI", defaultCurrency: "GIP" },
  { code: "GR", defaultCurrency: "EUR" },
  { code: "HR", defaultCurrency: "EUR" },
  { code: "HU", defaultCurrency: "HUF" },
  { code: "IE", defaultCurrency: "EUR" },
  { code: "IM", defaultCurrency: "GBP" },
  { code: "IS", defaultCurrency: "ISK" },
  { code: "IT", defaultCurrency: "EUR" },
  { code: "JE", defaultCurrency: "GBP" },
  { code: "LI", defaultCurrency: "CHF" },
  { code: "LT", defaultCurrency: "EUR" },
  { code: "LU", defaultCurrency: "EUR" },
  { code: "LV", defaultCurrency: "EUR" },
  { code: "MC", defaultCurrency: "EUR" },
  { code: "MD", defaultCurrency: "MDL" },
  { code: "ME", defaultCurrency: "EUR" },
  { code: "MK", defaultCurrency: "MKD" },
  { code: "MT", defaultCurrency: "EUR" },
  { code: "NL", defaultCurrency: "EUR" },
  { code: "NO", defaultCurrency: "NOK" },
  { code: "PL", defaultCurrency: "PLN" },
  { code: "PT", defaultCurrency: "EUR" },
  { code: "RO", defaultCurrency: "RON" },
  { code: "RS", defaultCurrency: "RSD" },
  { code: "RU", defaultCurrency: "RUB" },
  { code: "SE", defaultCurrency: "SEK" },
  { code: "SI", defaultCurrency: "EUR" },
  { code: "SJ", defaultCurrency: "NOK" },
  { code: "SK", defaultCurrency: "EUR" },
  { code: "SM", defaultCurrency: "EUR" },
  { code: "UA", defaultCurrency: "UAH" },
  { code: "VA", defaultCurrency: "EUR" },
  { code: "XK", defaultCurrency: "EUR" },
  // África
  { code: "AO", defaultCurrency: "AOA" },
  { code: "BF", defaultCurrency: "XOF" },
  { code: "BI", defaultCurrency: "BIF" },
  { code: "BJ", defaultCurrency: "XOF" },
  { code: "BW", defaultCurrency: "BWP" },
  { code: "CD", defaultCurrency: "CDF" },
  { code: "CF", defaultCurrency: "XAF" },
  { code: "CG", defaultCurrency: "XAF" },
  { code: "CI", defaultCurrency: "XOF" },
  { code: "CM", defaultCurrency: "XAF" },
  { code: "CV", defaultCurrency: "CVE" },
  { code: "DJ", defaultCurrency: "DJF" },
  { code: "DZ", defaultCurrency: "DZD" },
  { code: "EG", defaultCurrency: "EGP" },
  { code: "EH", defaultCurrency: "MAD" },
  { code: "ER", defaultCurrency: "ERN" },
  { code: "ET", defaultCurrency: "ETB" },
  { code: "GA", defaultCurrency: "XAF" },
  { code: "GH", defaultCurrency: "GHS" },
  { code: "GM", defaultCurrency: "GMD" },
  { code: "GN", defaultCurrency: "GNF" },
  { code: "GQ", defaultCurrency: "XAF" },
  { code: "GW", defaultCurrency: "XOF" },
  { code: "KE", defaultCurrency: "KES" },
  { code: "KM", defaultCurrency: "KMF" },
  { code: "LR", defaultCurrency: "LRD" },
  { code: "LS", defaultCurrency: "LSL" },
  { code: "LY", defaultCurrency: "LYD" },
  { code: "MA", defaultCurrency: "MAD" },
  { code: "MG", defaultCurrency: "MGA" },
  { code: "ML", defaultCurrency: "XOF" },
  { code: "MR", defaultCurrency: "MRU" },
  { code: "MU", defaultCurrency: "MUR" },
  { code: "MW", defaultCurrency: "MWK" },
  { code: "MZ", defaultCurrency: "MZN" },
  { code: "NA", defaultCurrency: "NAD" },
  { code: "NE", defaultCurrency: "XOF" },
  { code: "NG", defaultCurrency: "NGN" },
  { code: "RE", defaultCurrency: "EUR" },
  { code: "RW", defaultCurrency: "RWF" },
  { code: "SC", defaultCurrency: "SCR" },
  { code: "SD", defaultCurrency: "SDG" },
  { code: "SH", defaultCurrency: "SHP" },
  { code: "SL", defaultCurrency: "SLE" },
  { code: "SN", defaultCurrency: "XOF" },
  { code: "SO", defaultCurrency: "SOS" },
  { code: "SS", defaultCurrency: "SSP" },
  { code: "ST", defaultCurrency: "STN" },
  { code: "SZ", defaultCurrency: "SZL" },
  { code: "TD", defaultCurrency: "XAF" },
  { code: "TG", defaultCurrency: "XOF" },
  { code: "TN", defaultCurrency: "TND" },
  { code: "TZ", defaultCurrency: "TZS" },
  { code: "UG", defaultCurrency: "UGX" },
  { code: "YT", defaultCurrency: "EUR" },
  { code: "ZA", defaultCurrency: "ZAR" },
  { code: "ZM", defaultCurrency: "ZMW" },
  { code: "ZW", defaultCurrency: "ZWG" },
  // Medio Oriente y Asia
  { code: "AE", defaultCurrency: "AED" },
  { code: "AF", defaultCurrency: "AFN" },
  { code: "AM", defaultCurrency: "AMD" },
  { code: "AZ", defaultCurrency: "AZN" },
  { code: "BD", defaultCurrency: "BDT" },
  { code: "BH", defaultCurrency: "BHD" },
  { code: "BN", defaultCurrency: "BND" },
  { code: "BT", defaultCurrency: "BTN" },
  { code: "CN", defaultCurrency: "CNY" },
  { code: "GE", defaultCurrency: "GEL" },
  { code: "HK", defaultCurrency: "HKD" },
  { code: "ID", defaultCurrency: "IDR" },
  { code: "IL", defaultCurrency: "ILS" },
  { code: "IN", defaultCurrency: "INR" },
  { code: "IQ", defaultCurrency: "IQD" },
  { code: "IR", defaultCurrency: "IRR" },
  { code: "JO", defaultCurrency: "JOD" },
  { code: "JP", defaultCurrency: "JPY" },
  { code: "KG", defaultCurrency: "KGS" },
  { code: "KH", defaultCurrency: "KHR" },
  { code: "KP", defaultCurrency: "KPW" },
  { code: "KR", defaultCurrency: "KRW" },
  { code: "KW", defaultCurrency: "KWD" },
  { code: "KZ", defaultCurrency: "KZT" },
  { code: "LA", defaultCurrency: "LAK" },
  { code: "LB", defaultCurrency: "LBP" },
  { code: "LK", defaultCurrency: "LKR" },
  { code: "MM", defaultCurrency: "MMK" },
  { code: "MN", defaultCurrency: "MNT" },
  { code: "MO", defaultCurrency: "MOP" },
  { code: "MV", defaultCurrency: "MVR" },
  { code: "MY", defaultCurrency: "MYR" },
  { code: "NP", defaultCurrency: "NPR" },
  { code: "OM", defaultCurrency: "OMR" },
  { code: "PH", defaultCurrency: "PHP" },
  { code: "PK", defaultCurrency: "PKR" },
  { code: "PS", defaultCurrency: "ILS" },
  { code: "QA", defaultCurrency: "QAR" },
  { code: "SA", defaultCurrency: "SAR" },
  { code: "SG", defaultCurrency: "SGD" },
  { code: "SY", defaultCurrency: "SYP" },
  { code: "TH", defaultCurrency: "THB" },
  { code: "TJ", defaultCurrency: "TJS" },
  { code: "TL", defaultCurrency: "USD" },
  { code: "TM", defaultCurrency: "TMT" },
  { code: "TR", defaultCurrency: "TRY" },
  { code: "TW", defaultCurrency: "TWD" },
  { code: "UZ", defaultCurrency: "UZS" },
  { code: "VN", defaultCurrency: "VND" },
  { code: "YE", defaultCurrency: "YER" },
  // Oceanía
  { code: "AS", defaultCurrency: "USD" },
  { code: "AU", defaultCurrency: "AUD" },
  { code: "CK", defaultCurrency: "NZD" },
  { code: "FJ", defaultCurrency: "FJD" },
  { code: "FM", defaultCurrency: "USD" },
  { code: "GU", defaultCurrency: "USD" },
  { code: "KI", defaultCurrency: "AUD" },
  { code: "MH", defaultCurrency: "USD" },
  { code: "MP", defaultCurrency: "USD" },
  { code: "NC", defaultCurrency: "XPF" },
  { code: "NF", defaultCurrency: "AUD" },
  { code: "NR", defaultCurrency: "AUD" },
  { code: "NU", defaultCurrency: "NZD" },
  { code: "NZ", defaultCurrency: "NZD" },
  { code: "PF", defaultCurrency: "XPF" },
  { code: "PG", defaultCurrency: "PGK" },
  { code: "PW", defaultCurrency: "USD" },
  { code: "SB", defaultCurrency: "SBD" },
  { code: "TO", defaultCurrency: "TOP" },
  { code: "TV", defaultCurrency: "AUD" },
  { code: "VU", defaultCurrency: "VUV" },
  { code: "WF", defaultCurrency: "XPF" },
  { code: "WS", defaultCurrency: "WST" },
];

export interface CurrencyRef {
  code: string;
  name: string;
  symbol: string;
  decimals: number;
}

/**
 * Fallback OFFLINE de `useCurrencies()` para el primer arranque sin red —
 * el catálogo real vive en la tabla `currencies` de Supabase (~160 monedas
 * tras el seed mundial). Con símbolo y decimales reales: antes el fallback
 * inventaba `symbol = code` y `decimals = 2`, que rompía CLP (0 decimales)
 * hasta el primer sync.
 */
export const CURRENCIES: CurrencyRef[] = [
  { code: "UYU", name: "Peso uruguayo", symbol: "$", decimals: 2 },
  { code: "ARS", name: "Peso argentino", symbol: "AR$", decimals: 2 },
  { code: "USD", name: "Dólar estadounidense", symbol: "US$", decimals: 2 },
  { code: "BRL", name: "Real brasileño", symbol: "R$", decimals: 2 },
  { code: "MXN", name: "Peso mexicano", symbol: "MX$", decimals: 2 },
  { code: "CLP", name: "Peso chileno", symbol: "CLP$", decimals: 0 },
  { code: "EUR", name: "Euro", symbol: "€", decimals: 2 },
];

/**
 * Nombre localizado de un país vía `Intl.DisplayNames` — reemplaza al viejo
 * `COUNTRY_MESSAGE_KEY` (6 claves a mano en 3 idiomas): con cobertura ISO
 * completa, mantener ~750 strings era el motivo real por el que la lista
 * nunca creció. Cae al código crudo si el runtime no conoce la región
 * (nunca en browsers actuales para códigos ISO válidos).
 */
export function countryDisplayName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/**
 * Nombre localizado de una moneda ISO — con `fallback` (típicamente el
 * `name` del catálogo de Supabase) para códigos que `Intl` no conoce:
 * monedas custom del usuario (`add_currency`), cripto, códigos nuevos.
 */
export function currencyDisplayName(code: string, locale: string, fallback?: string): string {
  try {
    const name = new Intl.DisplayNames([locale], { type: "currency" }).of(code);
    return name && name !== code ? name : (fallback ?? code);
  } catch {
    return fallback ?? code;
  }
}
