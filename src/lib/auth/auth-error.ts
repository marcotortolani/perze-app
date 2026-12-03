/**
 * UX-08 — traduce un error de Supabase Auth a un tipo estable para mapearlo a
 * i18n. Antes se hacía `toast.error(error.message)`: texto en inglés crudo
 * (p. ej. "email rate limit exceeded") y, en el verify, cualquier error —
 * incluso de red — caía como "código vencido", empujando a pedir otro mail
 * justo cuando el cupo (2 mails/hora) es el recurso escaso.
 */
export type AuthErrorKind = "rateLimit" | "network" | "otpExpired" | "invalidCode" | "generic";

interface AuthErrorLike {
  name?: unknown;
  code?: unknown;
  status?: unknown;
  message?: unknown;
}

const RATE_LIMIT_CODES = new Set(["over_email_send_rate_limit", "over_request_rate_limit", "over_sms_send_rate_limit"]);
const INVALID_CODE_CODES = new Set(["validation_failed", "otp_invalid"]);
// Mensajes que emite `fetch` según el navegador cuando no hay conexión.
const NETWORK_MESSAGE = /failed to fetch|networkerror|network request failed|load failed|fetch failed/i;

function asLike(error: unknown): AuthErrorLike | null {
  return typeof error === "object" && error !== null ? (error as AuthErrorLike) : null;
}

/** Devuelve el tipo de error; lo desconocido es `generic` (nunca el texto crudo). */
export function mapAuthError(error: unknown): AuthErrorKind {
  const e = asLike(error);
  if (!e) return "generic";
  const name = typeof e.name === "string" ? e.name : "";
  const code = typeof e.code === "string" ? e.code : "";
  const status = typeof e.status === "number" ? e.status : undefined;
  const message = typeof e.message === "string" ? e.message : "";

  // La red va primero: un fallo de transporte no dice nada del código ingresado.
  if (name === "AuthRetryableFetchError" || status === 0) return "network";
  if (error instanceof TypeError && NETWORK_MESSAGE.test(message)) return "network";

  if (RATE_LIMIT_CODES.has(code) || status === 429) return "rateLimit";
  if (code === "otp_expired") return "otpExpired";
  if (INVALID_CODE_CODES.has(code)) return "invalidCode";
  // GoTrue responde 403 "Token has expired or is invalid" sin `code` en versiones viejas.
  if (!code && status === 403 && /invalid/i.test(message)) return "invalidCode";
  return "generic";
}

/** Clave i18n (namespace `onboarding`) del mensaje para cada tipo. */
export const AUTH_ERROR_MESSAGE_KEY = {
  rateLimit: "onboarding.authError.rateLimit",
  network: "onboarding.authError.network",
  otpExpired: "onboarding.authError.otpExpired",
  invalidCode: "onboarding.authError.invalidCode",
  generic: "onboarding.authError.generic",
} as const satisfies Record<AuthErrorKind, string>;
