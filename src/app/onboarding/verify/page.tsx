"use client";

import { withAuthPassthrough } from "@/lib/supabase/demo-fetch";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { IconButton, OtpInput, ZMark } from "@/design-system";
import { ScreenShell } from "@/components/screen-shell";
import { useOnboardingStore } from "@/stores/onboarding-store";
import { createClient } from "@/lib/supabase/client";
import { resolveOnboardingDestination } from "@/lib/onboarding/resolve-destination";
import { getPendingInviteCode } from "@/lib/onboarding/pending-invite";
import { AUTH_ERROR_MESSAGE_KEY, mapAuthError } from "@/lib/auth/auth-error";
import type { AuthErrorKind } from "@/lib/auth/auth-error";

/** B10 — el mismo cooldown que la Edge Function ya exige del lado servidor (rate limit de `signInWithOtp`); acá es solo para no dejar tocar "Reenviar" en loop y quemar los reintentos sin que el usuario se entere por qué. */
const RESEND_COOLDOWN_SECONDS = 60;

/**
 * A3 — espera del código de 6 dígitos que manda `signInWithOtp` (A2), con
 * la plantilla propia de Auth (`src/emails/auth/magic-link.tsx`,
 * `docs/mejora-auth-oauth-y-email.md` § 8). Antes de tener esa plantilla,
 * el mail que llegaba era el link default de Supabase sin código —
 * `NEXT_PUBLIC_AUTH_OTP_CODE` existía para tapar ese hueco. Con la
 * plantilla propia el código es el camino real, no un flag: se borró.
 */
export default function OnboardingVerifyPage() {
  const t = useTranslations();
  const router = useRouter();
  const email = useOnboardingStore((s) => s.draft.email);
  const [code, setCode] = useState("");
  // Tipo de error de la última verificación. Solo `otpExpired` e `invalidCode`
  // marcan el código como malo; `network` lo conserva para reintentar (UX-08).
  const [verifyError, setVerifyError] = useState<AuthErrorKind | null>(null);
  // UX-16: cada error refoca la primera casilla (el input queda disabled al verificar y pierde el foco).
  const [focusKey, setFocusKey] = useState(0);
  const invalid = verifyError === "otpExpired" || verifyError === "invalidCode";
  const [verifying, setVerifying] = useState(false);
  // Guard síncrono contra doble tap: `verifying` (estado) recién se aplica en el
  // próximo render, y un segundo `verifyOtp` con el mismo código vuelve con un
  // falso "venció" porque el primero ya lo consumió.
  const inFlight = useRef(false);
  // Arranca en cooldown: llegar acá ya implica que se mandó un código recién (A2).
  // `handleResend` lo vuelve a poner en `RESEND_COOLDOWN_SECONDS` directo
  // (evento de usuario, no un efecto) — el único trabajo del efecto es
  // tickear cada segundo, sin volver a sincronizar nada externo.
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);

  useEffect(() => {
    const timer = setInterval(() => {
      setCooldown((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleChange = (value: string) => {
    setCode(value);
    setVerifyError(null);
    if (value.length !== 6) return;
    void verify(value);
  };

  const verify = async (value: string) => {
    if (!/^\d{6}$/.test(value)) {
      setVerifyError("invalidCode");
      return;
    }

    if (inFlight.current) return;
    inFlight.current = true;
    setVerifying(true);
    try {
      const supabase = createClient();
      const { error } = await withAuthPassthrough(() => supabase.auth.verifyOtp({ email, token: value, type: "email" }));
      if (error) {
        const kind = mapAuthError(error);
        setVerifyError(kind);
        setFocusKey((k) => k + 1);
        // Rate limit y error genérico no dicen nada del código: aviso aparte.
        if (kind === "rateLimit" || kind === "generic") toast.error(t(AUTH_ERROR_MESSAGE_KEY[kind]));
        return;
      }

      // El canje de una invitación no depende de la aprobación del
      // operador (mismo motivo que en `/onboarding` — `/join` es pública y
      // `accept_invite()` solo exige sesión). Antes que el gate de acceso,
      // o un invitado nuevo sin aprobar quedaba varado en `/pending` con
      // el código sin canjear para siempre.
      if (getPendingInviteCode()) {
        router.push("/join");
        return;
      }

      // Acceso controlado (§3.2) — verificarse no alcanza; hace falta la
      // aprobación del operador, pero eso no debe frenar A4-A6 (país,
      // moneda, con quién, primera cuenta): son datos mínimos que el resto
      // de la app asume que ya existen, y esperar la aprobación antes de
      // pedirlos introduce al usuario sin ellos. El gate real está en
      // `/onboarding/success` (A11), justo antes de `completeOnboarding()`
      // — el único punto que escribe el household.
      //
      // AC-1/AC-9 — mismo chequeo que hace `/onboarding` al consumir el
      // link clickeado: sin esto, un reingreso por código (dispositivo
      // nuevo, o local storage limpio) mandaba siempre a A4 y creaba un
      // household duplicado en vez de restaurar el que ya existía en el
      // servidor. Nunca degradar en silencio a A4 si el chequeo falla
      // (sin red, proyecto pausado) — se avisa y la pantalla queda
      // utilizable en vez de perder el household existente.
      try {
        router.push(await resolveOnboardingDestination());
      } catch {
        toast.error(t("onboarding.auth.checkError"));
      }
    } finally {
      inFlight.current = false;
      setVerifying(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0) return;
    const supabase = createClient();
    const { error } = await withAuthPassthrough(() =>
      supabase.auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding`,
        },
      }),
    );
    if (error) toast.error(t(AUTH_ERROR_MESSAGE_KEY[mapAuthError(error)]));
    else {
      toast(t("onboarding.verify.resent"));
      setCooldown(RESEND_COOLDOWN_SECONDS);
    }
  };

  return (
    <ScreenShell style={{ padding: "48px var(--screen-padding) calc(var(--screen-padding) + env(safe-area-inset-bottom))", gap: 32 }}>
      <IconButton icon="chevron-left" ariaLabel={t("onboarding.verify.back")} onClick={() => router.push("/onboarding")} style={{ alignSelf: "flex-start", margin: -11 }} />

      <div style={{ textAlign: "center" }}>
        <h1 className="t-title" style={{ margin: 0 }}>
          {t("onboarding.verify.title")}
        </h1>
        <p className="t-body" style={{ color: "var(--text-secondary)", marginTop: 8 }}>
          {t.rich("onboarding.verify.sentTo", {
            email: email || t("onboarding.verify.yourEmail"),
            b: (chunks) => <strong>{chunks}</strong>,
          })}
        </p>
      </div>

      <div style={{ display: "flex", justifyContent: "center" }}>
        <OtpInput value={code} onChange={handleChange} invalid={invalid} disabled={verifying} autoFocus focusKey={focusKey} />
      </div>
      {verifyError === "otpExpired" || verifyError === "invalidCode" || verifyError === "network" ? (
        <p role="alert" className="t-label" style={{ color: "var(--critical)", textAlign: "center" }}>
          {t(AUTH_ERROR_MESSAGE_KEY[verifyError])}
        </p>
      ) : null}
      {verifyError === "network" ? (
        // El código sigue cargado: reintentar no gasta otro mail.
        <div style={{ display: "flex", justifyContent: "center" }}>
          <button
            type="button"
            onClick={() => {
              setVerifyError(null);
              void verify(code);
            }}
            style={{ display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 12px", background: "none", border: 0, cursor: "pointer", color: "var(--primary-ink)", fontSize: 14, fontWeight: 600 }}
          >
            {t("onboarding.authError.retry")}
          </button>
        </div>
      ) : null}
      {verifying ? (
        <div style={{ display: "flex", justifyContent: "center" }}>
          <ZMark size={10} gap={3} animated variant="sweep" aria-label={t("app.name")} />
        </div>
      ) : null}

      <div style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "center", marginTop: "auto" }}>
        <button
          type="button"
          onClick={handleResend}
          disabled={cooldown > 0}
          style={{ display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 12px", background: "none", border: 0, cursor: cooldown > 0 ? "default" : "pointer", color: cooldown > 0 ? "var(--text-muted)" : "var(--primary-ink)", fontSize: 14 }}
        >
          {cooldown > 0 ? t("onboarding.verify.resendCooldown", { seconds: cooldown }) : t("onboarding.verify.resend")}
        </button>
        <button type="button" onClick={() => router.push("/onboarding")} style={{ display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 12px", background: "none", border: 0, cursor: "pointer", color: "var(--text-muted)", fontSize: 14 }}>
          {t("onboarding.verify.changeEmail")}
        </button>
      </div>
    </ScreenShell>
  );
}
