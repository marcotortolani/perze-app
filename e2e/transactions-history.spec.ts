import { expect, test, type Page } from "@playwright/test";
import { seedDemoHousehold } from "./helpers";

/**
 * #116 — el panel Historial de /transactions respeta los filtros y deja elegir la vista. Demo, hermético.
 *
 * Mismo procedimiento que `invoicing.spec.ts` (URL ficticia, nunca la base real):
 *
 *   lsof -iTCP:3100 -sTCP:LISTEN   # vacío: si hay un `next dev` con el .env.local real, cortarlo antes
 *   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:9 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=dummy PW_ONLY_DEV=1 \
 *     pnpm e2e e2e/transactions-history.spec.ts --project=mobile-chromium
 *
 * Cualquier pedido a Supabase o a `/api/(fx|prices|instruments)` se aborta y hace fallar el test.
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

/** Las filas de período con movimientos (las vacías están deshabilitadas). */
function periodRows(page: Page) {
  return page.locator("main").getByRole("button", { name: /\d+ movimientos?/ }).and(page.locator(":not([disabled])"));
}

/** Suma de movimientos de todas las filas de período: "12 movimientos" → 12. */
async function totalMovements(page: Page): Promise<number> {
  const texts = await periodRows(page).allTextContents();
  return texts.reduce((sum, text) => sum + Number(/(\d+) movimientos?/.exec(text)?.[1] ?? 0), 0);
}

test.describe("historial de movimientos (#116)", () => {
  test.beforeEach(async ({ page, context }) => {
    const hits: string[] = [];
    await context.route(
      (url) => isSupabaseHost(url.hostname) || /^\/api\/(fx|prices|instruments)(\/|$)/.test(url.pathname),
      (route) => {
        hits.push(`${route.request().method()} ${route.request().url()}`);
        return route.abort();
      },
    );
    await context.routeWebSocket(
      (url) => isSupabaseHost(url.hostname),
      (ws) => ws.close(),
    );
    await seedDemoHousehold(page);
  });

  test("el filtro Tipo: Ingreso cambia los totales del historial y oculta el selector de vista", async ({ page }) => {
    await page.goto("/transactions?view=history");
    await expect(page.getByRole("radio", { name: "Egresos" })).toBeVisible();
    await expect(periodRows(page).first()).toBeVisible();
    const before = await totalMovements(page);
    expect(before).toBeGreaterThan(0);

    await page.getByRole("button", { name: /^Filtros/ }).click();
    await page.getByRole("button", { name: "Ingreso", exact: true }).click();
    await page.getByRole("button", { name: /^Ver \d+ resultado/ }).click();

    // La vista queda fija por el filtro: sin selector, con su leyenda y el chip para quitar el filtro.
    await expect(page.getByRole("radio", { name: "Egresos" })).toHaveCount(0);
    await expect(page.getByText("Ingresos · filtrado por Ingreso")).toBeVisible();
    await expect(page.getByRole("button", { name: "Quitar filtro Ingreso" })).toBeVisible();

    // Solo ingresos: menos movimientos que sin filtro (antes del arreglo el panel seguía sumando todo).
    await expect.poll(() => totalMovements(page)).toBeLessThan(before);
    expect(await totalMovements(page)).toBeGreaterThan(0);

    // Quitar el filtro devuelve el selector.
    await page.getByRole("button", { name: "Quitar filtro Ingreso" }).click();
    await expect(page.getByRole("radio", { name: "Egresos" })).toBeVisible();
  });

  test("la vista elegida vive en la URL y sobrevive al recargar", async ({ page }) => {
    await page.goto("/transactions?view=history");
    await page.getByRole("radio", { name: "Egresos" }).click();
    await expect(page).toHaveURL(/hview=expense/);

    await page.reload();
    await expect(page.getByRole("radio", { name: "Egresos" })).toHaveAttribute("aria-checked", "true");

    // Balance borra el param.
    await page.getByRole("radio", { name: "Balance" }).click();
    await expect(page).not.toHaveURL(/hview=/);
  });

  test("tocar un período aplica su rango a la lista y se puede quitar", async ({ page }) => {
    await page.goto("/transactions?view=history");
    const row = periodRows(page).last();
    await expect(row).toBeVisible();
    await row.click();

    await page.waitForURL(/view=history.*from=\d{4}-\d{2}-\d{2}T.*to=\d{4}-\d{2}-\d{2}T/);
    await expect(page.getByRole("button", { name: "Quitar período aplicado" })).toBeVisible();

    await page.getByRole("button", { name: "Quitar período aplicado" }).click();
    await expect(page).not.toHaveURL(/from=/);
  });

  test("con día de cierre 25, los chips de período del sheet de filtros muestran el rango (#117)", async ({ page }) => {
    await page.goto("/more/settings");
    await page.getByRole("button", { name: /Día de cierre/ }).click();
    await page.getByRole("button", { name: "Día 25" }).click();

    await page.goto("/transactions");
    await page.getByRole("button", { name: /^Filtros/ }).click();
    // "Este mes" pasa a ser el rango del período del hogar ("25 nov – 24 dic"); los chips de rango llevan "–".
    await expect(page.getByRole("button", { name: "Este mes", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^\d{1,2} \S+ – \d{1,2} \S+$/ })).toHaveCount(2);
  });
});
