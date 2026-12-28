import { expect, test, type Page } from "@playwright/test";
import { seedDemoHousehold } from "./helpers";

/** #135 — entre 1024 y 1279 la sidebar es un riel y el detalle entra en split. */
test.use({ viewport: { width: 1024, height: 768 }, isMobile: false, hasTouch: false });

async function openRecord(page: Page, path: "/accounts" | "/transactions") {
  await page.goto(path);
  // Una cuenta del seed (`/accounts`) o la primera fila con importe (`/transactions`).
  const row =
    path === "/accounts"
      ? page.locator("main").getByText("Brou Débito", { exact: true })
      : page.locator("main").getByRole("button", { name: /\$/ }).first();
  await row.click();
  await page.waitForURL(path === "/accounts" ? /account=/ : /tx=/);
}

/** Anchos de las dos columnas del `MasterDetailSplit`. */
async function columnWidths(page: Page) {
  const grid = page.locator('main [class*="grid-cols-[minmax(360px"]');
  await expect(grid).toBeVisible();
  return grid.evaluate((el) => Array.from(el.children, (child) => Math.round(child.getBoundingClientRect().width)));
}

for (const path of ["/accounts", "/transactions"] as const) {
  test(`split at 1024 on ${path}`, async ({ page }) => {
    await seedDemoHousehold(page);
    await openRecord(page, path);
    const [list, detail] = await columnWidths(page);
    console.log(`#135 1024 ${path}: list ${list}px, detail ${detail}px`);
    expect(list).toBeGreaterThanOrEqual(360);
    expect(detail).toBeGreaterThanOrEqual(480);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}

test("rail is usable with the keyboard", async ({ page }) => {
  await seedDemoHousehold(page);
  const toggle = page.getByRole("button", { name: "Expandir navegación" });
  await expect(toggle).toBeVisible();
  await toggle.focus();
  await page.keyboard.press("Tab"); // agregar
  await page.keyboard.press("Tab"); // Inicio
  await page.keyboard.press("Tab"); // Movimientos
  const item = page.locator("aside").getByRole("link", { name: "Movimientos" });
  await expect(item).toBeFocused();
  await expect(page.locator('[data-slot="tooltip-content"][data-open]')).toHaveText("Movimientos");

  await toggle.focus();
  await page.keyboard.press("Enter");
  const collapse = page.getByRole("button", { name: "Contraer navegación" });
  await expect(collapse).toHaveAttribute("aria-expanded", "true");
  await expect(collapse).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Escape");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
});

test.describe("at 1280", () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  test("shows the full sidebar with no toggle", async ({ page }) => {
    await seedDemoHousehold(page);
    await expect(page.locator("aside").getByRole("link", { name: "Movimientos" })).toBeVisible();
    await expect(page.getByRole("button", { name: /navegación/ })).toHaveCount(0);
    expect((await page.locator("aside").boundingBox())?.width).toBe(248);
  });
});
