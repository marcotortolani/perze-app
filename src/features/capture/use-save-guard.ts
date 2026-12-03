import { useCallback, useRef } from "react";

/**
 * Guardia de guardado único para la captura. Un `useRef` (no un `useState`)
 * porque tiene que cambiar de forma síncrona: dos taps en el mismo frame
 * leen el mismo render, y un estado recién se actualizaría en el próximo
 * (REC-03: doble tap en un chip de categoría creaba el gasto dos veces).
 *
 * `run` nunca lanza: devuelve `true` si guardó, `false` si ya había otro
 * guardado en curso o si falló. En la falla llama a `onError` UNA sola vez
 * — quien llama decide si el borrador se cierra o queda intacto.
 */
export function useSaveGuard(onError: (error: unknown) => void) {
  const savingRef = useRef(false);

  return useCallback(async (save: () => Promise<void>): Promise<boolean> => {
    if (savingRef.current) return false;
    savingRef.current = true;
    try {
      await save();
      return true;
    } catch (error) {
      onError(error);
      return false;
    } finally {
      savingRef.current = false;
    }
  }, [onError]);
}
