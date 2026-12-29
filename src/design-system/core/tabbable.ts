const FOCUSABLE = 'input, textarea, select, button, [href], [tabindex]:not([tabindex="-1"])';

/**
 * Controles a los que Tab realmente llega: el `first`/`last` del trap de
 * `Overlay` y `Modal` salen de acá. Sin filtrar, un botón deshabilitado como
 * último (el "Siguiente" de la captura con el monto vacío) nunca recibe el
 * foco y Tab se escapa de la ventana hacia el fondo.
 */
export function tabbableIn(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !el.matches(':disabled, [tabindex="-1"]') && el.closest("[hidden]") === null && el.getClientRects().length > 0
  );
}
