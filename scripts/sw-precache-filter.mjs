// @ts-check
import fs from "node:fs";
import path from "node:path";

/**
 * Filtros del precache del service worker (`scripts/build-sw.mjs`).
 *
 * El precache se baja entero en el primer install, y no todo lo que hay en
 * `public/` y `.next/static` le sirve a quien instala la app.
 */

/**
 * Splash de iOS (`<link rel="apple-touch-startup-image">` en `layout.tsx`):
 * ~2,5 MB que Android y desktop no usan nunca. Tampoco los necesita el SW:
 * iOS guarda la imagen del splash al "Agregar a inicio" y la pinta él mismo
 * al lanzar la PWA, sin pasar por el service worker. Si igual se piden en
 * runtime, los toma `static-image-assets` de `defaultCache`.
 */
export const PRECACHE_GLOB_IGNORES = ["public/splash/**"];

const CHUNK_URL_RE = /\/_next\/static\/[^"\\]+/g;
const MANIFEST_ROUTE_RE = /__RSC_MANIFEST\["([^"]+)"\]/;
const DEV_ROUTE_RE = /^\/dev(\/|$)/;

/**
 * Chunks que solo carga alguna ruta `/dev/*` (en producción esas rutas dan
 * `notFound()`, así que descargarlos es gastar el primer install en nada).
 * Pura: recibe, por ruta, los chunks que declara su manifest.
 *
 * Un chunk compartido con cualquier ruta que NO sea `/dev/*` queda afuera
 * del resultado — nunca se excluye algo que otra pantalla pueda necesitar.
 *
 * @param {ReadonlyArray<{ route: string; chunks: readonly string[] }>} routes
 * @param {Iterable<string>} [alwaysShared] chunks globales (bootstrap) que no se tocan
 * @returns {Set<string>}
 */
export function findDevOnlyChunks(routes, alwaysShared = []) {
  const shared = new Set(alwaysShared);
  const dev = new Set();
  for (const { route, chunks } of routes) {
    for (const chunk of chunks) {
      if (DEV_ROUTE_RE.test(route)) dev.add(chunk);
      else shared.add(chunk);
    }
  }
  for (const chunk of shared) dev.delete(chunk);
  return dev;
}

/**
 * Lee los `*_client-reference-manifest.js` que deja `next build` en
 * `.next/server/app` y devuelve los chunks declarados por ruta, con la URL
 * pública (`/_next/static/...`) que usa el precache.
 *
 * Es formato interno de Next: si cambia y no se puede leer, devuelve `null`
 * y el caller NO excluye nada (se precachea de más, nunca de menos).
 *
 * @param {string} distDir ej. `.next/`
 * @returns {{ routes: Array<{ route: string; chunks: string[] }>; shared: string[] } | null}
 */
export function readRouteChunks(distDir) {
  const appDir = path.join(distDir, "server", "app");
  if (!fs.existsSync(appDir)) return null;

  /** @type {Array<{ route: string; chunks: string[] }>} */
  const routes = [];
  /** @param {string} dir */
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith("_client-reference-manifest.js")) {
        const source = fs.readFileSync(full, "utf-8");
        const route = MANIFEST_ROUTE_RE.exec(source)?.[1];
        if (route) routes.push({ route, chunks: [...new Set(source.match(CHUNK_URL_RE) ?? [])] });
      }
    }
  };
  walk(appDir);
  // Sin ninguna ruta no-dev el resultado no es confiable (formato cambiado).
  if (!routes.some((r) => !DEV_ROUTE_RE.test(r.route)) || !routes.some((r) => DEV_ROUTE_RE.test(r.route))) return null;

  // Los archivos de arranque de la app (`rootMainFiles`) los necesita toda ruta.
  /** @type {string[]} */
  let shared = [];
  try {
    const build = JSON.parse(fs.readFileSync(path.join(distDir, "build-manifest.json"), "utf-8"));
    shared = [...(build.rootMainFiles ?? []), ...(build.polyfillFiles ?? [])].map((f) => `/_next/${f}`);
  } catch {
    return null;
  }
  return { routes, shared };
}
