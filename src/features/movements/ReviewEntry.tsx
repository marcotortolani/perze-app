"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Icon } from "@/design-system";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useDraftTransactions } from "@/hooks/use-draft-transactions";

/**
 * #087 — acceso a la bandeja "Por revisar": píldora compacta "N por revisar" que lleva a
 * `/transactions/review`. Sin borradores no dibuja nada (ni un hueco). La usan el home y la
 * lista de movimientos, así el conteo y el copy salen de un solo lugar.
 */
export function ReviewEntry({ style }: { style?: React.CSSProperties }) {
  const t = useTranslations();
  const router = useRouter();
  const { data: household } = useCurrentHousehold();
  const { data: drafts } = useDraftTransactions(household?.id);
  const count = drafts?.length ?? 0;
  if (count === 0) return null;
  return (
    <div style={{ display: "flex", ...style }}>
      <button
        type="button"
        onClick={() => router.push("/transactions/review")}
        className="t-caption"
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          minHeight: 44,
          padding: "0 16px",
          border: "none",
          borderRadius: 999,
          background: "var(--surface-2)",
          color: "var(--text-primary)",
          cursor: "pointer",
        }}
      >
        {t("transactions.review.entry", { count })}
        <Icon name="chevron" size={14} strokeWidth={1.75} />
      </button>
    </div>
  );
}
