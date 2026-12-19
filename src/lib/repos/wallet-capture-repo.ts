import { createClient } from "../supabase/client";

/** Token de captura activo del usuario actual en un hogar. Nunca incluye el token: solo se guarda el hash. */
export interface ActiveCaptureToken {
  id: string;
  defaultAccountId: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface WalletCardMapping {
  id: string;
  cardName: string;
  accountId: string;
}

async function currentUserId(supabase: ReturnType<typeof createClient>): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const userId = data.session?.user.id;
  if (!userId) throw new Error("Sin sesión");
  return userId;
}

/**
 * #089 — atajo de iOS: token personal + mapeo tarjeta de Wallet → cuenta.
 * Online-only, directo a Supabase (como `push-subscriptions-repo`): un token
 * se muestra una vez y no tiene sentido encolarlo en el outbox.
 */
export const walletCaptureRepo = {
  /** Devuelve el token en claro, una sola vez. Revoca el anterior del mismo (perfil, hogar). */
  async createCaptureToken(householdId: string, defaultAccountId: string): Promise<string> {
    const supabase = createClient();
    const { data, error } = await supabase.rpc("create_capture_token", { p_household_id: householdId, p_default_account_id: defaultAccountId });
    if (error) throw error;
    return data;
  },

  async revokeCaptureToken(householdId: string): Promise<void> {
    const supabase = createClient();
    const { error } = await supabase.rpc("revoke_capture_token", { p_household_id: householdId });
    if (error) throw error;
  },

  async getActiveCaptureToken(householdId: string): Promise<ActiveCaptureToken | null> {
    const supabase = createClient();
    const userId = await currentUserId(supabase);
    const { data, error } = await supabase
      .from("capture_tokens")
      .select("id, default_account_id, created_at, last_used_at")
      .eq("profile_id", userId)
      .eq("household_id", householdId)
      .is("revoked_at", null)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return { id: data.id, defaultAccountId: data.default_account_id, createdAt: data.created_at, lastUsedAt: data.last_used_at };
  },

  async listWalletCards(householdId: string): Promise<WalletCardMapping[]> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("wallet_card_accounts")
      .select("id, card_name, account_id")
      .eq("household_id", householdId)
      .order("created_at", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((r) => ({ id: r.id, cardName: r.card_name, accountId: r.account_id }));
  },

  async addWalletCard(householdId: string, cardName: string, accountId: string): Promise<void> {
    const supabase = createClient();
    const userId = await currentUserId(supabase);
    const { error } = await supabase
      .from("wallet_card_accounts")
      .insert({ household_id: householdId, card_name: cardName.trim(), account_id: accountId, created_by: userId });
    if (error) throw error;
  },

  async removeWalletCard(id: string): Promise<void> {
    const supabase = createClient();
    const { error } = await supabase.from("wallet_card_accounts").delete().eq("id", id);
    if (error) throw error;
  },
};
