import { NextResponse } from "next/server";
import { env } from "@/env";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/auth/safe-next-path";
import {
  GOOGLE_OAUTH_COOKIE,
  GOOGLE_OAUTH_COOKIE_PATH,
  decodeGoogleOAuthCookie,
  googleRedirectUri,
  safeEqual,
} from "@/lib/auth/google-oauth";

/**
 * Destino de Google cuando el login arrancó en nuestro dominio
 * (`/auth/google/start` con `GOOGLE_CLIENT_ID`/`SECRET`). Chequea `state`
 * contra la cookie httpOnly, canjea el `code` por un `id_token` y abre la
 * sesión con `signInWithIdToken` (+ nonce crudo). `next` sale solo de la
 * cookie y se revalida. Nunca se loguean cuerpos del proveedor ni secretos.
 */

const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
// Un endpoint de Google colgado tiene que terminar en el aviso, no en una pantalla colgada.
const TOKEN_TIMEOUT_MS = 10_000;

function finish(origin: string, path: string, keepCookie = false): NextResponse {
  const response = NextResponse.redirect(`${origin}${path}`);
  response.headers.set("Cache-Control", "no-store");
  if (!keepCookie) response.cookies.set(GOOGLE_OAUTH_COOKIE, "", { path: GOOGLE_OAUTH_COOKIE_PATH, maxAge: 0 });
  return response;
}

function failure(origin: string, keepCookie = false): NextResponse {
  return finish(origin, "/onboarding?error=link_invalido", keepCookie);
}

function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return null;
}

async function exchangeCode(code: string, origin: string, google: { clientId: string; clientSecret: string }): Promise<string | null> {
  try {
    const response = await fetch(TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: google.clientId,
        client_secret: google.clientSecret,
        redirect_uri: googleRedirectUri(origin),
        grant_type: "authorization_code",
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
    });
    if (!response.ok) {
      // Solo el status: un 400 suele ser un redirect URI sin registrar en Google Cloud o un secreto rotado.
      console.warn("[auth/google] token exchange failed", response.status);
      return null;
    }
    const body: unknown = await response.json();
    const idToken = typeof body === "object" && body !== null ? (body as { id_token?: unknown }).id_token : null;
    return typeof idToken === "string" && idToken ? idToken : null;
  } catch (error) {
    console.warn("[auth/google] token exchange error", error instanceof Error ? error.name : "unknown");
    return null;
  }
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return failure(origin);
  const google = { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET };

  const stored = decodeGoogleOAuthCookie(readCookie(request, GOOGLE_OAUTH_COOKIE));
  if (!stored) return failure(origin);

  const state = searchParams.get("state");
  // Un state ajeno no prueba nada sobre la cookie: puede ser de otro intento en curso, no se la borra.
  if (!state || !safeEqual(state, stored.state)) return failure(origin, true);
  if (searchParams.get("error")) return failure(origin);

  const code = searchParams.get("code");
  if (!code) return failure(origin);

  const idToken = await exchangeCode(code, origin, google);
  if (!idToken) return failure(origin);

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithIdToken({ provider: "google", token: idToken, nonce: stored.nonce });
    if (error) return failure(origin);
  } catch {
    return failure(origin);
  }
  return finish(origin, safeNextPath(stored.next));
}
