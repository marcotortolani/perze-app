"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import * as m from "motion/react-m";
import { Amount, Chip, Input, Keypad } from "@/design-system";
import { useMotionIntensity } from "@/components/motion/use-motion-intensity";
import type { AccountRow } from "@/lib/db/schema";
import type { NumberLocale } from "@/lib/money/parse";
import { evaluateKeypadExpression } from "@/lib/money/keypad";
import type { Money } from "@/lib/money/money";
import type { VoiceBatchItem } from "./voice-batch";

export interface VoiceExpenseListProps {
  items: readonly VoiceBatchItem[];
  onChange: (index: number, patch: Partial<VoiceBatchItem>) => void;
  categories: readonly { id: string; name: string }[];
  /** Solo las cuentas donde se puede cargar un gasto (activas, no pasivos de Facturación). */
  accounts: readonly AccountRow[];
  numberLocale: NumberLocale;
}

type OpenPicker = { index: number; field: "amount" | "category" | "account" } | null;

function itemMoney(item: VoiceBatchItem, account: AccountRow | undefined, numberLocale: NumberLocale): Money | null {
  const currency = item.currencyCode ?? account?.currencyCode;
  if (!currency) return null;
  try {
    return evaluateKeypadExpression(item.amountExpression || "0", currency, numberLocale);
  } catch {
    return null;
  }
}

/**
 * #085 — los borradores de una frase con varios gastos. Cada uno muestra
 * monto, comercio, categoría y cuenta, todo editable antes de "Guardar N":
 * el monto con el `Keypad` (nunca un input numérico), categoría y cuenta con
 * chips que se despliegan debajo de la fila — sin abrir otra hoja encima de
 * la de voz. Un solo selector abierto a la vez.
 */
export function VoiceExpenseList({ items, onChange, categories, accounts, numberLocale }: VoiceExpenseListProps) {
  const t = useTranslations();
  const intensity = useMotionIntensity();
  const [open, setOpen] = useState<OpenPicker>(null);
  const toggle = (index: number, field: NonNullable<OpenPicker>["field"]) => setOpen((cur) => (cur && cur.index === index && cur.field === field ? null : { index, field }));
  const isOpen = (index: number, field: NonNullable<OpenPicker>["field"]) => open?.index === index && open.field === field;

  return (
    <ol aria-label={t("capture.voice_sheet.multi.listLabel", { count: items.length })} style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column" }}>
      {items.map((item, index) => {
        const account = accounts.find((a) => a.id === item.accountId);
        const category = categories.find((c) => c.id === item.categoryId);
        const value = itemMoney(item, account, numberLocale);
        return (
          <m.li
            key={index}
            initial={intensity === "minimal" ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            // ≤ 320 ms en total, con el escalonado incluido (CLAUDE.md § Motion).
            transition={{ duration: 0.2, delay: Math.min(index, 3) * 0.04, ease: "easeOut" }}
            style={{ display: "flex", flexDirection: "column", gap: 8, padding: "12px 0", borderTop: index === 0 ? "none" : "1px solid var(--hairline)" }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <button
                type="button"
                className="tap-44"
                onClick={() => toggle(index, "amount")}
                aria-expanded={isOpen(index, "amount")}
                aria-label={t("capture.voice_sheet.multi.editAmount", { n: index + 1 })}
                style={{ minHeight: 44, minWidth: 96, padding: "0 4px", border: 0, background: "transparent", color: "var(--text-primary)", textAlign: "left", cursor: "pointer" }}
              >
                {value && value.amount !== 0n ? <Amount value={value} size="title" polarity="neutral" showSign={false} /> : <span className="t-body" style={{ color: "var(--text-muted)" }}>{t("capture.voice_sheet.multi.noAmount")}</span>}
              </button>
              <div style={{ flex: 1, minWidth: 0 }}>
                <Input
                  label={t("capture.voice_sheet.multi.payeeLabel")}
                  value={item.payeeName}
                  onChange={(e) => onChange(index, { payeeName: e.target.value })}
                  autoCapitalize="sentences"
                />
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Chip onClick={() => toggle(index, "category")} aria-expanded={isOpen(index, "category")} maxWidth={180}>
                {category ? category.name : t("capture.voice_sheet.multi.chooseCategory")}
              </Chip>
              <Chip onClick={() => toggle(index, "account")} aria-expanded={isOpen(index, "account")} maxWidth={180}>
                {account ? account.name : t("capture.voice_sheet.multi.chooseAccount")}
              </Chip>
            </div>
            {isOpen(index, "amount") ? (
              <Keypad
                operators={false}
                onKey={(key) => {
                  const cur = item.amountExpression;
                  onChange(index, { amountExpression: key === "clear" ? "" : key === "backspace" ? cur.slice(0, -1) : cur + key });
                }}
                onClear={() => onChange(index, { amountExpression: "" })}
              />
            ) : null}
            {isOpen(index, "category") ? (
              <div role="listbox" aria-label={t("capture.voice_sheet.categoryLabel")} style={{ display: "flex", gap: 8, flexWrap: "wrap", maxHeight: 176, overflowY: "auto" }}>
                {categories.map((c) => (
                  <Chip
                    key={c.id}
                    role="option"
                    aria-selected={c.id === item.categoryId}
                    selected={c.id === item.categoryId}
                    onClick={() => {
                      onChange(index, { categoryId: c.id });
                      setOpen(null);
                    }}
                  >
                    {c.name}
                  </Chip>
                ))}
              </div>
            ) : null}
            {isOpen(index, "account") ? (
              <div role="listbox" aria-label={t("capture.voice_sheet.multi.accountLabel")} style={{ display: "flex", gap: 8, flexWrap: "wrap", maxHeight: 176, overflowY: "auto" }}>
                {accounts.map((a) => (
                  <Chip
                    key={a.id}
                    role="option"
                    aria-selected={a.id === item.accountId}
                    selected={a.id === item.accountId}
                    onClick={() => {
                      onChange(index, { accountId: a.id });
                      setOpen(null);
                    }}
                  >
                    {a.name}
                  </Chip>
                ))}
              </div>
            ) : null}
          </m.li>
        );
      })}
    </ol>
  );
}
