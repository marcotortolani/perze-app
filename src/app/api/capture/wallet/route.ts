import { NextResponse } from "next/server";
import { z } from "zod";
import { normalizeWalletAmount } from "@/lib/capture/normalize-wallet-amount";
import { createClient } from "@/lib/supabase/server";

/**
 * S5 — endpoint que llama la automatización de Atajos (Wallet → "Obtener
 * contenido de URL"). Sin sesión de Supabase: se autentica con el token
 * personal (`Authorization: Bearer`), que la RPC `capture_wallet_expense`
 * (SECURITY DEFINER) valida contra su hash. Cliente con la publishable key,
 * nunca la secret. El token jamás se loguea ni se devuelve.
 */
const bodySchema = z.object({
  merchant: z.string().min(1).max(200),
  amount: z.union([z.string(), z.number()]),
  card: z.string().max(100).optional(),
  date: z.iso.datetime({ offset: true }).optional(),
});

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: NO_STORE_HEADERS });
}

function bearerToken(request: Request): string | null {
  const match = /^Bearer +(\S+)$/i.exec(request.headers.get("authorization") ?? "");
  return match?.[1] ?? null;
}

function jsonNumberAmount(amount: number): string | null {
  const text = String(amount);
  return amount > 0 && /^[0-9]+(\.[0-9]+)?$/.test(text) ? text : null;
}

export async function POST(request: Request) {
  const token = bearerToken(request);
  if (!token) return jsonError("UNAUTHENTICATED", 401);

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError("INVALID_JSON", 400);
  }
  const parsed = bodySchema.safeParse(rawBody);
  if (!parsed.success) return jsonError("PARAMS_INVALIDOS", 400);

  const { merchant, amount, card, date } = parsed.data;
  // A JSON number already has unambiguous decimal semantics: it never goes
  // through the thousands-separator heuristic meant for Wallet's text.
  const normalized = typeof amount === "number" ? jsonNumberAmount(amount) : normalizeWalletAmount(amount);
  if (!normalized) return jsonError("INVALID_AMOUNT", 422);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("capture_wallet_expense", {
    p_token: token,
    p_merchant: merchant,
    p_amount: normalized,
    p_card: card ?? "",
    p_occurred_at: date ?? new Date().toISOString(),
  });

  if (error) {
    if (error.code === "28000") return jsonError("UNAUTHENTICATED", 401);
    if (error.code === "22023") return jsonError("INVALID_AMOUNT", 422);
    if (error.code === "P0002") return jsonError("NO_ACCOUNT", 409);
    // Solo el código: un mensaje upstream podría repetir el token.
    console.error("capture_wallet_expense failed", { code: error.code });
    return jsonError("INTERNAL_ERROR", 500);
  }

  return NextResponse.json({ id: data }, { status: 201, headers: NO_STORE_HEADERS });
}
