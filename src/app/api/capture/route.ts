import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { env } from "@/env";
import { supabasePublishableKey } from "@/lib/supabase/keys";
import type { Database } from "@/lib/supabase/database.types";

/**
 * #088 — Captura externa con token personal (atajo de iOS, script, MCP).
 * Crea un **borrador** (`status = 'draft'`) que el usuario confirma en la
 * bandeja "Por revisar". Solo escribe: el token no lee datos.
 *
 * No hay sesión ni service role: la ruta llama la RPC `capture_draft` con
 * la clave publicable (rol `anon`). La RPC hashea el token, valida que no
 * esté revocado y que el dueño siga en el hogar, aplica el rate limit (30
 * por minuto por token), elige o valida la cuenta del hogar del token e
 * inserta el borrador (`supabase/migrations/20261219090000_capture_draft.sql`).
 * El token es el mismo del atajo de Wallet (#089, `capture_tokens`): se crea
 * y se revoca en Más › Atajo de Apple Pay.
 * Acá solo se valida la forma del pedido y se traduce el resultado a HTTP.
 *
 * Sin `date`, se usa el día UTC del servidor: no conocemos el huso del
 * cliente, y el atajo lo manda siempre.
 */
const NO_STORE_HEADERS = { "Cache-Control": "no-store" };
const TOKEN_PATTERN = /^perze_[0-9a-f]{64}$/;

const bodySchema = z.object({
  amount: z.number().positive().finite(),
  currency: z.string().regex(/^[A-Z0-9]{2,10}$/, "MONEDA_INVALIDA"),
  merchant: z.string().trim().min(1).max(120),
  // Fecha de calendario real: `2026-02-30` es 400 acá y no un error de cast en la RPC.
  date: z.iso.date("FECHA_INVALIDA").optional(),
  account_id: z.uuid().optional(),
  source: z.enum(["shortcut", "mcp"]).optional(),
});

type CaptureResult = { ok: true; id: string } | { error: "unauthorized" | "forbidden" | "rate_limited" } | { error: "invalid"; field: string };

function unauthenticated() {
  return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401, headers: { ...NO_STORE_HEADERS, "WWW-Authenticate": "Bearer" } });
}

export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token || !TOKEN_PATTERN.test(token)) return unauthenticated();

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "PARAMS_INVALIDOS" }, { status: 400, headers: NO_STORE_HEADERS });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "PARAMS_INVALIDOS", issues: parsed.error.issues }, { status: 400, headers: NO_STORE_HEADERS });
  }
  const body = parsed.data;

  const supabase = createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, supabasePublishableKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.rpc("capture_draft", {
    p_token: token,
    p_amount: body.amount,
    p_currency: body.currency,
    p_merchant: body.merchant,
    p_date: body.date ?? new Date().toISOString().slice(0, 10),
    // Sin cuenta, la RPC elige la última usada en esa moneda (default NULL).
    ...(body.account_id ? { p_account_id: body.account_id } : {}),
    p_source: body.source ?? "shortcut",
  });
  if (error || !data) {
    console.error("[capture] capture_draft falló:", error?.code ?? "sin código");
    return NextResponse.json({ error: "INTERNAL_ERROR" }, { status: 500, headers: NO_STORE_HEADERS });
  }

  const result = data as CaptureResult;
  if ("ok" in result) return NextResponse.json({ id: result.id }, { status: 201, headers: NO_STORE_HEADERS });
  switch (result.error) {
    case "unauthorized":
      return unauthenticated();
    case "forbidden":
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403, headers: NO_STORE_HEADERS });
    case "rate_limited":
      return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429, headers: { ...NO_STORE_HEADERS, "Retry-After": "60" } });
    case "invalid":
      return NextResponse.json({ error: "INVALID", field: result.field }, { status: 422, headers: NO_STORE_HEADERS });
  }
  console.error("[capture] respuesta inesperada de capture_draft");
  return NextResponse.json({ error: "INTERNAL_ERROR" }, { status: 500, headers: NO_STORE_HEADERS });
}
