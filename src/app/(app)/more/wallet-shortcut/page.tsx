"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { usePageHeader } from "@/design-system";
import { WalletShortcutContent } from "@/features/wallet-shortcut/WalletShortcutContent";

/** #089 — atajo de iOS para cargar gastos de Apple Pay/Wallet como borradores. */
export default function WalletShortcutPage() {
  const t = useTranslations();
  const router = useRouter();
  usePageHeader({ title: t("walletShortcutPage.title"), onBack: () => router.back(), backLabel: t("ds.appHeader.back") });
  return <WalletShortcutContent />;
}
