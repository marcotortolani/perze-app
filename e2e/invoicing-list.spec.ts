import { expect, test, type Page } from "@playwright/test";
import { enableModule, seedDemoHousehold } from "./helpers";

/**
 * #109 (buscador y orden en la URL) y #107 (eliminar factura anulada con Deshacer) en modo demo, hermético.
 *
 * Mismo procedimiento que `invoicing.spec.ts` (URL ficticia, nunca la base real):
 *
 *   lsof -iTCP:3100 -sTCP:LISTEN   # vacío: si hay un `next dev` con el .env.local real, cortarlo antes
 *   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:9 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=dummy PW_ONLY_DEV=1 \
 *     pnpm e2e e2e/invoicing-list.spec.ts --project=mobile-chromium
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

/** Aborta todo pedido a Supabase o a `/api/(fx|prices|instruments)` y devuelve los que se intentaron. */
async function installGuard(page: Page): Promise<string[]> {
  const hits: string[] = [];
  const context = page.context();
  await context.route(
    (url) => isSupabaseHost(url.hostname) || /^\/api\/(fx|prices|instruments)(\/|$)/.test(url.pathname),
    (route) => {
      hits.push(`${route.request().method()} ${route.request().url()}`);
      return route.abort();
    },
  );
  await context.routeWebSocket(
    (url) => isSupabaseHost(url.hostname),
    (ws) => {
      hits.push(`WS ${ws.url()}`);
      return ws.close();
    },
  );
  return hits;
}

/** Demo + módulo Facturación prendido y sembrado (borrador, 0001 emitida, 0002 cobrada), listo en `/invoices`. */
async function openSeededInvoices(page: Page): Promise<void> {
  await seedDemoHousehold(page);
  await enableModule(page, "Facturación");
  // La siembra corre async tras el toggle: navegar antes la cortaría. Se espera su marca en Dexie (con `expect.poll`: `waitForFunction` no espera la promesa que devuelve).
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<boolean>((resolve) => {
            const open = indexedDB.open("perze");
            open.onerror = () => resolve(false);
            open.onsuccess = () => {
              // La marca y las facturas de ejemplo (borrador, 0001, 0002) en la misma lectura.
              const tx = open.result.transaction(["meta", "invoices"]);
              const marker = tx.objectStore("meta").get("demo:invoicing-seeded");
              const rows = tx.objectStore("invoices").getAll();
              tx.onerror = () => resolve(false);
              tx.oncomplete = () => {
                const numbers = (rows.result as Array<{ number: string | null }>).map((r) => r.number);
                resolve(marker.result !== undefined && numbers.includes("0001") && numbers.includes("0002"));
              };
            };
          }),
      ),
    )
    .toBe(true);
}

/**
 * Los datos de ejemplo tienen una factura por sección, así que ni el filtro ni el orden se notan. Esto, directo en
 * el Dexie demo (sin outbox, nada sale del navegador): la 0002 pasa a un cliente con tilde y se suma una pendiente
 * 0009 (clon de la 0001), para que haya dos filas en "Pendientes".
 */
async function diversifyInvoices(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("perze");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(["tags", "invoices"], "readwrite");
          const tags = tx.objectStore("tags");
          const invoices = tx.objectStore("invoices");
          const all = invoices.getAll();
          all.onsuccess = () => {
            const rows = all.result as Array<Record<string, unknown>>;
            const second = rows.find((r) => r.number === "0002");
            const first = rows.find((r) => r.number === "0001");
            if (!second || !first) {
              reject(new Error("faltan las facturas de ejemplo"));
              return;
            }
            const tagId = crypto.randomUUID();
            tags.put({ id: tagId, householdId: second.householdId, name: "Ángela Gómez", color: null, clientRev: 1 });
            invoices.put({ ...second, clientTagId: tagId });
            invoices.put({ ...first, id: crypto.randomUUID(), number: "0009" });
          };
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
}

test("buscar sin tilde, abrir una factura y cerrar conserva q y el filtro", async ({ page }) => {
  const hits = await installGuard(page);
  await openSeededInvoices(page);
  await diversifyInvoices(page);
  await page.goto("/invoices");

  const search = page.getByRole("textbox", { name: "Buscar cliente, número o importe" });
  await expect(page.getByRole("button", { name: /^Factura 0001/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Factura 0002/ })).toBeVisible();

  // "angela gomez" (sin tilde ni mayúsculas) encuentra a "Ángela Gómez": queda solo la 0002.
  await search.fill("angela gomez");
  await expect(page.getByRole("button", { name: /^Factura 0001/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Factura 0002/ })).toBeVisible();
  // `q` se escribe a la URL con debounce de 300 ms.
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("angela gomez");

  await page.getByRole("button", { name: /^Factura 0002/ }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("invoice")).not.toBeNull();
  // Abrir una factura conserva `q`.
  expect(new URL(page.url()).searchParams.get("q")).toBe("angela gomez");

  await page.getByRole("button", { name: "Volver" }).last().click();
  await expect.poll(() => new URL(page.url()).searchParams.get("invoice")).toBeNull();
  expect(new URL(page.url()).searchParams.get("q")).toBe("angela gomez");
  await expect(search).toHaveValue("angela gomez");
  await expect(page.getByRole("button", { name: /^Factura 0002/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Factura 0001/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Factura 0009/ })).toHaveCount(0);

  expect(hits, `pedidos a Supabase en demo:\n${hits.join("\n")}`).toEqual([]);
});

test("el orden elegido va a ?sort= y sobrevive a recargar", async ({ page }) => {
  const hits = await installGuard(page);
  await openSeededInvoices(page);
  await diversifyInvoices(page);
  await page.goto("/invoices");

  // Las dos pendientes (0001 y 0009) son las únicas de la misma sección: ahí se ve el orden.
  const pendingNumbers = () =>
    page
      .getByRole("button", { name: /^Factura (0001|0009)/ })
      .allTextContents()
      .then((texts) => texts.map((text) => /Factura (0001|0009)/.exec(text)?.[1] ?? text));

  await expect(page.getByRole("button", { name: /^Factura 0009/ })).toBeVisible();
  await page.getByRole("button", { name: /^Ordenar:/ }).click();
  await page.getByRole("radio", { name: /Número.*Menor a mayor/ }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("sort")).toBe("number-asc");
  await expect.poll(pendingNumbers).toEqual(["0001", "0009"]);

  await page.reload();
  expect(new URL(page.url()).searchParams.get("sort")).toBe("number-asc");
  await expect(page.getByRole("button", { name: /^Ordenar: Número ↑/ })).toBeVisible();
  await expect.poll(pendingNumbers).toEqual(["0001", "0009"]);

  // Volver al orden por defecto (Número, mayor a menor) limpia `?sort=` y la lista queda al revés, también tras recargar.
  await page.getByRole("button", { name: /^Ordenar:/ }).click();
  await page.getByRole("radio", { name: /Número.*Mayor a menor/ }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("sort")).toBeNull();
  await page.reload();
  await expect.poll(pendingNumbers).toEqual(["0009", "0001"]);

  expect(hits, `pedidos a Supabase en demo:\n${hits.join("\n")}`).toEqual([]);
});

test("anular y eliminar con Deshacer; emitida y cobrada no se eliminan", async ({ page }) => {
  const hits = await installGuard(page);
  await openSeededInvoices(page);
  await page.goto("/invoices");

  const toasts = page.locator("[data-sonner-toast]");
  const deleteButton = page.getByRole("button", { name: "Eliminar factura" });

  // Cobrada (0002): se ofrece deshacer el cobro, nunca eliminar.
  await page.getByRole("button", { name: /^Factura 0002/ }).click();
  await expect(page.getByRole("button", { name: "Deshacer cobro" })).toBeVisible();
  await expect(deleteButton).toHaveCount(0);
  await page.getByRole("button", { name: "Volver" }).last().click();
  await expect.poll(() => new URL(page.url()).searchParams.get("invoice")).toBeNull();

  // Emitida (0001): tampoco.
  await page.getByRole("button", { name: /^Factura 0001/ }).click();
  await expect(page.getByRole("button", { name: "Se cobró" })).toBeVisible();
  await expect(deleteButton).toHaveCount(0);

  // Anular: un solo toast con Deshacer; el detalle ya ofrece "Eliminar factura".
  await page.getByRole("button", { name: "Anular", exact: true }).click();
  await expect(toasts).toHaveCount(1);
  await expect(toasts.first()).toContainText("Factura 0001 anulada.");
  await expect(deleteButton).toBeVisible();

  // Deshacer la anulación vuelve a emitida: se va "Eliminar factura".
  await toasts.first().getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByRole("button", { name: "Se cobró" })).toBeVisible();
  await expect(deleteButton).toHaveCount(0);

  // Anular de nuevo y eliminar: el aviso de eliminar reemplaza al de anular (un solo toast).
  await page.getByRole("button", { name: "Anular", exact: true }).click();
  await expect(deleteButton).toBeVisible();
  await deleteButton.click();
  await expect(toasts.filter({ hasText: "Factura eliminada." })).toHaveCount(1);
  await expect(toasts.filter({ hasText: "anulada" })).toHaveCount(0);
  await expect.poll(() => toasts.count()).toBe(1);
  // Se cierra el detalle y la factura ya no está entre las pendientes.
  await expect.poll(() => new URL(page.url()).searchParams.get("invoice")).toBeNull();
  await expect(page.getByRole("button", { name: /^Factura 0001/ })).toHaveCount(0);

  // Deshacer la eliminación la restaura (anulada, en su sección).
  await toasts.first().getByRole("button", { name: "Deshacer" }).click();
  await page.getByRole("button", { name: "Ver", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Factura 0001/ })).toBeVisible();

  // Eliminarla de nuevo: desaparece de la lista.
  await page.getByRole("button", { name: /^Factura 0001/ }).click();
  await expect(page.getByRole("button", { name: "Deshacer anulación" })).toBeVisible();
  await page.getByRole("button", { name: "Eliminar factura" }).click();
  await expect(page.getByRole("button", { name: /^Factura 0001/ })).toHaveCount(0);
  await expect(page.getByText("Anuladas")).toHaveCount(0);

  expect(hits, `pedidos a Supabase en demo:\n${hits.join("\n")}`).toEqual([]);
});
