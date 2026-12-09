import { expect, test } from "@playwright/test";
import { enableModule, seedDemoHousehold } from "./helpers";

/**
 * #072 — Facturación de punta a punta en modo demo, hermético.
 *
 * Mismo procedimiento que `demo-no-supabase.spec.ts` (URL ficticia, nunca la base real):
 *
 *   lsof -iTCP:3100 -sTCP:LISTEN   # vacío: si hay un `next dev` con el .env.local real, cortarlo antes
 *   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:9 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=dummy PW_ONLY_DEV=1 \
 *     pnpm e2e e2e/invoicing.spec.ts e2e/demo-no-supabase.spec.ts --project=mobile-chromium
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

test("facturación en demo: datos de ejemplo, cobro, pago parcial del IVA, deshacer y bloqueo de la pata", async ({ page, context }) => {
  const hits: string[] = [];
  const diagnostics: string[] = [];
  let counting = false;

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

  // 1. Prender el módulo: aparecen los datos de ejemplo.
  await enableModule(page, "Facturación");
  // La siembra corre async tras el toggle: navegar antes la cortaría. Se espera su marca en Dexie.
  await page.waitForFunction(
    () =>
      new Promise<boolean>((resolve) => {
        const open = indexedDB.open("perze");
        open.onerror = () => resolve(false);
        open.onsuccess = () => {
          const req = open.result.transaction("meta").objectStore("meta").get("demo:invoicing-seeded");
          req.onerror = () => resolve(false);
          req.onsuccess = () => resolve(req.result !== undefined);
        };
      }),
  );
  await page.goto("/invoices");
  await expect(page.getByText("Pendiente de cobro")).toBeVisible();
  await expect(page.getByText("Factura 0001")).toBeVisible();
  await expect(page.getByText("Factura 0002")).toBeVisible();
  await expect(page.getByText("IVA a pagar")).toBeVisible();
  await expect(page.getByText("A pagar a Socia Ejemplo")).toBeVisible();

  // 2. Nueva factura: número, cliente, fecha, cuenta, neto y tasa.
  await page.getByRole("button", { name: "Nueva factura" }).click();
  await page.waitForURL("/invoices/new");
  await page.getByRole("button", { name: /^Número/ }).click();
  await page.getByPlaceholder("Ej: 0044").fill("0003");
  await page.getByRole("button", { name: "Listo" }).click();
  await page.getByRole("button", { name: /^Cliente/ }).click();
  await page.getByText("Cliente Ejemplo", { exact: true }).click();
  await page.getByRole("button", { name: /^Fecha/ }).click();
  await page.getByText("Hoy", { exact: true }).click();
  await page.getByRole("button", { name: /^Neto de la factura/ }).click();
  for (const digit of ["1", "0", "0", "0"]) await page.getByRole("button", { name: digit, exact: true }).click();
  await page.getByRole("button", { name: "Listo" }).click();
  await page.getByRole("radio", { name: "22 %" }).click();
  await page.getByRole("button", { name: "Guardar factura" }).click();
  await page.waitForURL(/\/invoices/);
  await expect(page.getByText("Factura guardada.")).toBeVisible();

  // 3. Se cobró: el IVA a pagar suma el de la factura nueva (4.400 de ejemplo + 220).
  await page.getByRole("button", { name: /^Factura 0003/ }).click();
  await page.getByRole("button", { name: "Se cobró" }).click();
  // La hoja informa qué pasa en las cuentas (con el IVA de la factura nueva) y "Confirmar" cobra.
  const sheet = page.getByRole("dialog", { name: /Se cobró la factura 0003/ });
  await expect(sheet.getByText("IVA a pagar")).toBeVisible();
  await expect(sheet.getByText("+ $U 220,00", { exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: "Confirmar" }).click();
  await expect(page.getByText(/Factura 0003 cobrada/)).toBeVisible();
  await page.goBack();

  // 4. "A pagar": IVA acumulado (4.400 de ejemplo + 220 de la factura nueva) y parte de la socia.
  const taxRow = page.getByRole("button", { name: /IVA a pagar/ });
  await expect(taxRow).toBeVisible();
  await expect(taxRow).toContainText("4.620,00");
  await expect(page.getByRole("button", { name: /A pagar a Socia Ejemplo/ })).toBeVisible();

  // 5. Pagar parte del IVA (100 de 4.620) y deshacer el pago.
  await page.getByRole("button", { name: "Pagar", exact: true }).first().click();
  await page.getByRole("button", { name: /^Cambiar el monto/ }).click();
  for (const digit of ["1", "0", "0"]) await page.getByRole("button", { name: digit, exact: true }).click();
  await page.getByRole("button", { name: "Listo" }).click();
  await page.getByRole("button", { name: /^Pagar .*100,00/ }).click();
  const paidToast = page.locator("[data-sonner-toast]", { hasText: "Pagaste" });
  await expect(paidToast).toBeVisible();
  await expect(taxRow).toContainText("4.520,00");
  // #076: the toast action is drawn 24 px tall but its hit area reaches 44×44.
  const undoButton = paidToast.getByRole("button", { name: "Deshacer" });
  const measureHitArea = () => undoButton.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const hits = (x: number, y: number) => el.contains(document.elementFromPoint(x, y));
    let top = cy, bottom = cy;
    while (hits(cx, top - 1)) top -= 1;
    while (hits(cx, bottom + 1)) bottom += 1;
    let left = r.left, right = r.right;
    while (hits(left - 1, cy)) left -= 1;
    while (hits(right + 1, cy)) right += 1;
    return { visualHeight: r.height, height: bottom - top + 1, width: right - left + 1 };
  });
  // Polls because hit-testing is unreliable while the toast's entry animation runs.
  await expect.poll(async () => (await measureHitArea()).height).toBeGreaterThanOrEqual(44);
  const hitArea = await measureHitArea();
  expect(hitArea.visualHeight).toBeLessThan(44);
  expect(hitArea.width).toBeGreaterThanOrEqual(44);
  await undoButton.click();
  await expect(taxRow).toContainText("4.620,00");

  // 6. Un movimiento generado por la factura no se borra desde Movimientos: el aviso lleva a "Ver factura".
  await page.goto("/transactions");
  await page.getByRole("button", { name: /Facturación.*1\.000,00/ }).first().click();
  // "Convertir en ajuste" cambia el tipo del movimiento: la guarda del repo lo rechaza.
  await page.getByRole("button", { name: "Convertir en ajuste de saldo" }).click();
  const lockedToast = page.locator("[data-sonner-toast]", { hasText: "lo generó la factura 0003" });
  await expect(lockedToast).toBeVisible();
  await lockedToast.getByRole("button", { name: "Ver factura" }).click();
  await page.waitForURL(/\/invoices\?invoice=/);
  await expect(page.getByText("Cobrada el")).toBeVisible();

  // Todo fue local: nada llegó a Supabase y el outbox quedó vacío.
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

  expect(hits, `pedidos a Supabase en demo:\n${hits.join("\n")}`).toEqual([]);
  expect(diagnostics.filter((d) => d.startsWith("error"))).toEqual([]);
  expect(outboxCount).toBe(0);
});
