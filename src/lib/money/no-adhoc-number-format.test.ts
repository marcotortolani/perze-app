import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guardia de REC-07 (#047): todo número que ve el usuario sale de
 * `lib/money` (`formatAmount*`, `formatNumber`, `<Amount>`), que es lo único
 * que respeta Ajustes → Formato. Un `Intl.NumberFormat`, `toLocaleString` o
 * `toFixed` suelto decide el separador por su cuenta y vuelve el bug.
 * Si hace falta uno nuevo, se suma a EXCEPTIONS con el porqué.
 */
const SRC = path.resolve(__dirname, "../..");
const PATTERN = /Intl\.NumberFormat|\.toLocaleString\(|\.toFixed\(/;

/** Archivo → porqué puede usar el patrón. */
const EXCEPTIONS: Record<string, string> = {
  "app/api/emails/monthly-summary/route.ts": "Mail renderizado en el servidor: no existe el ajuste del dispositivo; formatea un % con el locale del usuario.",
  "design-system/charts/Sparkline.tsx": "Coordenadas de un path SVG, no un valor que ve el usuario.",
  "design-system/charts/LineChart.tsx": "Coordenadas de un path SVG, no un valor que ve el usuario.",
  "design-system/charts/radar-geometry.ts": "Coordenadas de un path SVG, no un valor que ve el usuario.",
};

function listSources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return listSources(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) ? [full] : [];
  });
}

function isComment(line: string): boolean {
  return /^\s*(\*|\/\/|\/\*)/.test(line);
}

describe("formateo numérico fuera de lib/money", () => {
  const offenders = listSources(SRC)
    .map((file) => path.relative(SRC, file).split(path.sep).join("/"))
    .filter((rel) => !rel.startsWith("lib/money/"))
    .filter((rel) => readFileSync(path.join(SRC, rel), "utf8").split("\n").some((l) => !isComment(l) && PATTERN.test(l)));

  it("solo los archivos de EXCEPTIONS usan Intl.NumberFormat / toLocaleString / toFixed", () => {
    expect(offenders.filter((rel) => !(rel in EXCEPTIONS))).toEqual([]);
  });

  it("EXCEPTIONS no tiene entradas viejas", () => {
    expect(Object.keys(EXCEPTIONS).filter((rel) => !offenders.includes(rel))).toEqual([]);
  });
});
