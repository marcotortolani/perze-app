"use client";

import { useDeferredValue, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Chip, EmptyState, Icon, ListRow, Sheet, usePageHeader } from "@/design-system";
import { normalize, scoreMatch } from "@/lib/search/rank";
import type { FaqEntry } from "@/lib/faq/parse-faq";

const CATEGORY_LABEL_STYLE = {
  fontFamily: "var(--font-sans)",
  fontSize: 11,
  lineHeight: "16px",
  fontWeight: 600,
  letterSpacing: ".06em",
  textTransform: "uppercase" as const,
  color: "var(--text-muted)",
};

export interface FaqContentProps {
  entries: FaqEntry[];
}

/**
 * Más → Ayuda — preguntas frecuentes para resolver situaciones puntuales,
 * no un manual: se llega buscando, se lee UNA respuesta y se vuelve. El
 * contenido sale de `FAQ.md` (sus reglas de tono y formato viven adentro
 * de ese archivo) — **solo en español a propósito**, mismo criterio y
 * misma justificación que `CHANGELOG-PUBLIC.md`; el chrome (título,
 * buscador, vacío) sí es i18n.
 *
 * Interacción: buscador arriba (rankea por pregunta > palabras clave >
 * cuerpo, con `scoreMatch` de `lib/search/rank`), chips de categoría para
 * hojear sin buscar, y cada pregunta abre su respuesta en un `Sheet` —
 * mismo patrón fila→sheet que ya usa `/more/about`, cero componentes
 * nuevos.
 */
export function FaqContent({ entries }: FaqContentProps) {
  const t = useTranslations();
  const router = useRouter();
  usePageHeader({ title: t("faqPage.title"), onBack: () => router.back(), backLabel: t("ds.appHeader.back") });

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const deferredQuery = useDeferredValue(query);

  const categories = useMemo(() => [...new Set(entries.map((e) => e.category))], [entries]);

  const needle = normalize(deferredQuery);
  const visible = useMemo(() => {
    const inCategory = category === null ? entries : entries.filter((e) => e.category === category);
    if (needle === "") return inCategory;
    return inCategory
      .map((entry) => {
        // La pregunta manda; las palabras clave (sinónimos invisibles) casi
        // igual; el cuerpo solo desempata — que "tarjeta" no traiga primero
        // una respuesta que la menciona al pasar.
        const question = scoreMatch(normalize(entry.question), needle);
        const keywords = entry.keywords.map((k) => scoreMatch(normalize(k), needle)).reduce<number | null>((max, s) => (s !== null && (max === null || s > max) ? s : max), null);
        const body = entry.blocks
          .map((b) => scoreMatch(normalize(b.type === "p" ? b.text : b.items.join(" ")), needle))
          .reduce<number | null>((max, s) => (s !== null && (max === null || s > max) ? s : max), null);
        const score = Math.max(question ?? -1, keywords !== null ? keywords * 0.9 : -1, body !== null ? body * 0.5 : -1);
        return { entry, score };
      })
      .filter((r) => r.score >= 0)
      .sort((a, b) => b.score - a.score)
      .map((r) => r.entry);
  }, [entries, category, needle]);

  const searching = needle !== "";
  const open = openId !== null ? (entries.find((e) => e.id === openId) ?? null) : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, paddingTop: 16, paddingBottom: 24 }}>
      <div style={{ display: "flex", alignItems: "center", background: "var(--surface-2)", borderRadius: "var(--radius-input)" }}>
        <Icon name="search" size={18} color="var(--text-muted)" style={{ marginLeft: 14 }} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("faqPage.searchPlaceholder")}
          aria-label={t("faqPage.searchPlaceholder")}
          style={{ flex: 1, height: 48, padding: "0 14px", border: 0, background: "none", fontSize: 16, color: "var(--text-primary)", outline: "none" }}
        />
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <Chip selected={category === null} onClick={() => setCategory(null)}>
          {t("faqPage.allCategories")}
        </Chip>
        {categories.map((c) => (
          <Chip key={c} selected={category === c} onClick={() => setCategory(category === c ? null : c)}>
            {c}
          </Chip>
        ))}
      </div>

      {visible.length === 0 ? (
        <EmptyState message={t("faqPage.empty")} />
      ) : searching ? (
        // Buscando: lista plana rankeada, con la categoría como meta de cada
        // fila — agrupar rompería el orden por relevancia.
        <div style={{ display: "flex", flexDirection: "column" }}>
          {visible.map((entry) => (
            <ListRow key={entry.id} label={entry.question} meta={entry.category} variant="navigation" onClick={() => setOpenId(entry.id)} />
          ))}
        </div>
      ) : (
        categories
          .filter((c) => (category === null || c === category) && visible.some((e) => e.category === c))
          .map((c) => (
            <div key={c} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={CATEGORY_LABEL_STYLE}>{c}</div>
              <div style={{ display: "flex", flexDirection: "column" }}>
                {visible
                  .filter((e) => e.category === c)
                  .map((entry) => (
                    <ListRow key={entry.id} label={entry.question} variant="navigation" onClick={() => setOpenId(entry.id)} />
                  ))}
              </div>
            </div>
          ))
      )}

      <Sheet open={open !== null} title={open?.question ?? ""} onClose={() => setOpenId(null)} height="auto">
        {open ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingBottom: 8 }}>
            {open.blocks.map((block, i) =>
              block.type === "p" ? (
                <p key={i} className="t-body" style={{ margin: 0, lineHeight: 1.55, color: "var(--text-secondary)" }}>
                  {renderInline(block.text)}
                </p>
              ) : (
                <ul key={i} style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
                  {block.items.map((item, j) => (
                    <li key={j} className="t-body" style={{ lineHeight: 1.55, color: "var(--text-secondary)" }}>
                      {renderInline(item)}
                    </li>
                  ))}
                </ul>
              )
            )}
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}

/** Único inline de Markdown que el formato de `FAQ.md` permite: `**negrita**` para nombres de pantallas y botones. */
function renderInline(text: string): ReactNode[] {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} style={{ fontWeight: 600, color: "var(--text-primary)" }}>
        {part}
      </strong>
    ) : (
      part
    )
  );
}
