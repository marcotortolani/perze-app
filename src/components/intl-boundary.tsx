import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import { pickMessages, SEGMENT_MESSAGES } from "@/i18n/segment-messages";
import { SyncHtmlLang } from "./sync-html-lang";

/**
 * El locale sale de una cookie (`src/i18n/request.ts`), que es lectura
 * dinámica no cacheada. Con `cacheComponents: true` eso tiene que vivir
 * detrás de un `<Suspense>` — ver el árbol en `layout.tsx` — así el shell
 * estático (por ejemplo `/_not-found`, que Next intenta prerenderizar)
 * no se bloquea por esta lectura.
 *
 * PERF-04 — acá solo viaja `SEGMENT_MESSAGES.root` (lo que usa el shell y las
 * páginas fuera de `(app)`/`onboarding`), no el catálogo entero. Cada
 * segmento suma los suyos con `SegmentIntlProvider`.
 */
export async function IntlBoundary({
  children,
}: {
  children: React.ReactNode;
}) {
  const [locale, messages] = await Promise.all([getLocale(), getMessages()]);

  return (
    <NextIntlClientProvider locale={locale} messages={pickMessages(messages, SEGMENT_MESSAGES.root)}>
      <SyncHtmlLang locale={locale} />
      {children}
    </NextIntlClientProvider>
  );
}
