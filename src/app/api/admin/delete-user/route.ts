import { NextResponse } from "next/server";
import { z } from "zod";
import { env } from "@/env";
import { createClient } from "@/lib/supabase/server";

/**
 * Único caller de la Edge Function `delete-user` — patrón calcado de
 * `notify-app-update/route.ts`: corre con la sesión del operador, nunca
 * con `service_role` (`CLAUDE.md`); se reenvía el access token y es la
 * RPC del otro lado la que decide de verdad si puede (`is_app_admin` +
 * todas las guardas). El 403 de acá es solo para no intentar el fetch si
 * obviamente no corresponde.
 */
const bodySchema = z.object({
  profileId: z.uuid(),
});

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function jsonError(error: string, status: number, message?: string) {
  return NextResponse.json({ error, ...(message ? { message } : {}) }, { status, headers: NO_STORE_HEADERS });
}

export async function POST(request: Request) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return jsonError("UNAUTHENTICATED", 401);

  const { data: profile, error: profileError } = await supabase.from("profiles").select("is_app_admin").eq("id", user.id).maybeSingle();
  if (profileError) return jsonError("INTERNAL_ERROR", 500);
  if (!profile?.is_app_admin) return jsonError("FORBIDDEN", 403);

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError("INVALID_JSON", 400);
  }
  const parsed = bodySchema.safeParse(rawBody);
  if (!parsed.success) return jsonError("PARAMS_INVALIDOS", 400);

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return jsonError("UNAUTHENTICATED", 401);

  const res = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/delete-user`, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ targetId: parsed.data.profileId }),
  });

  if (!res.ok) {
    // La Edge Function reenvía los mensajes humanos de las guardas de la
    // RPC (403/400) — se propagan tal cual para que el panel pueda
    // mostrarlos; el resto queda opaco.
    const detail = (await res.json().catch(() => null)) as { message?: string } | null;
    if (res.status === 403 || res.status === 400) return jsonError("DELETE_REJECTED", res.status, detail?.message);
    return jsonError("DELETE_FAILED", 502);
  }

  return NextResponse.json({ deleted: true }, { status: 200, headers: NO_STORE_HEADERS });
}
