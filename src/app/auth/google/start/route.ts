import { NextResponse } from "next/server";
import { env } from "@/env";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/auth/safe-next-path";
import {
  GOOGLE_OAUTH_COOKIE,
  GOOGLE_OAUTH_COOKIE_MAX_AGE,
  GOOGLE_OAUTH_COOKIE_PATH,
  buildGoogleAuthUrl,
  encodeGoogleOAuthCookie,
  randomToken,
} from "@/lib/auth/google-oauth";

/**
 * Arranque del login con Google (botón de A2). Con `GOOGLE_CLIENT_ID` y
 * `GOOGLE_CLIENT_SECRET` es un code flow propio: Google muestra y vuelve a
 * nuestro dominio (`/auth/google/callback`). Sin ellas (previews
 * `*.vercel.app`, self-host sin configurar) cae al `signInWithOAuth` de
 * Supabase de siempre, que vuelve por `/auth/callback`.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const next = safeNextPath(searchParams.get("next"));

  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
    const state = randomToken();
    const nonce = randomToken();
    const response = NextResponse.redirect(buildGoogleAuthUrl({ clientId: env.GOOGLE_CLIENT_ID, origin, state, nonce }));
    response.cookies.set(GOOGLE_OAUTH_COOKIE, encodeGoogleOAuthCookie({ state, nonce, next }), {
      httpOnly: true,
      secure: origin.startsWith("https://"),
      sameSite: "lax",
      path: GOOGLE_OAUTH_COOKIE_PATH,
      maxAge: GOOGLE_OAUTH_COOKIE_MAX_AGE,
    });
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  try {
    const supabase = await createClient();
    // searchParams.set codifica `next`: un `&` o `#` en él no corta el query del callback.
    const redirectTo = new URL("/auth/callback", origin);
    redirectTo.searchParams.set("next", next);
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: redirectTo.toString(), skipBrowserRedirect: true },
    });
    const url = data?.url;
    if (!error && url && /^https?:\/\//i.test(url)) return NextResponse.redirect(url);
  } catch {
    // cae al aviso de abajo
  }
  return NextResponse.redirect(`${origin}/onboarding?error=link_invalido`);
}
