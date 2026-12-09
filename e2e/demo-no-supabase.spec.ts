import { expect, test } from "@playwright/test";
import { enableModule, seedDemoHousehold } from "./helpers";

/**
 * #052 — el modo demo no hace NINGÚN pedido a Supabase ni a `/api/(fx|prices|instruments)`.
 *
 * Hermético: corre contra una URL ficticia y aborta cualquier pedido a Supabase
 * o a esas rutas desde la primera navegación. Procedimiento (ver el plan):
 *
 *   lsof -iTCP:3100 -sTCP:LISTEN   # vacío: si hay un `next dev` con el .env.local real, cortarlo antes
 *   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:9 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=dummy PW_ONLY_DEV=1 \
 *     pnpm e2e e2e/demo-no-supabase.spec.ts --project=mobile-chromium
 *
 * Nunca inicia sesión ni toca la base real.
 */
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

function isSupabaseHost(hostname: string): boolean {
  return hostname.endsWith(".supabase.co") || hostname === new URL(SUPABASE_URL).hostname;
}

test.beforeAll(() => {
  if (!SUPABASE_URL) throw new Error("NEXT_PUBLIC_SUPABASE_URL tiene que estar definida (URL ficticia).");
  if (new URL(SUPABASE_URL).hostname.endsWith(".supabase.co")) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL apunta a un Supabase real: este e2e solo corre con una URL ficticia.");
  }
});

test("demo sembrado: 0 pedidos HTTP y 0 websockets a Supabase, outbox en 0", async ({ page, context }) => {
  const hits: string[] = [];
  const diagnostics: string[] = [];
  let counting = false;

  // Desde la primera navegación: se aborta siempre, se cuenta solo después del seed
  // (el `getUser()` de `/onboarding` ocurre antes de que exista el demo).
  await context.route(
    (url) => isSupabaseHost(url.hostname) || /^\/api\/(fx|prices|instruments)(\/|$)/.test(url.pathname),
    (route) => {
      if (counting) hits.push(`${route.request().method()} ${route.request().url()}`);
      return route.abort();
    },
  );
  await context.routeWebSocket(
    (url) => isSupabaseHost(url.hostname),
    (ws) => {
      if (counting) hits.push(`WS ${ws.url()}`);
      return ws.close();
    },
  );
  page.on("console", (msg) => {
    if (msg.text().includes("[demo]")) diagnostics.push(`${msg.type()}: ${msg.text()}`);
  });

  await seedDemoHousehold(page);
  counting = true;

  await enableModule(page, "Metas");
  await enableModule(page, "Deudas y cuotas");
  await enableModule(page, "Inversiones");

  for (const path of ["/", "/transactions", "/goals", "/debts", "/currencies", "/investments"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1_500);
  }

  // Deudas e Inversiones en demo cargan vacías, sin error.
  await page.goto("/debts");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("button", { name: "Reintentar" })).toHaveCount(0);

  // Crear una meta (queda local) y forzar un tick del sync.
  await page.goto("/goals");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Crear meta" }).click();
  await page.waitForURL("/goals/new");
  await page.getByPlaceholder("Ej: Viaje a Bariloche").fill("Viaje a Bariloche");
  await page.getByRole("button", { name: "1", exact: true }).click();
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.waitForURL("/goals");
  await expect(page.getByText("Viaje a Bariloche", { exact: true })).toBeVisible();

  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.waitForTimeout(2_000);

  const outboxCount = await page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open("perze");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const req = open.result.transaction("outbox").objectStore("outbox").count();
          req.onerror = () => reject(req.error);
          req.onsuccess = () => resolve(req.result);
        };
      }),
  );

  test.info().annotations.push(...diagnostics.map((d) => ({ type: "demo-log", description: d })));

  expect(hits, `pedidos a Supabase en demo:\n${hits.join("\n")}`).toEqual([]);
  // Un fail-open ("cookie de demo sin sesión sobre una base que no es de demo") es un fallo.
  expect(diagnostics.filter((d) => d.startsWith("error"))).toEqual([]);
  expect(outboxCount).toBe(0);
});
