import { getDb } from "../db/client";
import { DEMO_USER_ID as USER_ID } from "../demo-user";
import { withoutOutbox } from "../offline/outbox";
import { accountsRepo } from "../repos/accounts-repo";
import { invoicePartnersRepo } from "../repos/invoice-partners-repo";
import { invoicesRepo, type InvoiceLabels } from "../repos/invoices-repo";
import { tagsRepo } from "../repos/tags-repo";
import { todayIso } from "../repos/ids";
import { localDayIso } from "../dates/today";
import type { AccountRow, HouseholdRow } from "../db/schema";

/** Marca de "ya sembrado" en `meta`; el prefijo `demo:` hace que `clearHousehold` y `exitDemoMode` la borren. */
const SEEDED_KEY = "demo:invoicing-seeded";

const TAX_RATE_BPS = 2200;

function daysAgoDay(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return localDayIso(d);
}

/**
 * Cuenta de cobro de la demo: una compartida del hogar, de liquidez y en la moneda base. Si no hay
 * ninguna (las facturas solo cobran en cuentas compartidas), se crea una.
 */
async function ensureSharedCollectionAccount(household: HouseholdRow): Promise<AccountRow> {
  const accounts = await accountsRepo.list(household.id);
  const existing = accounts.find(
    (a) => a.visibility === "household" && a.archivedAt === null && a.kind !== "payable" && a.currencyCode === household.baseCurrency
  );
  if (existing) return existing;
  return accountsRepo.create({
    householdId: household.id,
    ownerId: USER_ID,
    name: "Cuenta compartida",
    kind: "checking",
    institutionId: null,
    countryCode: household.baseCountry,
    currencyCode: household.baseCurrency,
    openingBalance: 0n,
    openingDate: daysAgoDay(60),
    creditLimit: null,
    statementDay: null,
    dueDay: null,
    interestRate: null,
    termMonths: null,
    includeInNetWorth: true,
    visibility: "household",
    color: null,
    icon: null,
    archivedAt: null,
    createdBy: USER_ID,
  });
}

/** Siembras en vuelo por hogar: un doble toggle comparte la misma promesa en vez de sembrar dos veces. */
const inFlight = new Map<string, Promise<boolean>>();

async function seed(household: HouseholdRow, labels: InvoiceLabels): Promise<boolean> {
  const db = getDb();
  // Todo o nada: una sola transacción con las tablas que tocan los repos anidados. Si algo falla (o se
  // cierra la pestaña) no queda nada ni la marca, y la próxima vez se siembra completo. Es segura porque
  // la cuenta de cobro está en la moneda base, así que `collect` resuelve el FX sin red ni timers.
  return withoutOutbox(() =>
    db.transaction("rw", [db.accounts, db.tags, db.invoicePartners, db.invoices, db.transactions, db.transactionTags, db.categories, db.outbox, db.meta], async () => {
      if ((await db.meta.get(SEEDED_KEY)) !== undefined) return false;

      const account = await ensureSharedCollectionAccount(household);
      const client = await tagsRepo.create(household.id, "Cliente Ejemplo");
      const partner = await invoicePartnersRepo.create({ householdId: household.id, name: "Socia Ejemplo", defaultShareBps: 5000, createdBy: USER_ID });

      const base = { taxOverride: null, note: null } as const;
      // Borrador: le faltan campos para emitirse (sin número, fecha, cuenta ni tasa).
      await invoicesRepo.create(household.id, USER_ID, {
        ...base,
        number: null,
        clientTagId: client.id,
        issuedOn: null,
        accountId: null,
        netAmount: 500_000n,
        taxRateBps: null,
        partnerId: null,
        partnerShareBps: null,
      });
      // Pendiente: completa, sin cobrar.
      await invoicesRepo.create(household.id, USER_ID, {
        ...base,
        number: "0001",
        clientTagId: client.id,
        issuedOn: daysAgoDay(12),
        accountId: account.id,
        netAmount: 1_000_000n,
        taxRateBps: TAX_RATE_BPS,
        partnerId: null,
        partnerShareBps: null,
      });
      // Cobrada, con socio: deja ingreso propio, IVA a pagar y parte de la socia.
      const collected = await invoicesRepo.create(household.id, USER_ID, {
        ...base,
        number: "0002",
        clientTagId: client.id,
        issuedOn: daysAgoDay(30),
        accountId: account.id,
        netAmount: 2_000_000n,
        taxRateBps: TAX_RATE_BPS,
        partnerId: partner.id,
        partnerShareBps: partner.defaultShareBps,
      });
      await invoicesRepo.collect(collected.id, { household, userId: USER_ID, collectedOn: todayIso(), labels });

      await db.meta.put({ key: SEEDED_KEY, value: true });
      return true;
    })
  );
}

/**
 * Datos de ejemplo de Facturación para el modo demo: un cliente, un socio y tres facturas (borrador,
 * pendiente y cobrada). La cobrada pasa por `invoicesRepo.collect`, así que sus movimientos y pasivos
 * salen de la misma lógica que el cobro real. Todo es local (sin outbox), atómico e idempotente (marca en
 * `meta`): encender el módulo de nuevo no duplica nada. Devuelve `false` si ya estaba sembrado.
 */
export function seedDemoInvoicing(household: HouseholdRow, labels: InvoiceLabels): Promise<boolean> {
  const running = inFlight.get(household.id);
  if (running) return running;
  const promise = seed(household, labels).finally(() => inFlight.delete(household.id));
  inFlight.set(household.id, promise);
  return promise;
}
