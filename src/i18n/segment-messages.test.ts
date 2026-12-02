import { describe, expect, it } from "vitest";
import {
  SEGMENT_MESSAGES,
  SEGMENT_PARENT,
  type MessageSegment,
} from "./segment-messages";
import {
  importClosure,
  pathExists,
  requiredBySegment,
  segmentEntries,
} from "./__tests__/segment-scanner";

/**
 * PERF-04 — valida `SEGMENT_MESSAGES`. Para cada segmento calcula el cierre
 * de imports de sus rutas, junta las claves de i18n que esos archivos piden
 * (AST, ver `segment-scanner.ts`) y exige que el segmento o sus ancestros las
 * provean. Si falla: agregar el namespace (o la sub-ruta) al segmento
 * indicado en `segment-messages.ts`.
 *
 * Punto ciego conocido: `as Parameters<typeof t>[0]` deja pasar una clave que
 * no es literal. Hoy todos esos usos salen de literales del repo, que sí se
 * escanean; si alguien arma una clave por concatenación, el test no la ve.
 */

const SEGMENTS = Object.keys(SEGMENT_MESSAGES) as MessageSegment[];

function ancestorsOf(segment: MessageSegment): MessageSegment[] {
  const out: MessageSegment[] = [];
  for (let s = SEGMENT_PARENT[segment]; s; s = SEGMENT_PARENT[s]) out.push(s);
  return out;
}

function available(segment: MessageSegment): string[] {
  return [segment, ...ancestorsOf(segment)].flatMap((s) => [
    ...SEGMENT_MESSAGES[s],
  ]);
}

/** `r` queda cubierta si algún `p` disponible es ella misma o un ancestro suyo. */
const covers = (p: string, r: string) => r === p || r.startsWith(`${p}.`);

type Scan = { files: Set<string>; required: Map<string, string[]> };

const scans = Object.fromEntries(
  SEGMENTS.map((segment) => {
    const files = importClosure(segmentEntries(segment));
    return [segment, { files, required: requiredBySegment(files) }];
  }),
) as Record<MessageSegment, Scan>;

describe("SEGMENT_MESSAGES", () => {
  it.each(SEGMENTS)("%s: toda clave usada en su cierre está provista", (segment) => {
    const avail = available(segment);
    const missing: string[] = [];
    for (const [path, files] of scans[segment].required) {
      if (!avail.some((p) => covers(p, path))) {
        missing.push(
          `${files[0]}: "${path}" no está en SEGMENT_MESSAGES.${segment} ni en sus ancestros`,
        );
      }
    }
    expect(missing).toEqual([]);
  });

  it.each(SEGMENTS)("%s: toda ruta del mapa existe en es.json", (segment) => {
    const unknown = SEGMENT_MESSAGES[segment].filter((p) => !pathExists(p));
    expect(unknown).toEqual([]);
  });

  it.each(SEGMENTS)("%s: no repite rutas de sus ancestros", (segment) => {
    const ancestors = ancestorsOf(segment).flatMap((s) => [
      ...SEGMENT_MESSAGES[s],
    ]);
    const dup = SEGMENT_MESSAGES[segment].filter((p) =>
      ancestors.some((a) => covers(a, p)),
    );
    // Si se repite, la misma clave viaja dos veces en el HTML.
    expect(dup).toEqual([]);
  });

  it.each(SEGMENTS)("%s: ninguna ruta del mapa sobra", (segment) => {
    const required = [...scans[segment].required.keys()];
    const unused = SEGMENT_MESSAGES[segment].filter(
      (p) => !required.some((r) => covers(p, r) || covers(r, p)),
    );
    expect(unused).toEqual([]);
  });

  describe("canario: el escáner encontró algo", () => {
    it("el cierre de root llega a la captura y pide claves de capture", () => {
      const files = [...scans.root.files];
      expect(files.some((f) => f.endsWith("src/features/capture/CaptureFlow.tsx"))).toBe(true);
      const keys = [...scans.root.required.keys()];
      expect(keys.some((k) => k.startsWith("capture."))).toBe(true);
    });

    it.each(SEGMENTS)("%s: el cierre tiene más de 50 archivos", (segment) => {
      expect(scans[segment].files.size).toBeGreaterThan(50);
    });

    it.each(SEGMENTS)("%s: pide al menos 10 claves", (segment) => {
      expect(scans[segment].required.size).toBeGreaterThan(10);
    });
  });
});
