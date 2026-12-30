/**
 * Loader de Turbopack para `@phosphor-icons/react/dist/defs/*`: cada ícono trae
 * seis pesos y la app usa tres (`Icon.tsx`: regular y bold; `sonner.tsx`: fill).
 * Los otros tres viajaban en el chunk común de todas las rutas.
 *
 * Si algún día se usa `thin`, `light` o `duotone`, hay que sacarlo de acá: con
 * el peso ausente el ícono sale vacío.
 */
const UNUSED_WEIGHTS = ["duotone", "light", "thin"];

module.exports = function phosphorWeightsLoader(source) {
  let out = source;
  for (const weight of UNUSED_WEIGHTS) {
    const entry = new RegExp(`\\n  \\[\\n    "${weight}",\\n[\\s\\S]*?\\n  \\](?:,|(?=\\n\\]))`);
    if (!entry.test(out)) throw new Error(`@phosphor-icons/react cambió de formato: no se encontró el peso "${weight}" en ${this.resourcePath}`);
    out = out.replace(entry, "");
  }
  return out;
};
