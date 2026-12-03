"use client";

import { useMemo } from "react";
import {
  NextIntlClientProvider,
  useLocale,
  useMessages,
  type AbstractIntlMessages,
  type IntlError,
} from "next-intl";
import { mergeMessages } from "@/i18n/segment-messages";

/**
 * PERF-04 — `NextIntlClientProvider` anidado REEMPLAZA los mensajes del
 * padre (`messages ?? prevContext.messages` en use-intl), no los fusiona.
 * Este provider toma los del padre con `useMessages()` y les suma los del
 * segmento. `timeZone`, `now` y `formats` sí se heredan solos.
 *
 * Va del lado cliente porque `onError` es una función y no cruza la
 * frontera servidor → cliente.
 */
export function SegmentIntlMerge({
  segment,
  messages,
  children,
}: {
  segment: string;
  messages: AbstractIntlMessages;
  children: React.ReactNode;
}) {
  const parent = useMessages();
  const locale = useLocale();
  const merged = useMemo(
    () => mergeMessages(parent, messages),
    [parent, messages],
  );

  return (
    <NextIntlClientProvider
      locale={locale}
      messages={merged}
      // Solo en desarrollo: una clave faltante en el mapa de un segmento se
      // vería como la clave cruda en pantalla; esto la nombra al toque. En
      // producción no se pasa y rige el `onError` por defecto de next-intl.
      {...(process.env.NODE_ENV !== "production"
        ? {
            onError: (error: IntlError) => {
              console.error(`[i18n:${segment}] ${error.code}: ${error.message}`);
            },
          }
        : {})}
    >
      {children}
    </NextIntlClientProvider>
  );
}
