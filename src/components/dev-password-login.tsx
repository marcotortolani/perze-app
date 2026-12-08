"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { Button, Input } from "@/design-system";
import { createClient } from "@/lib/supabase/client";
import { withAuthPassthrough } from "@/lib/supabase/demo-fetch";
import { AUTH_ERROR_MESSAGE_KEY, mapAuthError } from "@/lib/auth/auth-error";
import { resolveOnboardingDestination } from "@/lib/onboarding/resolve-destination";
import { purgeNavigationCaches } from "@/lib/pwa/navigation-caches";

/**
 * #096 — entrar con los usuarios del seed de TEST (`pnpm db:seed`), que no
 * tienen casilla real donde recibir el código. Solo lo monta `/onboarding`
 * cuando `isDevPasswordLoginEnabled()` da true: `next dev` local contra
 * TEST, nunca un build (decisión de Marco, 2026-12-08). No es un camino de
 * producto: PERZE sigue sin contraseñas para usuarios reales.
 */
export function DevPasswordLogin() {
  const t = useTranslations("testMode");
  const tRoot = useTranslations();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!email || !password || busy) return;
    setBusy(true);
    try {
      const supabase = createClient();
      const { error } = await withAuthPassthrough(() => supabase.auth.signInWithPassword({ email, password }));
      if (error) {
        toast.error(tRoot(AUTH_ERROR_MESSAGE_KEY[mapAuthError(error)]));
        return;
      }
      await purgeNavigationCaches();
      router.replace(await resolveOnboardingDestination());
    } catch {
      toast.error(tRoot("onboarding.auth.checkError"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="flex flex-col gap-2 rounded-card p-3"
      style={{ border: "1px dashed var(--env-dev)" }}
    >
      <span className="t-caption" style={{ color: "var(--text-secondary)" }}>
        {t("devLoginTitle")}
      </span>
      <Input placeholder={t("devLoginEmail")} value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="username" />
      <Input placeholder={t("devLoginPassword")} value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete="current-password" />
      <Button variant="secondary" disabled={!email || !password || busy} onClick={submit}>
        {busy ? t("devLoginBusy") : t("devLoginSubmit")}
      </Button>
    </div>
  );
}
