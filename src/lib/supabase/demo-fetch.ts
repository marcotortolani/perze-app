import { ensureDemoDbFlag, hasDemoCookieWithoutSession, isLocalDemoData } from "@/lib/demo/demo-session";

/**
 * #052 — guardia del `fetch` de supabase-js. Se pasa SIEMPRE como
 * `global.fetch` y decide en cada pedido; con login real (sin cookie de
 * demo) es un passthrough puro.
 *
 * - Señal fuerte (datos de demo locales): `GET`/`HEAD` a `/rest/v1/*` → `200 []`
 *   (o `406 PGRST116` si pidió un objeto); el resto → `400 PERZE_DEMO`.
 * - Señal débil sola (cookie de demo sin sesión, pero la base NO es de demo):
 *   el pedido sale (fail-open) y se registra un error. Un `[]` sintético
 *   haría que el pull podara datos reales (C02).
 * - Marca todavía sin calcular: se calcula antes de decidir (lectura local).
 */
let authPassthroughDepth = 0;
let failOpenLogged = false;

/** Tope de la ventana: si `fn` cuelga, el passthrough se cierra solo (no queda abierto para siempre). */
export const AUTH_PASSTHROUGH_TIMEOUT_MS = 30_000;

/** Deja salir los pedidos a `/auth/v1/*` iniciados por el usuario (registrarse desde el demo, C03). */
export async function withAuthPassthrough<T>(fn: () => Promise<T>): Promise<T> {
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    authPassthroughDepth--;
  };
  authPassthroughDepth++;
  const timer = setTimeout(release, AUTH_PASSTHROUGH_TIMEOUT_MS);
  try {
    return await fn();
  } finally {
    clearTimeout(timer);
    release();
  }
}

/** Solo para tests: el aviso de fail-open se loguea una vez por carga. */
export function resetFailOpenLogForTests(): void {
  failOpenLogged = false;
}

function requestUrl(input: RequestInfo | URL): URL {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  return new URL(raw, "http://localhost");
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

export async function demoGuardedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (!hasDemoCookieWithoutSession()) return fetch(input, init);

  // Marca sin calcular (primer pedido tras recargar): se calcula ANTES de
  // decidir, así ni el primer pedido de un demo se escapa. Es una lectura local.
  await ensureDemoDbFlag();

  if (!isLocalDemoData()) {
    if (!failOpenLogged) {
      failOpenLogged = true;
      console.error("[demo] cookie de demo sin sesión sobre una base que no es de demo: no se bloquea");
    }
    return fetch(input, init);
  }

  const url = requestUrl(input);
  if (url.pathname.startsWith("/auth/v1/") && authPassthroughDepth > 0) return fetch(input, init);

  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  if ((method === "GET" || method === "HEAD") && url.pathname.startsWith("/rest/v1/")) {
    const accept = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)).get("accept") ?? "";
    if (accept.includes("application/vnd.pgrst.object+json")) {
      return json(406, { code: "PGRST116", message: "demo: no rows", details: null, hint: null });
    }
    return json(200, []);
  }
  return json(400, { code: "PERZE_DEMO", message: "demo mode: no remote calls" });
}
