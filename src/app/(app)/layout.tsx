import { SegmentIntlProvider } from "@/components/segment-intl-provider";
import { AppShell } from "./app-shell";

/**
 * Layout de servidor delgado: el shell (`app-shell.tsx`) es `"use client"`
 * y no puede leer los mensajes del servidor, así que el provider de
 * segmento (PERF-04) vive acá y envuelve al shell.
 */
export default function AppShellLayout({
  children,
  modal,
}: {
  children: React.ReactNode;
  modal: React.ReactNode;
}) {
  return (
    <SegmentIntlProvider segment="app">
      <AppShell modal={modal}>{children}</AppShell>
    </SegmentIntlProvider>
  );
}
