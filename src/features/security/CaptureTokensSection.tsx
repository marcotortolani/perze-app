"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button, Icon, Input } from "@/design-system";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { isDemoModeActive } from "@/lib/demo/demo-mode";
import { createClient } from "@/lib/supabase/client";

/**
 * #088 — Tokens de captura: el atajo de iOS, un script o el MCP crean
 * borradores con `POST /api/capture`. Crear, nombrar y revocar. El token en
 * claro solo se ve una vez, al crearlo: la base guarda su hash
 * (`20261212090000_capture_tokens.sql`). Cada usuario ve solo sus tokens
 * del hogar actual (RLS).
 */
type TokenRow = { id: string; name: string; token_prefix: string; created_at: string; last_used_at: string | null };

const tokensKey = (householdId: string | undefined) => ["capture-tokens", householdId] as const;

export function CaptureTokensSection() {
  const t = useTranslations("securityPage.captureTokens");
  const queryClient = useQueryClient();
  const { data: household } = useCurrentHousehold();
  const householdId = household?.id;
  const [demo] = useState(isDemoModeActive);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null);

  const tokens = useQuery({
    queryKey: tokensKey(householdId),
    enabled: !!householdId && !demo,
    queryFn: async (): Promise<TokenRow[]> => {
      const { data, error } = await createClient()
        .from("capture_tokens")
        .select("id, name, token_prefix, created_at, last_used_at")
        .eq("household_id", householdId!)
        .is("revoked_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const create = useMutation({
    mutationFn: async (tokenName: string) => {
      const { data, error } = await createClient().rpc("create_capture_token", { p_household_id: householdId!, p_name: tokenName });
      if (error || !data?.[0]) throw error ?? new Error("create_capture_token sin resultado");
      return data[0].token;
    },
    onSuccess: (token) => {
      setCreated(token);
      setName("");
      void queryClient.invalidateQueries({ queryKey: tokensKey(householdId) });
    },
    onError: () => toast.error(t("createError")),
  });

  const revoke = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await createClient().rpc("revoke_capture_token", { p_id: id });
      if (error) throw error;
    },
    onSuccess: () => {
      setConfirmRevoke(null);
      toast(t("revoked"));
      void queryClient.invalidateQueries({ queryKey: tokensKey(householdId) });
    },
    onError: () => toast.error(t("revokeError")),
  });

  const copy = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created);
      toast(t("copied"));
    } catch {
      toast.error(t("copyError"));
    }
  };

  const trimmed = name.trim();

  return (
    <section aria-labelledby="capture-tokens-title" style={{ display: "flex", flexDirection: "column", gap: 12, padding: "12px 4px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        <Icon name="key" size={20} color="var(--text-secondary)" />
        <div style={{ flex: 1 }}>
          <h2 id="capture-tokens-title" style={{ margin: 0, fontSize: 16, fontWeight: 400, color: "var(--text-primary)" }}>
            {t("title")}
          </h2>
          <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>{t("description")}</div>
        </div>
      </div>

      {/* El cuerpo se alinea con el texto del encabezado: ícono 20 + gap 16. */}
      {demo ? (
        <p style={{ margin: 0, paddingLeft: 36, fontSize: 13, color: "var(--text-secondary)" }}>{t("demoUnavailable")}</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingLeft: 36 }}>
          {created ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <Input label={t("newTokenLabel")} value={created} readOnly hint={t("newTokenHint")} spellCheck={false} />
              <div style={{ display: "flex", gap: 8 }}>
                <Button variant="secondary" size="sm" onClick={copy}>
                  {t("copy")}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => {
                    // El token en claro no queda ni en el estado ni en la caché de la mutación.
                    setCreated(null);
                    create.reset();
                  }}>
                  {t("done")}
                </Button>
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <Input label={t("nameLabel")} placeholder={t("namePlaceholder")} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
              <Button variant="secondary" size="sm" icon="plus" disabled={!trimmed || !householdId || create.isPending} onClick={() => create.mutate(trimmed)}>
                {t("create")}
              </Button>
            </div>
          )}

          {tokens.isError ? <p style={{ margin: 0, fontSize: 13, color: "var(--critical)" }}>{t("loadError")}</p> : null}

          {tokens.data?.length ? (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
              {tokens.data.map((token) => (
                <li key={token.id} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 15, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis" }}>{token.name}</div>
                    <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                      {`${token.token_prefix}… · `}
                      {token.last_used_at ? t("lastUsed", { date: new Date(token.last_used_at) }) : t("neverUsed")}
                    </div>
                  </div>
                  <div>
                    <Button
                      variant="danger"
                      size="sm"
                      fullWidth={false}
                      disabled={revoke.isPending}
                      onClick={() => (confirmRevoke === token.id ? revoke.mutate(token.id) : setConfirmRevoke(token.id))}
                    >
                      {confirmRevoke === token.id ? t("confirmRevoke") : t("revoke")}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : tokens.isSuccess ? (
            <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>{t("empty")}</p>
          ) : null}
        </div>
      )}
    </section>
  );
}
