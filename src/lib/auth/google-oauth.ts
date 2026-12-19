import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Login con Google sobre el dominio propio (code flow + `signInWithIdToken`),
 * mismo enfoque que inmoboost. Solo servidor. La cookie lleva lo que el
 * callback necesita para confiar en la respuesta: el `state` enviado, el
 * nonce crudo (Google recibe su SHA-256, Supabase el valor crudo) y el
 * `next` ya validado. Sin dependencia de `@/env` para poder testearlo suelto.
 */

export const GOOGLE_OAUTH_COOKIE = "perze_google_oauth";
export const GOOGLE_OAUTH_COOKIE_PATH = "/auth/google";
export const GOOGLE_OAUTH_COOKIE_MAX_AGE = 600;

export interface GoogleOAuthCookie {
  state: string;
  nonce: string;
  next: string;
}

/** 32 bytes aleatorios, base64url. */
export function randomToken(): string {
  return randomBytes(32).toString("base64url");
}

export function googleRedirectUri(origin: string): string {
  return `${origin}/auth/google/callback`;
}

export function buildGoogleAuthUrl(input: { clientId: string; origin: string; state: string; nonce: string }): string {
  const params = new URLSearchParams({
    client_id: input.clientId,
    redirect_uri: googleRedirectUri(input.origin),
    response_type: "code",
    scope: "openid email profile",
    state: input.state,
    nonce: createHash("sha256").update(input.nonce).digest("hex"),
    prompt: "select_account",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export function encodeGoogleOAuthCookie(value: GoogleOAuthCookie): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

export function decodeGoogleOAuthCookie(raw: string | null | undefined): GoogleOAuthCookie | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (typeof parsed !== "object" || parsed === null) return null;
    const { state, nonce, next } = parsed as Record<string, unknown>;
    if (typeof state !== "string" || typeof nonce !== "string" || typeof next !== "string" || !state || !nonce) return null;
    return { state, nonce, next };
  } catch {
    return null;
  }
}

/** Comparación en tiempo constante. */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
