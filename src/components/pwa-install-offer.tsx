"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Icon, Sheet } from "@/design-system";
import { useOnboardingStore } from "@/stores/onboarding-store";
import { usePwaStore } from "@/stores/pwa-store";
import { decidePwaInstallOffer, isCapturePath } from "@/lib/pwa/install-offer";
import { detectInstallPlatform, isStandalonePwa, type InstallPlatform } from "@/lib/pwa/platform";

/**
 * Oferta de instalar la PWA fuera del onboarding: después del primer gasto
 * y, si la rechazó, una última vez al décimo. Montado una vez en
 * `Providers`. Reacciona solo a los incrementos de `expensesSaved` (no al
 * montar), así que abrir la app con el contador ya alto no dispara nada.
 * Mientras el onboarding sigue en curso (`firstTxStep`) no se muestra: esa
 * oferta la hace `/onboarding/complete`.
 */
export function PwaInstallOffer() {
  const t = useTranslations();
  const expensesSaved = usePwaStore((s) => s.expensesSaved);
  const deferredPrompt = usePwaStore((s) => s.deferredPrompt);
  const setDeferredPrompt = usePwaStore((s) => s.setDeferredPrompt);
  const declineOffer = usePwaStore((s) => s.declineOffer);
  const closeOffer = usePwaStore((s) => s.closeOffer);
  const onboardingActive = useOnboardingStore((s) => s.draft.firstTxStep !== null);
  const captureOpen = isCapturePath(usePathname());
  const lastCount = useRef(expensesSaved);
  // Oferta decidida al guardar pero postergada hasta que se cierre la captura (modo ráfaga).
  const [pendingOffer, setPendingOffer] = useState<"first" | "second" | null>(null);
  const [open, setOpen] = useState(false);
  const [platform, setPlatform] = useState<InstallPlatform>("other");
  const [showGuide, setShowGuide] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (expensesSaved === lastCount.current) return;
    lastCount.current = expensesSaved;
    if (onboardingActive) return;

    const state = usePwaStore.getState();
    const detected = detectInstallPlatform();
    const offer = decidePwaInstallOffer({
      standalone: isStandalonePwa(),
      canInstall: state.deferredPrompt !== null || detected === "ios",
      // Solo los gastos incrementan el contador (ver `CaptureFlow`).
      savedKind: "expense",
      expensesSaved: state.expensesSaved,
      phase: state.offerPhase,
      declinedAtCount: state.declinedAtCount,
    });
    if (!offer) return;
    /* eslint-disable react-hooks/set-state-in-effect -- reacciona a un guardado, no derivable en render. */
    setPlatform(detected);
    setPendingOffer(offer);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [expensesSaved, onboardingActive]);

  useEffect(() => {
    if (!pendingOffer || captureOpen || onboardingActive) return;
    // La segunda es la última: se cierra al mostrarla, decida lo que decida.
    if (pendingOffer === "second") closeOffer();
    /* eslint-disable react-hooks/set-state-in-effect -- abre cuando se libera la captura. */
    setPendingOffer(null);
    setShowGuide(false);
    setOpen(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [pendingOffer, captureOpen, onboardingActive, closeOffer]);

  const dismiss = () => {
    declineOffer();
    setOpen(false);
  };

  const handleInstall = async () => {
    if (deferredPrompt) {
      if (installing) return;
      setInstalling(true);
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        setDeferredPrompt(null);
        if (choice.outcome === "accepted") closeOffer();
        else declineOffer();
        setOpen(false);
      } finally {
        setInstalling(false);
      }
      return;
    }
    // iOS: no hay API programática, se muestra la guía manual y se da por ofrecida.
    closeOffer();
    setShowGuide(true);
  };

  return (
    <Sheet open={open} title={t("onboarding.complete.installTitle")} onClose={showGuide ? () => setOpen(false) : dismiss}>
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <Icon name="install" size={32} color="var(--primary-ink)" />
        <p className="t-body" style={{ margin: 0, color: "var(--text-secondary)" }}>
          {showGuide ? t(`settingsPage.installGuide.${platform}`) : t("onboarding.complete.installSubtitle")}
        </p>
        {showGuide ? (
          <Button onClick={() => setOpen(false)}>{t("onboarding.complete.continue")}</Button>
        ) : (
          <>
            <Button disabled={installing} onClick={handleInstall}>{t("onboarding.complete.install")}</Button>
            <Button variant="secondary" disabled={installing} onClick={dismiss}>{t("onboarding.complete.later")}</Button>
          </>
        )}
      </div>
    </Sheet>
  );
}
