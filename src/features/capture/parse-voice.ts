export type VoiceCaptureKind = "expense" | "income" | "transfer";

/** Resultado de interpretar una frase de voz — todo se muestra editable antes de confirmar. */
export interface ParsedVoiceCapture {
  amountExpression: string | null;
  payeeName: string | null;
  kind: VoiceCaptureKind | null;
  /** `null` = no se mencionó ninguna moneda reconocible — el monto queda en la moneda de la cuenta, como siempre. Nunca adivina entre monedas ambiguas (ver `detectCurrency`). */
  currencyCode: string | null;
}

// D33 — la lista original solo cubría 1ª persona singular ("gasté",
// "cobré"): "ingresaron 2500 dólares de sueldo" (3ª persona plural, el
// caso real reportado) no matcheaba nada y el kind quedaba `null`, así que
// el toggle gasto/ingreso nunca cambiaba. Suma las conjugaciones más
// comunes en las que alguien narra un movimiento propio, sin intentar ser
// un parser gramatical completo.
const EXPENSE_VERBS = ["gasté", "gaste", "gastó", "gasto", "gastaron", "pagué", "pague", "pagó", "pago", "pagaron", "compré", "compre", "compró", "compraron"];
const INCOME_VERBS = [
  "cobré",
  "cobre",
  "cobró",
  "cobraron",
  "recibí",
  "recibi",
  "recibió",
  "recibieron",
  "ingresé",
  "ingrese",
  "ingresó",
  "ingresaron",
  "entró",
  "entraron",
  "me pagaron",
  "me depositaron",
  "me depositó",
  "depositaron",
];
const TRANSFER_VERBS = ["transferí", "transferi", "transferió", "transfirieron", "moví", "movi", "movió", "movieron", "pasé de", "pase de", "pasó de"];

function detectKind(normalized: string): VoiceCaptureKind | null {
  if (TRANSFER_VERBS.some((v) => normalized.includes(v))) return "transfer";
  if (INCOME_VERBS.some((v) => normalized.includes(v))) return "income";
  if (EXPENSE_VERBS.some((v) => normalized.includes(v))) return "expense";
  return null;
}

/**
 * Solo las monedas sin ambigüedad razonable en español rioplatense —
 * "pesos" a secas se queda afuera de esta lista a propósito: puede ser
 * UYU, ARS, MXN o CLP según quién hable. `detectCurrency` recién resuelve
 * ese caso más abajo, usando la moneda base del household como
 * desambiguador — ahí sí es inambiguo, porque es la moneda del propio
 * usuario, no una adivinanza entre países. Ordenado de más a menos
 * específico para que "pesos uruguayos" no caiga en un match genérico
 * antes de tiempo.
 */
const CURRENCY_WORDS: Array<{ words: string[]; code: string }> = [
  { words: ["pesos uruguayos", "peso uruguayo"], code: "UYU" },
  { words: ["pesos argentinos", "peso argentino"], code: "ARS" },
  { words: ["pesos mexicanos", "peso mexicano"], code: "MXN" },
  { words: ["pesos chilenos", "peso chileno"], code: "CLP" },
  { words: ["dólares", "dolares", "dólar", "dolar", "usd"], code: "USD" },
  { words: ["euros", "euro", "eur"], code: "EUR" },
  { words: ["reales", "real brasileño", "brl"], code: "BRL" },
];

/** Monedas para las que "pesos" a secas (sin calificar de qué país) es un nombre válido. */
const BARE_PESO_CURRENCIES = new Set(["UYU", "ARS", "MXN", "CLP"]);

/**
 * `localCurrencyCode` es la moneda base del household de quien dicta — no
 * una adivinanza entre países, es la moneda de esa persona. Si dice
 * "pesos" sin calificar y esa moneda base es alguna de las de peso
 * latinoamericanas, es ESA la que quiso decir: nadie narra su propio gasto
 * calificando de qué país es su moneda. Solo aplica si `localCurrencyCode`
 * es efectivamente una moneda de "peso" — si el household usa dólares y
 * alguien dice "pesos" (mencionando otra moneda sin calificar), seguimos
 * sin adivinar.
 */
function detectCurrency(normalized: string, localCurrencyCode: string | null): string | null {
  for (const { words, code } of CURRENCY_WORDS) {
    if (words.some((w) => normalized.includes(w))) return code;
  }
  if (localCurrencyCode && BARE_PESO_CURRENCIES.has(localCurrencyCode) && /\bpesos?\b/.test(normalized)) {
    return localCurrencyCode;
  }
  return null;
}

/**
 * Parser mínimo de español rioplatense para C9: "gasté mil doscientos en
 * el súper", "pagué 450 de nafta", "ingresaron 2500 dólares de sueldo". No
 * pretende ser un NLP completo — todo lo interpretado queda en campos
 * editables antes de confirmar, así que un acierto parcial nunca bloquea
 * la carga.
 */
export function parseVoiceCapture(transcript: string, localCurrencyCode: string | null = null): ParsedVoiceCapture {
  const normalized = transcript.toLowerCase().trim();

  const numberMatch = normalized.match(/(\d+(?:[.,]\d+)?)/);
  const amountExpression = numberMatch ? (numberMatch[1] ?? null) : null;

  const enMatch = normalized.match(/\b(?:en|de)\s+(?:el|la|los|las)?\s*([a-záéíóúñ0-9\s]+)$/i);
  const payeeName = enMatch ? (enMatch[1]?.trim().replace(/\s+/g, " ") ?? null) : null;

  const kind = detectKind(normalized);
  const currencyCode = detectCurrency(normalized, localCurrencyCode);

  return { amountExpression, payeeName, kind, currencyCode };
}

function normalizeForMatch(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

export interface VoiceCategoryMatch {
  categoryId: string;
  categoryName: string;
}

/**
 * Matchea el texto capturado después de "en"/"de" contra el nombre de una
 * categoría del household — substring simple, sin acentos ni mayúsculas,
 * en cualquiera de los dos sentidos ("transporte" ⊂ "Transporte", pero
 * también sirve si el nombre de la categoría es más específico que lo
 * dicho). No es fuzzy-matching real: si no hay coincidencia clara, no
 * matchea nada — la categoría se elige a mano en el paso siguiente, nunca
 * bloquea la carga.
 */
export function matchVoiceCategory(text: string | null, categories: readonly { id: string; name: string }[]): VoiceCategoryMatch | null {
  if (!text) return null;
  const needle = normalizeForMatch(text);
  if (!needle) return null;
  for (const category of categories) {
    const hay = normalizeForMatch(category.name);
    if (hay && (needle.includes(hay) || hay.includes(needle))) {
      return { categoryId: category.id, categoryName: category.name };
    }
  }
  return null;
}

export interface VoiceTagMatch {
  tagId: string;
  tagName: string;
}

/**
 * A diferencia de la categoría (una sola, `matchVoiceCategory`), los tags
 * no son mutuamente excluyentes — un movimiento puede llevar varios. Se
 * busca en la FRASE COMPLETA, no solo en lo que sigue a "en"/"de": un tag
 * como "reembolsable" puede mencionarse en cualquier parte ("gasté 500 en
 * el súper, es reembolsable"), no necesariamente donde cae el comercio.
 */
export function matchVoiceTags(transcript: string, tags: readonly { id: string; name: string }[]): VoiceTagMatch[] {
  const hay = normalizeForMatch(transcript);
  if (!hay) return [];
  const matches: VoiceTagMatch[] = [];
  for (const tag of tags) {
    const needle = normalizeForMatch(tag.name);
    if (needle && hay.includes(needle)) matches.push({ tagId: tag.id, tagName: tag.name });
  }
  return matches;
}

/** Un gasto dentro de una frase con varios ("café 3.500 y nafta 20 mil con la Visa"). Todo queda editable antes de guardar. */
export interface ParsedVoiceExpense {
  /** El tramo de la frase del que sale este gasto, tal como se dictó. */
  text: string;
  /** Monto sin separador de miles ("3.500" → "3500", "20 mil" → "20000"); un decimal ("3,5") queda tal cual. */
  amountExpression: string;
  payeeName: string | null;
  /** Cuenta nombrada en el tramo ("con la Visa"), o la única cuenta nombrada en toda la frase. `null` = la cuenta por defecto de la captura. */
  accountId: string | null;
  currencyCode: string | null;
}

/**
 * #085 — conectores que separan un gasto del siguiente en ES/EN/PT. La coma
 * solo separa seguida de un espacio: "3,5" es un decimal, no dos gastos.
 */
const EXPENSE_SEPARATOR = /\s*[,;]\s+|\s+(?:y|e|and|plus|después|despues|luego|también|tambien|then|also|depois|também|tambem)\s+/;

/** Verbos de gasto en EN/PT que se sacan del tramo para dejar el comercio — `EXPENSE_VERBS` sigue siendo la lista de `detectKind`. */
const SEGMENT_FILLER_WORDS = [...EXPENSE_VERBS, "spent", "paid", "bought", "gastei", "paguei", "comprei", "i", "yo", "eu", "me"];
const SEGMENT_CURRENCY_WORDS = [...CURRENCY_WORDS.flatMap((c) => c.words), "reais", "pesos", "peso", "dollars", "dollar", "euros"];

/** "20 mil" / "1,5 mil" / "20k" / "20 thousand" → "20000" / "1500"; "3.500" / "3,500" → "3500"; "3,5" queda "3,5". Solo strings, nunca `Number()` sobre un monto. */
function normalizeSpokenAmount(digits: string, multiplier: string | undefined): string {
  if (multiplier) {
    const [intPart = "0", frac = ""] = digits.split(/[.,]/);
    if (frac.length > 3) return digits;
    const joined = `${intPart}${frac.padEnd(3, "0")}`.replace(/^0+(?=\d)/, "");
    return joined;
  }
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(digits)) return digits.replace(/[.,]/g, "");
  return digits;
}

const AMOUNT_IN_SEGMENT = /(\d+(?:[.,]\d+)*)(?:\s*(mil|thousand|k)\b)?/;

const ACCOUNT_ARTICLES = "(?:(?:la|el|mi|my|the|a|o|meu|minha|tarjeta|cartão|cartao|card|cuenta|conta)\\s+){0,2}";
const ACCOUNT_PREPOSITION = new RegExp(`\\b(?:con|with|com|using|via)\\s+(${ACCOUNT_ARTICLES})([a-z0-9áéíóúñãõâêôç]+)`, "i");
const GENERIC_ACCOUNT_WORDS = new Set(["cuenta", "caja", "ahorro", "ahorros", "tarjeta", "debito", "credito", "card", "account", "conta", "cartao", "credit", "debit", "de", "del", "da", "do"]);

function matchSegmentAccount(segment: string, accounts: readonly { id: string; name: string }[]): { accountId: string; matched: string } | null {
  // Nombre completo dicho en cualquier parte ("con Brou Débito"): el más largo primero, para que "Visa Oro" gane sobre "Visa".
  const byLength = [...accounts].sort((a, b) => b.name.length - a.name.length);
  for (const account of byLength) {
    const name = account.name.toLowerCase().trim();
    if (!name) continue;
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const full = segment.match(new RegExp(`(?:\\b(?:con|with|com|using|via)\\s+${ACCOUNT_ARTICLES})?(?<![a-z0-9áéíóúñ])${escaped}(?![a-z0-9áéíóúñ])`));
    if (full) return { accountId: account.id, matched: full[0] };
  }
  // "con la Visa" → cuenta "Visa Itaú": una palabra distintiva del nombre después de "con/with/com".
  const prep = segment.match(ACCOUNT_PREPOSITION);
  if (!prep) return null;
  const word = normalizeForMatch(prep[2] ?? "");
  for (const account of byLength) {
    const tokens = normalizeForMatch(account.name)
      .split(/\s+/)
      .filter((tk) => tk.length >= 3 && !GENERIC_ACCOUNT_WORDS.has(tk));
    if (tokens.includes(word)) return { accountId: account.id, matched: prep[0] };
  }
  return null;
}

function stripWords(text: string, words: readonly string[]): string {
  let out = ` ${text} `;
  for (const w of [...words].sort((a, b) => b.length - a.length)) {
    out = out.split(` ${w} `).join(" ");
  }
  return out.replace(/\s+/g, " ").trim();
}

function segmentPayee(rest: string): string | null {
  const prep = rest.match(/(?:^|\s)(?:en|de|on|for|at|em|no|na)\s+(?:(?:el|la|los|las|un|una|the|a|an|o|um|uma)\s+)?(.+)$/);
  const raw = prep ? (prep[1] ?? "") : rest.replace(/^(?:(?:el|la|los|las|un|una|the|a|an|o|um|uma|de|en)\s+)+/, "");
  const cleaned = raw.replace(/[.,;:!?]+/g, " ").replace(/\s+/g, " ").trim();
  return cleaned || null;
}

/**
 * #085 — "gasté 3.500 en un café y 20 mil de nafta con la Visa" → dos gastos.
 * Parte la frase por los conectores de `EXPENSE_SEPARATOR`; un tramo sin monto
 * ("…de nafta y peaje") se pega al anterior, así una frase con un solo monto
 * sigue siendo UN gasto y la captura se comporta como siempre. Devuelve la
 * lista solo cuando hay dos o más gastos de verdad; con uno o ninguno
 * devuelve `[]` y el que llama sigue con `parseVoiceCapture`. Un ingreso o
 * una transferencia dictados tampoco se parten: "varios gastos" es solo eso.
 *
 * La cuenta se reconoce por su nombre ("con la Visa"); si la frase nombra una
 * sola cuenta, vale para todos los gastos ("café 3.500 y nafta 20 mil con la
 * Visa" son los dos con la Visa). Sin IA: reglas, y todo queda editable.
 */
export function parseVoiceExpenses(
  transcript: string,
  accounts: readonly { id: string; name: string }[],
  localCurrencyCode: string | null = null
): ParsedVoiceExpense[] {
  const normalized = transcript.toLowerCase().trim();
  const kind = detectKind(normalized);
  if (kind === "income" || kind === "transfer") return [];

  const segments: string[] = [];
  for (const piece of normalized.split(EXPENSE_SEPARATOR)) {
    const part = piece.trim();
    if (!part) continue;
    if (!/\d/.test(part) && segments.length > 0) segments[segments.length - 1] += ` ${part}`;
    else segments.push(part);
  }
  // Un primer tramo sin monto ("café, 3.500…") se pega al siguiente.
  if (segments.length > 1 && !/\d/.test(segments[0]!)) segments.splice(0, 2, `${segments[0]} ${segments[1]}`);
  if (segments.filter((s) => /\d/.test(s)).length < 2) return [];

  const parsed = segments.map((segment) => {
    const account = matchSegmentAccount(segment, accounts);
    let rest = account?.matched ? segment.replace(account.matched, " ") : segment;
    const amount = rest.match(AMOUNT_IN_SEGMENT);
    const amountExpression = amount ? normalizeSpokenAmount(amount[1]!, amount[2]) : "";
    if (amount) rest = rest.replace(amount[0], " ");
    rest = stripWords(rest, [...SEGMENT_FILLER_WORDS, ...SEGMENT_CURRENCY_WORDS]);
    return {
      text: segment,
      amountExpression,
      payeeName: segmentPayee(rest),
      accountId: account?.accountId ?? null,
      currencyCode: detectCurrency(segment, localCurrencyCode),
    };
  });

  const named = new Set(parsed.map((p) => p.accountId).filter((id): id is string => id !== null));
  if (named.size === 1) {
    const [only] = named;
    for (const p of parsed) p.accountId ??= only ?? null;
  }
  return parsed;
}
