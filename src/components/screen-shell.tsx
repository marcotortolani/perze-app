"use client";

import type { CSSProperties, MouseEventHandler, ReactNode } from "react";
import { useModalWindow } from "@/components/modal";

export interface ScreenShellProps {
  children: ReactNode;
  /** Padding/gap/alignItems del contenido — el centrado y el ancho máximo ya los pone este componente. */
  style?: CSSProperties;
  background?: string;
  onClick?: MouseEventHandler<HTMLDivElement>;
}

/**
 * Envoltorio para las pantallas de página completa que no viven bajo
 * `(app)/app-shell.tsx` (captura, onboarding, formularios de cuenta/edición):
 * mismo patrón de columna centrada de `--content-max-width` que el shell
 * de la app, para que se vean bien en tablet/desktop sin estirarse
 * edge-to-edge. En mobile es indistinguible del comportamiento anterior.
 *
 * `page-backdrop` (opt-in, apagado por default — ver `docs/02-design-system.md`
 * § 1.8) replica acá el mismo tratamiento que `.app-shell`, para que estas
 * pantallas full-screen no queden con el fondo plano mientras el resto de
 * la app tiene puntos.
 */
export function ScreenShell({ children, style, background = "var(--page)", onClick }: ScreenShellProps) {
  // Dentro de la ventana de `Modal` en desktop (#129) la ventana ya pone el
  // fondo, el ancho de 560 y el alto: acá solo hay que llenarla, sin el
  // `min-height: 100svh` ni los puntos de `page-backdrop` de pantalla completa.
  const inWindow = useModalWindow();
  if (inWindow) {
    return (
      <div style={{ position: "relative", flex: "1 0 auto", display: "flex", flexDirection: "column", ...style }} onClick={onClick}>
        {children}
      </div>
    );
  }
  return (
    <div className="page-backdrop" style={{ minHeight: "100svh", paddingTop: "var(--safe-top)", background, display: "flex", justifyContent: "center" }} onClick={onClick}>
      {/* `position: relative` — para que un `<Sheet>` (`position: absolute;
          inset: 0`) hijo quede acotado a esta columna en vez de taparle
          todo el viewport en desktop. */}
      <div style={{ position: "relative", width: "100%", maxWidth: "var(--content-max-width)", display: "flex", flexDirection: "column", ...style }}>
        {children}
      </div>
    </div>
  );
}
