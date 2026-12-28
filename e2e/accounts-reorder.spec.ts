import { test, expect, type Locator, type Page } from "@playwright/test";
import { seedDemoHousehold } from "./helpers";

const SORTABLE = "[data-account-sortable]";

/** Cuentas de la moneda base, en el orden en que se ven (el primer grupo de la lista). */
async function names(group: Locator): Promise<string[]> {
  return group.locator(SORTABLE).evaluateAll((els) => els.map((e) => e.getAttribute("data-account-sortable") ?? ""));
}

async function openAccounts(page: Page): Promise<Locator> {
  // Sin esto el redirect a A1 puede llegar justo cuando `seedDemoHousehold` toca el botón de demo.
  await page.addInitScript(() => localStorage.setItem("perze-saw-welcome", "1"));
  await seedDemoHousehold(page);
  // El home con datos: recién ahí el household de demo está guardado y `/accounts` no rebota al onboarding.
  await page.getByText("Patrimonio neto").first().waitFor({ state: "visible" });
  await page.goto("/accounts");
  const group = page.locator("[data-account-group]").first();
  await group.locator(SORTABLE).nth(1).waitFor({ state: "visible" });
  return group;
}

async function center(row: Locator) {
  const box = await row.boundingBox();
  if (!box) throw new Error("fila sin caja");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Dedo real vía CDP: `page.touchscreen` solo sabe hacer tap. */
async function touch(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return {
    down: (x: number, y: number) => cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] }),
    move: (x: number, y: number) => cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] }),
    up: () => cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }),
  };
}

/** #137 — reordenar cuentas sin asa visible: mantener presionado y arrastrar. */
test.describe("cuentas: reordenar en mobile", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("mantener presionado y arrastrar reordena, no abre el detalle y persiste tras recargar", async ({ page }) => {
    const group = await openAccounts(page);
    const before = await names(group);
    const from = await center(group.locator(SORTABLE).nth(0));
    const to = await center(group.locator(SORTABLE).nth(1));

    const finger = await touch(page);
    await finger.down(from.x, from.y);
    await expect(group.locator("[data-lifted]")).toHaveCount(1);
    for (let i = 1; i <= 8; i++) await finger.move(from.x, from.y + ((to.y - from.y) * i) / 8);
    await finger.up();

    const expected = [before[1], before[0], ...before.slice(2)];
    await expect.poll(() => names(group)).toEqual(expected);
    await expect(page).toHaveURL(/\/accounts$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.reload();
    await group.locator(SORTABLE).nth(1).waitFor({ state: "visible" });
    expect(await names(group)).toEqual(expected);
  });

  test("arrastrar sin mantener presionado hace scroll y no reordena", async ({ page }) => {
    const group = await openAccounts(page);
    const before = await names(group);
    const from = await center(group.locator(SORTABLE).nth(1));

    const finger = await touch(page);
    await finger.down(from.x, from.y);
    for (let i = 1; i <= 8; i++) await finger.move(from.x, from.y - i * 15);
    await page.waitForTimeout(500);
    await expect(group.locator("[data-lifted]")).toHaveCount(0);
    await finger.up();

    await expect.poll(async () => (await center(group.locator(SORTABLE).nth(1))).y).toBeLessThan(from.y - 40);
    expect(await names(group)).toEqual(before);
    await expect(page).toHaveURL(/\/accounts$/);
  });

  test("el tap corto abre el detalle", async ({ page }) => {
    const group = await openAccounts(page);
    await group.locator(SORTABLE).first().tap();
    await expect(page).toHaveURL(/\/accounts\?account=/);
  });

  test("mantener presionado y soltar sin mover abre el menú para mover la cuenta", async ({ page }) => {
    const group = await openAccounts(page);
    const before = await names(group);
    const from = await center(group.locator(SORTABLE).first());

    const finger = await touch(page);
    await finger.down(from.x, from.y);
    await expect(group.locator("[data-lifted]")).toHaveCount(1);
    await finger.up();

    await page.getByRole("dialog").getByRole("button", { name: "Mover hacia abajo" }).click();
    await expect.poll(() => names(group)).toEqual([before[1], before[0], ...before.slice(2)]);
    await expect(page).toHaveURL(/\/accounts$/);
  });

  test("con teclado: el botón Reordenar de la fila abre el mismo menú", async ({ page }) => {
    const group = await openAccounts(page);
    const before = await names(group);

    const trigger = group.getByRole("button", { name: /^Reordenar / }).nth(1);
    // Sin foco no ocupa lugar en la fila: esa es la razón de ser del cambio.
    expect((await trigger.boundingBox())?.width).toBeLessThanOrEqual(1);
    await trigger.focus();
    expect((await trigger.boundingBox())?.width).toBeGreaterThanOrEqual(44);
    await page.keyboard.press("Enter");

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(`Posición 2 de ${before.length}`)).toBeVisible();
    await dialog.getByRole("button", { name: "Mover hacia arriba" }).press("Enter");
    await expect.poll(() => names(group)).toEqual([before[1], before[0], ...before.slice(2)]);
    await expect(dialog.getByText(`Posición 1 de ${before.length}`)).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Mover hacia arriba" })).toHaveCount(0);
  });
});

test.describe("cuentas: reordenar en desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });

  test("mantener presionado con el mouse y arrastrar reordena la grilla; el click abre el detalle", async ({ page }) => {
    const group = await openAccounts(page);
    const before = await names(group);
    const from = await center(group.locator(SORTABLE).nth(0));
    const to = await center(group.locator(SORTABLE).nth(1));

    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await expect(group.locator("[data-lifted]")).toHaveCount(1);
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();

    await expect.poll(() => names(group)).toEqual([before[1], before[0], ...before.slice(2)]);
    await expect(page).toHaveURL(/\/accounts$/);

    await group.locator(SORTABLE).first().click();
    await expect(page).toHaveURL(/\/accounts\?account=/);
  });

  test("las flechas de la tarjeta siguen moviendo la cuenta, también con un click lento", async ({ page }) => {
    const group = await openAccounts(page);
    const before = await names(group);
    await group.locator(SORTABLE).first().getByRole("button", { name: "Mover hacia abajo" }).click({ delay: 600 });
    await expect.poll(() => names(group)).toEqual([before[1], before[0], ...before.slice(2)]);
    await expect(page).toHaveURL(/\/accounts$/);
  });
});
