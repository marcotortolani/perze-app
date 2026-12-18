"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button, Card, Input, ListRow, Sheet, Skeleton } from "@/design-system";
import { useAccounts } from "@/hooks/use-accounts";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { formatNumericDate, type Locale } from "@/i18n/formatting";
import { useDateFormatPreference } from "@/stores/format-preferences-store";
import { isDemoModeActive } from "@/lib/demo/demo-mode";
import { walletCaptureRepo } from "@/lib/repos/wallet-capture-repo";
import { showUndoToast } from "@/lib/undo-toast";
import { WALLET_CAPTURE_PATH, WALLET_SHORTCUT_ICLOUD_URL } from "./constants";
import { GuideFigure, type GuideFigureKind } from "./GuideFigure";

type SheetState = null | "token-account" | "card-form" | "card-account";

const CAPTION = { color: "var(--text-muted)", marginBottom: 4 } as const;
const CODE = { fontFamily: "var(--font-mono, monospace)", fontSize: 13, background: "var(--surface-3)", borderRadius: 6, padding: "1px 6px", wordBreak: "break-all" as const };

type StepKey = "step1" | "step2" | "step3" | "step4" | "step5";
const STEPS: { key: StepKey; figure: GuideFigureKind | null }[] = [
  { key: "step1", figure: "automation" },
  { key: "step2", figure: "trigger" },
  { key: "step3", figure: null },
  { key: "step4", figure: "action" },
  { key: "step5", figure: "body" },
];

/** Literal técnico (nombre de campo, método, encabezado): no se traduce. */
function Code({ children }: { children: string }) {
  return <code style={CODE}>{children}</code>;
}

/** #089 — atajo de iOS: token personal, URL del endpoint, mapeo tarjeta → cuenta y guía paso a paso. */
export function WalletShortcutContent() {
  const t = useTranslations("walletShortcutPage");
  const tCommon = useTranslations("common");
  const locale = useLocale() as Locale;
  const dateFormat = useDateFormatPreference();
  const queryClient = useQueryClient();
  const { data: household } = useCurrentHousehold();
  const householdId = household?.id;
  const demo = isDemoModeActive();
  const live = !!householdId && !demo;
  const { data: allAccounts } = useAccounts(live ? householdId : undefined);
  const tokenKey = ["wallet-capture", "token", householdId ?? ""] as const;
  const cardsKey = ["wallet-capture", "cards", householdId ?? ""] as const;
  const { data: activeToken, isPending: tokenPending } = useQuery({ queryKey: tokenKey, queryFn: () => walletCaptureRepo.getActiveCaptureToken(householdId!), enabled: live });
  const { data: cards } = useQuery({ queryKey: cardsKey, queryFn: () => walletCaptureRepo.listWalletCards(householdId!), enabled: live });

  const [sheet, setSheet] = useState<SheetState>(null);
  const [pickedAccountId, setPickedAccountId] = useState<string | null>(null);
  const [freshToken, setFreshToken] = useState<string | null>(null);
  const [cardName, setCardName] = useState("");
  const [cardAccountId, setCardAccountId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (demo) {
    return (
      <div style={{ paddingTop: 12, paddingBottom: 24 }}>
        <Card padding="16px">
          <p className="t-body" style={{ margin: 0 }}>{t("demoNotice")}</p>
        </Card>
      </div>
    );
  }

  if (!householdId || !allAccounts || !cards || tokenPending) return <Skeleton height={280} style={{ marginTop: 16 }} />;

  const accounts = allAccounts.filter((a) => !a.archivedAt && !a.deletedAt && a.kind !== "payable");
  const accountName = (id: string | null | undefined) => accounts.find((a) => a.id === id)?.name ?? allAccounts.find((a) => a.id === id)?.name ?? "—";
  const tokenAccountId = pickedAccountId ?? activeToken?.defaultAccountId ?? accounts[0]?.id ?? null;
  const endpoint = `${window.location.origin}${WALLET_CAPTURE_PATH}`;
  const dateLabel = (iso: string) => formatNumericDate(locale, new Date(iso), dateFormat);

  const copy = async (value: string, okMessage: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast(okMessage);
    } catch {
      toast.error(t("copyFailed"));
    }
  };

  const handleGenerate = async () => {
    if (!tokenAccountId || busy) return;
    setBusy(true);
    try {
      const token = await walletCaptureRepo.createCaptureToken(householdId, tokenAccountId);
      setFreshToken(token);
      await queryClient.invalidateQueries({ queryKey: tokenKey });
    } catch {
      toast.error(t("errorGeneric"));
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await walletCaptureRepo.revokeCaptureToken(householdId);
      setFreshToken(null);
      await queryClient.invalidateQueries({ queryKey: tokenKey });
      toast(t("tokenRevoked"));
    } catch {
      toast.error(t("errorGeneric"));
    } finally {
      setBusy(false);
    }
  };

  const closeSheet = () => setSheet(null);

  const handleAddCard = async () => {
    const name = cardName.trim();
    const accountId = cardAccountId ?? accounts[0]?.id;
    if (!name || !accountId || busy) return;
    setBusy(true);
    try {
      await walletCaptureRepo.addWalletCard(householdId, name, accountId);
      await queryClient.invalidateQueries({ queryKey: cardsKey });
      setCardName("");
      setCardAccountId(null);
      closeSheet();
    } catch {
      toast.error(t("cardAddError"));
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveCard = async (card: { id: string; cardName: string; accountId: string }) => {
    try {
      await walletCaptureRepo.removeWalletCard(card.id);
      await queryClient.invalidateQueries({ queryKey: cardsKey });
      showUndoToast(t("cardRemoved", { name: card.cardName }), tCommon("undo"), async () => {
        await walletCaptureRepo.addWalletCard(householdId, card.cardName, card.accountId);
        await queryClient.invalidateQueries({ queryKey: cardsKey });
      }, tCommon("undoFailed"));
    } catch {
      toast.error(t("errorGeneric"));
    }
  };

  const figureAlt = (key: StepKey) =>
    key === "step1" ? t("guide.step1.figureAlt") : key === "step2" ? t("guide.step2.figureAlt") : key === "step4" ? t("guide.step4.figureAlt") : t("guide.step5.figureAlt");

  const formAccountId = cardAccountId ?? accounts[0]?.id ?? null;

  const pickAccount = (onPick: (id: string) => void, selected: string | null, back: SheetState) => (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {accounts.map((a) => (
        <ListRow
          key={a.id}
          label={a.name}
          meta={a.currencyCode}
          chevron={false}
          value={a.id === selected ? "✓" : undefined}
          onClick={() => {
            onPick(a.id);
            setSheet(back);
          }}
        />
      ))}
    </div>
  );

  return (
    <div className="flex flex-col" style={{ paddingTop: 12, paddingBottom: 24, gap: 24 }}>
      <p className="t-body" style={{ margin: 0, color: "var(--text-secondary)" }}>{t("intro")}</p>

      <section aria-labelledby="ws-token">
        <div id="ws-token" className="t-caption" style={CAPTION}>{t("tokenSection")}</div>
        {accounts.length === 0 ? (
          <div className="flex flex-col" style={{ gap: 12 }}>
            <p className="t-body" style={{ margin: 0, color: "var(--text-muted)" }}>{t("noAccounts")}</p>
            {activeToken ? <Button variant="danger" disabled={busy} onClick={handleRevoke}>{t("revoke")}</Button> : null}
          </div>
        ) : (
          <div className="flex flex-col" style={{ gap: 12 }}>
            {activeToken ? (
              <div className="t-caption" style={{ color: "var(--text-muted)" }}>
                <div>{t("tokenActiveSince", { date: dateLabel(activeToken.createdAt) })}</div>
                <div>{activeToken.lastUsedAt ? t("tokenLastUsed", { date: dateLabel(activeToken.lastUsedAt) }) : t("tokenNeverUsed")}</div>
              </div>
            ) : (
              <p className="t-body" style={{ margin: 0, color: "var(--text-muted)" }}>{t("tokenNone")}</p>
            )}
            <ListRow icon="wallet" label={t("defaultAccount")} value={accountName(tokenAccountId)} variant="value" onClick={() => setSheet("token-account")} />
            {freshToken ? (
              <div className="flex flex-col" style={{ gap: 8 }} role="status">
                <Input label={t("tokenLabel")} value={freshToken} readOnly />
                <p className="t-caption" style={{ margin: 0, color: "var(--text-secondary)" }}>{t("tokenOnceWarning")}</p>
                <Button variant="secondary" icon="check" onClick={() => copy(freshToken, t("tokenCopied"))}>{t("copyToken")}</Button>
              </div>
            ) : null}
            <Button variant={activeToken ? "secondary" : "primary"} disabled={busy || !tokenAccountId} onClick={handleGenerate}>
              {activeToken ? t("regenerate") : t("generate")}
            </Button>
            {activeToken ? <p className="t-caption" style={{ margin: 0, color: "var(--text-muted)" }}>{t("regenerateHint")}</p> : null}
            {activeToken ? <Button variant="danger" disabled={busy} onClick={handleRevoke}>{t("revoke")}</Button> : null}
          </div>
        )}
      </section>

      <section aria-labelledby="ws-endpoint">
        <div id="ws-endpoint" className="t-caption" style={CAPTION}>{t("endpointSection")}</div>
        <div className="flex flex-col" style={{ gap: 8 }}>
          <Input label={t("endpointLabel")} value={endpoint} readOnly />
          <Button variant="secondary" onClick={() => copy(endpoint, t("endpointCopied"))}>{t("copyEndpoint")}</Button>
        </div>
      </section>

      <section aria-labelledby="ws-cards">
        <div id="ws-cards" className="t-caption" style={CAPTION}>{t("cardsSection")}</div>
        <p className="t-caption" style={{ margin: "0 0 8px", color: "var(--text-muted)" }}>{t("cardsHint")}</p>
        {cards.length === 0 ? <p className="t-body" style={{ margin: "0 0 4px", color: "var(--text-muted)" }}>{t("cardsEmpty")}</p> : null}
        {cards.map((c) => (
          <ListRow
            key={c.id}
            icon="credit-card"
            label={c.cardName}
            meta={accountName(c.accountId)}
            chevron={false}
            right={<Button size="sm" variant="ghost" fullWidth={false} aria-label={t("removeCard", { name: c.cardName })} onClick={() => handleRemoveCard(c)}>{t("remove")}</Button>}
          />
        ))}
        <ListRow icon="plus" label={t("addCard")} variant="action" disabled={accounts.length === 0} onClick={() => setSheet("card-form")} />
      </section>

      <section aria-labelledby="ws-guide">
        <div id="ws-guide" className="t-caption" style={CAPTION}>{t("guideSection")}</div>
        {WALLET_SHORTCUT_ICLOUD_URL ? (
          <div style={{ marginBottom: 12 }}>
            <Button variant="primary" onClick={() => window.open(WALLET_SHORTCUT_ICLOUD_URL, "_blank", "noopener,noreferrer")}>{t("downloadShortcut")}</Button>
          </div>
        ) : null}
        <ol className="flex flex-col" style={{ gap: 16, margin: 0, padding: 0, listStyle: "none" }}>
          {STEPS.map(({ key, figure }, i) => (
            <li key={key} className="flex" style={{ gap: 12, alignItems: "flex-start" }}>
              <span aria-hidden="true" className="t-label" style={{ minWidth: 24, color: "var(--text-muted)" }}>{`${i + 1}.`}</span>
              <div className="flex flex-col" style={{ gap: 8, flex: 1, minWidth: 0 }}>
                <div className="t-body" style={{ fontWeight: 600 }}>{t(`guide.${key}.title`)}</div>
                <div className="t-caption" style={{ color: "var(--text-secondary)" }}>{t(`guide.${key}.body`)}</div>
                {key === "step4" ? (
                  <div className="flex flex-col" style={{ gap: 6 }}>
                    <div className="t-caption">{`${t("guide.urlLabel")}: `}<Code>{endpoint}</Code></div>
                    <div className="t-caption">{`${t("guide.methodLabel")}: `}<Code>{"POST"}</Code></div>
                    <div className="t-caption">{`${t("guide.headerLabel")}: `}<Code>{"Authorization"}</Code>{" = "}<Code>{`Bearer ${freshToken ?? "perze_…"}`}</Code></div>
                  </div>
                ) : null}
                {key === "step5" ? (
                  <ul className="flex flex-col" style={{ gap: 6, margin: 0, paddingLeft: 16 }}>
                    <li className="t-caption"><Code>{"merchant"}</Code>{` → ${t("guide.fieldMerchant")}`}</li>
                    <li className="t-caption"><Code>{"amount"}</Code>{` → ${t("guide.fieldAmount")}`}</li>
                    <li className="t-caption"><Code>{"card"}</Code>{` → ${t("guide.fieldCard")}`}</li>
                  </ul>
                ) : null}
                {figure ? <GuideFigure kind={figure} alt={figureAlt(key)} /> : null}
              </div>
            </li>
          ))}
        </ol>
        <p className="t-caption" style={{ margin: "16px 0 0", color: "var(--text-muted)" }}>{t("noteAnyCountry")}</p>
        <p className="t-caption" style={{ margin: "4px 0 0", color: "var(--text-muted)" }}>{t("noteAndroid")}</p>
      </section>

      <Sheet open={sheet !== null} title={sheet === "card-form" ? t("addCard") : t("pickAccount")} onClose={closeSheet}>
        {sheet === "token-account" ? pickAccount((id) => setPickedAccountId(id), tokenAccountId, null) : null}
        {sheet === "card-account" ? pickAccount((id) => setCardAccountId(id), formAccountId, "card-form") : null}
        {sheet === "card-form" ? (
          <div className="flex flex-col" style={{ gap: 16 }}>
            <Input label={t("cardName")} hint={t("cardNameHint")} value={cardName} onChange={(e) => setCardName(e.target.value)} autoFocus autoCapitalize="none" autoCorrect="off" />
            <ListRow icon="wallet" label={t("cardAccount")} value={accountName(formAccountId)} variant="value" onClick={() => setSheet("card-account")} />
            <Button disabled={!cardName.trim() || !formAccountId || busy} onClick={handleAddCard}>{tCommon("save")}</Button>
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
