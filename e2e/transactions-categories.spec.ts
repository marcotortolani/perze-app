import { expect, test, type Page } from "@playwright/test";
import { seedDemoHousehold } from "./helpers";

/**
 * #133 — vista "Por categoría" de Movimientos, en demo. Mismo procedimiento hermético que
 * `transactions-history.spec.ts` (URL ficticia, nunca la base real):
 *
 *   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:9 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=dummy PW_ONLY_DEV=1 \
 *     pnpm e2e e2e/transactions-categories.spec.ts --project=mobile-chromium
 *
 * El rango personalizado en la URL cubre todo el demo, así el resultado no depende del día del mes.
 * Cualquier pedido a Supabase o a `/api/(fx|prices|instruments)` se aborta y hace fallar el test.
 */
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const RANGE = "range=custom&from=2020-01-01T03:00:00.000Z&to=2100-01-01T03:00:00.000Z";

function isSupabaseHost(hostname: string): boolean {
  return hostname.endsWith(".supabase.co") || hostname === new URL(SUPABASE_URL).hostname;
}

test.beforeAll(() => {
  if (!SUPABASE_URL) throw new Error("NEXT_PUBLIC_SUPABASE_URL tiene que estar definida (URL ficticia).");
  if (new URL(SUPABASE_URL).hostname.endsWith(".supabase.co")) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL apunta a un Supabase real: este e2e solo corre con una URL ficticia.");
  }
});

const panel = (page: Page) => page.getByTestId("categories-panel");
/** Las filas del ranking: botones con su porcentaje. */
const rows = (page: Page) => panel(page).getByRole("button", { name: /\d ?%/ });
const row = (page: Page, name: string) => panel(page).getByRole("button", { name: new RegExp(`^${name}.*%`) });

/** "Ver N resultados" del sheet de filtros: cuántos movimientos deja la lista. */
async function listCount(page: Page): Promise<number> {
  await page.getByRole("button", { name: /^Filtros/ }).click();
  const apply = page.getByRole("button", { name: /^Ver \d+ resultado/ });
  const count = Number(/\d+/.exec(await apply.innerText())?.[0]);
  await apply.click();
  await expect(apply).toBeHidden();
  return count;
}

async function openView(page: Page): Promise<void> {
  await page.goto(`/transactions?view=categories&${RANGE}`);
  await expect(row(page, "Supermercado")).toBeVisible();
}

test.describe("movimientos por categoría (#133)", () => {
  let hits: string[] = [];
  test.afterEach(() => expect(hits).toEqual([]));

  test.beforeEach(async ({ page, context }) => {
    hits = [];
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
    // El seed del demo reparte con `Math.random`: con semilla fija, Supermercado siempre trae subcategorías.
    await page.addInitScript(() => {
      let seed = 133;
      Math.random = () => {
        seed = (seed * 48271) % 2147483647;
        return seed / 2147483647;
      };
    });
    await seedDemoHousehold(page);
  });

  test("el chip abre y cierra la vista", async ({ page }) => {
    await page.goto("/transactions");
    const chip = page.getByRole("button", { name: "Por categoría", exact: true });
    await chip.click();
    await expect(page).toHaveURL(/view=categories/);
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    await expect(panel(page)).toBeVisible();
    await chip.click();
    await expect(page).not.toHaveURL(/view=/);
    await expect(panel(page)).toHaveCount(0);
  });

  test("entrar a una categoría filtra la lista, muestra sus subcategorías y se puede volver", async ({ page }) => {
    await openView(page);
    const all = await listCount(page);
    const categories = await rows(page).count();

    await row(page, "Supermercado").click();
    await expect(page).toHaveURL(/cat=/);
    // El rango de fecha no se toca.
    await expect(page).toHaveURL(/range=custom&from=2020.*to=2100/);
    await expect(panel(page).getByRole("heading", { name: "Supermercado" })).toBeVisible();
    await expect(row(page, "Sin subcategoría")).toBeVisible();
    expect(await rows(page).count()).toBeGreaterThan(1);
    const focused = await listCount(page);
    expect(focused).toBeLessThan(all);

    // Elegir el gasto directo del padre acota más la lista; tocarlo otra vez lo quita.
    await row(page, "Sin subcategoría").click();
    await expect(page).toHaveURL(/sub=/);
    await expect(panel(page).locator("[aria-current='true']")).toContainText("Sin subcategoría");
    expect(await listCount(page)).toBeLessThan(focused);
    await row(page, "Sin subcategoría").click();
    await expect(page).not.toHaveURL(/sub=/);

    await panel(page).getByRole("button", { name: "Volver a todas las categorías" }).click();
    await expect(page).not.toHaveURL(/cat=/);
    await expect(rows(page)).toHaveCount(categories);
    expect(await listCount(page)).toBe(all);
  });

  test("cerrar la vista deja el foco como chip removible", async ({ page }) => {
    await openView(page);
    await row(page, "Supermercado").click();
    await expect(page).toHaveURL(/cat=/);
    await page.getByRole("button", { name: "Por categoría", exact: true }).click();
    await expect(page).not.toHaveURL(/view=/);
    await expect(page).toHaveURL(/cat=/);

    await page.getByRole("button", { name: "Quitar filtro Supermercado" }).click();
    await expect(page).not.toHaveURL(/cat=/);
    await expect(page).toHaveURL(/range=custom/);
  });

  test("abrir Calendario quita el foco", async ({ page }) => {
    await openView(page);
    await row(page, "Supermercado").click();
    await row(page, "Sin subcategoría").click();
    await expect(page).toHaveURL(/sub=/);

    await page.getByRole("button", { name: "Calendario", exact: true }).click();
    await expect(page).toHaveURL(/view=calendar/);
    await expect(page).not.toHaveURL(/cat=|sub=/);
  });

  test("Tipo: Ingreso avisa que no hay gastos y ofrece verlos", async ({ page }) => {
    await openView(page);
    await page.getByRole("button", { name: /^Filtros/ }).click();
    await page.getByRole("button", { name: "Ingreso", exact: true }).click();
    await page.getByRole("button", { name: /^Ver \d+ resultado/ }).click();

    await expect(panel(page).getByText("Esta vista muestra solo gastos", { exact: false })).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
    await panel(page).getByRole("button", { name: "Ver gastos" }).click();
    await expect(row(page, "Supermercado")).toBeVisible();
  });

  test("un filtro que no es de fecha cambia el ranking", async ({ page }) => {
    await openView(page);
    const before = await rows(page).allInnerTexts();

    await page.getByRole("button", { name: /^Filtros/ }).click();
    await page.getByRole("button", { name: /^UYU/ }).click();
    await page.getByRole("checkbox", { name: /Efectivo/ }).click();
    await page.getByRole("button", { name: /^Ver \d+ resultado/ }).click();

    await expect(panel(page).getByRole("button", { name: "Quitar filtro Efectivo" })).toBeVisible();
    await expect.poll(async () => (await rows(page).allInnerTexts()).join("|")).not.toBe(before.join("|"));
  });

  test("el gráfico se puede ver como tabla", async ({ page }) => {
    await openView(page);
    await expect(panel(page).getByRole("table")).toHaveCount(0);
    await panel(page).getByRole("button", { name: "Ver como tabla" }).click();
    const table = panel(page).getByRole("table");
    await expect(table.getByRole("columnheader", { name: "Categoría" })).toBeVisible();
    await expect(table.getByRole("cell", { name: "Supermercado" })).toBeVisible();
  });
});
