import { describe, expect, it } from "vitest";
import {
  dayKeyOf,
  dayRange,
  expenseTotalsByDay,
  HEAT_CEILING,
  HEAT_FLOOR,
  heatMixPercent,
  isFutureDay,
  localMidnightIso,
  monthFromParams,
  monthGrid,
  monthOfDay,
  monthRange,
  periodKeyFromParams,
  periodStartFor,
  scopeFromParams,
  shiftMonth,
  weekdayAnchors,
} from "./calendar-scope";
import type { TransactionRow as TransactionRecord } from "@/lib/db/schema";
import { historyBuckets, historyPeriods } from "@/lib/analytics/history-series";
import { classifyCashFlow } from "@/lib/analytics/cash-flow";

/**
 * La suite corre con `TZ=America/Montevideo` (UTC−3, sin horario de verano
 * desde 2015) — ver `vitest.setup.ts`. Varias aserciones de acá abajo son
 * literales con el offset adentro a propósito: son las que distinguen
 * medianoche local de medianoche UTC, y en un huso UTC pasarían sin probar nada.
 */
const OFFSET_SUFFIX = "T03:00:00.000Z";

describe("límites de rango", () => {
  it("arma medianoche LOCAL, no medianoche UTC", () => {
    expect(dayRange("2026-08-04").from).toBe(`2026-08-04${OFFSET_SUFFIX}`);
    expect(monthRange("2026-08").from).toBe(`2026-08-01${OFFSET_SUFFIX}`);
  });

  it("usa la MISMA receta que los presets del sheet de filtros", () => {
    // El test que impide que las dos puntas diverjan: si alguien cambia una
    // receta y no la otra, elegir "este mes" en el sheet y elegir el mes en el
    // calendario dejarían de dar el mismo rango.
    const now = new Date(2026, 7, 5, 14, 30);
    const currentMonth = "2026-08";
    expect(monthRange(currentMonth).from).toBe(periodStartFor("this-month", now).from);
  });

  it("`to` es exclusivo y cae en la medianoche del día siguiente", () => {
    expect(dayRange("2026-08-04").to).toBe(dayRange("2026-08-05").from);
    expect(monthRange("2026-08").to).toBe(dayRange("2026-09-01").from);
  });

  it("cruza el fin de mes y el fin de año sin caso especial", () => {
    expect(dayRange("2026-08-31").to).toBe(`2026-09-01${OFFSET_SUFFIX}`);
    expect(monthRange("2026-12").to).toBe(`2027-01-01${OFFSET_SUFFIX}`);
    expect(dayRange("2024-02-29").to).toBe(`2024-03-01${OFFSET_SUFFIX}`);
  });
});

describe("scopeFromParams", () => {
  it("lee de vuelta el mes entero", () => {
    const { from, to } = monthRange("2026-08");
    expect(scopeFromParams(from, to, new Date())).toEqual({ month: "2026-08", day: null });
  });

  it("lee de vuelta el día elegido", () => {
    const { from, to } = dayRange("2026-08-04");
    expect(scopeFromParams(from, to, new Date())).toEqual({ month: "2026-08", day: "2026-08-04" });
  });

  it("un rango que no armó el calendario no cuenta como día elegido", () => {
    // El home linkea con el rango del período del household, que puede
    // arrancar cualquier día y no es ni un mes ni un día calendario.
    const from = localMidnightIso(2026, 7, 5);
    const to = localMidnightIso(2026, 8, 5);
    expect(scopeFromParams(from, to, new Date())).toEqual({ month: "2026-08", day: null });
  });

  it("sin params cae en el mes de la fecha de referencia", () => {
    expect(scopeFromParams(null, null, new Date(2026, 7, 5))).toEqual({ month: "2026-08", day: null });
  });

  it("un `from` sin `to` no es un día elegido", () => {
    expect(scopeFromParams(dayRange("2026-08-04").from, null, new Date())).toEqual({ month: "2026-08", day: null });
  });

  it("no explota con un `from` inválido escrito a mano en la URL", () => {
    expect(scopeFromParams("no-es-una-fecha", null, new Date(2026, 7, 5))).toEqual({ month: "2026-08", day: null });
  });
});

describe("monthFromParams", () => {
  it("reconoce un rango que ES exactamente un mes calendario", () => {
    const { from, to } = monthRange("2026-08");
    expect(monthFromParams(from, to)).toBe("2026-08");
  });

  it("un día suelto no cuenta como mes elegido", () => {
    const { from, to } = dayRange("2026-08-04");
    expect(monthFromParams(from, to)).toBeNull();
  });

  it("un rango arbitrario (el período del household que linkea el home) no cuenta", () => {
    const from = localMidnightIso(2026, 7, 5);
    const to = localMidnightIso(2026, 8, 5);
    expect(monthFromParams(from, to)).toBeNull();
  });

  it("sin from o sin to, null", () => {
    const { from } = monthRange("2026-08");
    expect(monthFromParams(null, null)).toBeNull();
    expect(monthFromParams(from, null)).toBeNull();
    expect(monthFromParams(null, "2026-09-01T00:00:00.000Z")).toBeNull();
  });

  it("no explota con un `from` inválido", () => {
    expect(monthFromParams("no-es-una-fecha", "tampoco")).toBeNull();
  });
});

describe("dayKeyOf", () => {
  it("agrupa por el día LOCAL, no por el día UTC", () => {
    // 2026-08-04T02:00:00Z son las 23:00 del 3 de agosto en UTC−3. El
    // `occurredAt.slice(0, 10)` que se usaba antes devolvía "2026-08-04" y
    // contaba el movimiento en el día equivocado.
    expect(dayKeyOf("2026-08-04T02:00:00.000Z")).toBe("2026-08-03");
    expect("2026-08-04T02:00:00.000Z".slice(0, 10)).toBe("2026-08-04");
  });

  it("es la inversa de `localMidnightIso`", () => {
    expect(dayKeyOf(localMidnightIso(2026, 7, 4))).toBe("2026-08-04");
  });

  it("el último instante del día local sigue siendo ese día", () => {
    const justBeforeMidnight = new Date(new Date(dayRange("2026-08-04").to).getTime() - 1).toISOString();
    expect(dayKeyOf(justBeforeMidnight)).toBe("2026-08-04");
  });
});

describe("monthGrid", () => {
  it("arranca la semana en lunes por default", () => {
    // El 1 de agosto de 2026 es sábado: con la semana arrancando en lunes
    // quedan cinco celdas de relleno adelante.
    const cells = monthGrid("2026-08");
    expect(cells.slice(0, 5)).toEqual([null, null, null, null, null]);
    expect(cells[5]).toBe("2026-08-01");
  });

  it("con la semana en domingo el relleno es uno más", () => {
    const cells = monthGrid("2026-08", { weekStartsOn: 0 });
    expect(cells.filter((c) => c === null)).toHaveLength(6);
    expect(cells[6]).toBe("2026-08-01");
  });

  it("un mes que arranca lunes no lleva relleno", () => {
    // 1 de junio de 2026, lunes.
    expect(monthGrid("2026-06")[0]).toBe("2026-06-01");
  });

  it("cubre el mes completo, incluido febrero bisiesto", () => {
    expect(monthGrid("2024-02").filter(Boolean)).toHaveLength(29);
    expect(monthGrid("2026-02").filter(Boolean)).toHaveLength(28);
    expect(monthGrid("2026-08").filter(Boolean)).toHaveLength(31);
  });

  it("no rellena al final", () => {
    const cells = monthGrid("2026-08");
    expect(cells[cells.length - 1]).toBe("2026-08-31");
  });
});

describe("weekdayAnchors", () => {
  it("devuelve siete días consecutivos que arrancan en lunes", () => {
    // 5 de agosto de 2026, miércoles.
    const anchors = weekdayAnchors(new Date(2026, 7, 5));
    expect(anchors).toHaveLength(7);
    expect(anchors[0]!.getDay()).toBe(1);
    expect(anchors[6]!.getDay()).toBe(0);
  });

  it("respeta un ancla en domingo", () => {
    expect(weekdayAnchors(new Date(2026, 7, 5), 0)[0]!.getDay()).toBe(0);
  });
});

describe("shiftMonth", () => {
  it("cruza el año en los dos sentidos", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });

  it("se mueve de a un mes", () => {
    expect(shiftMonth("2026-08", 1)).toBe("2026-09");
    expect(shiftMonth("2026-08", -1)).toBe("2026-07");
  });
});

describe("monthOfDay e isFutureDay", () => {
  it("monthOfDay recorta al mes", () => {
    expect(monthOfDay("2026-08-04")).toBe("2026-08");
  });

  it("isFutureDay compara contra hoy", () => {
    expect(isFutureDay("2026-08-06", "2026-08-05")).toBe(true);
    expect(isFutureDay("2026-08-05", "2026-08-05")).toBe(false);
    expect(isFutureDay("2026-08-04", "2026-08-05")).toBe(false);
  });
});

describe("heatMixPercent", () => {
  it("un día sin gasto no tiene color", () => {
    // Cero se reserva para "no hubo gasto", que es información: la celda queda
    // idéntica al fondo.
    expect(heatMixPercent(0n, 1000)).toBe(0);
  });

  it("cualquier gasto, por chico que sea, se separa del día vacío", () => {
    // El bug reportado: con la escala lineal y piso 8%, un gasto minúsculo
    // contra un mes con un día caro quedaba indistinguible de no gastar nada.
    expect(heatMixPercent(1n, 1_000_000)).toBeGreaterThanOrEqual(HEAT_FLOOR);
    expect(heatMixPercent(1n, 1_000_000)).toBeGreaterThan(0);
  });

  it("el día más caro del mes llega al techo", () => {
    expect(heatMixPercent(1000n, 1000)).toBeCloseTo(HEAT_CEILING, 10);
  });

  it("nunca se pasa del techo aunque el total supere el máximo", () => {
    // Defensivo: si `maxTotal` llegara desfasado, el `color-mix` no puede
    // emitir un porcentaje fuera de rango.
    expect(heatMixPercent(5000n, 1000)).toBe(HEAT_CEILING);
  });

  it("más gasto nunca da menos color", () => {
    const totals = [20n, 40n, 80n, 150n, 300n, 1000n];
    const mixes = totals.map((t) => heatMixPercent(t, 1000));
    for (let i = 1; i < mixes.length; i++) {
      expect(mixes[i]!).toBeGreaterThan(mixes[i - 1]!);
    }
  });

  it("reparte los días de un mes sesgado en vez de amontonarlos", () => {
    // Este es el test que falla si alguien vuelve a la escala lineal: con
    // lineal, estos seis días daban 11/12/15/19/28/70 — los cuatro más chicos
    // separados por 1 y 3 puntos, o sea indistinguibles a ojo.
    const mixes = [20n, 40n, 80n, 150n, 300n, 1000n].map((t) => heatMixPercent(t, 1000));
    for (let i = 1; i < mixes.length; i++) {
      expect(mixes[i]! - mixes[i - 1]!).toBeGreaterThanOrEqual(3);
    }
  });

  it("se mantiene dentro del rango declarado", () => {
    for (const total of [1n, 7n, 250n, 999n, 1000n]) {
      const mix = heatMixPercent(total, 1000);
      expect(mix).toBeGreaterThanOrEqual(HEAT_FLOOR);
      expect(mix).toBeLessThanOrEqual(HEAT_CEILING);
    }
  });
});

describe("expenseTotalsByDay", () => {
  const tx = (kind: string, amountBase: bigint | null, occurredAt: string) =>
    ({ kind, amountBase, occurredAt }) as Pick<TransactionRecord, "kind" | "amountBase" | "occurredAt">;

  it("suma solo gastos", () => {
    const totals = expenseTotalsByDay([
      tx("expense", 1000n, localMidnightIso(2026, 7, 4)),
      tx("income", 5000n, localMidnightIso(2026, 7, 4)),
      tx("transfer", 2000n, localMidnightIso(2026, 7, 4)),
    ]);
    expect(totals.get("2026-08-04")).toBe(1000n);
  });

  it("excluye los movimientos sin cotización en vez de contarlos como cero", () => {
    // Un gasto `pending` no tiene `amountBase`; contarlo como cero pintaría el
    // día más claro de lo que es (`CLAUDE.md` § needs_fx).
    const totals = expenseTotalsByDay([tx("expense", null, localMidnightIso(2026, 7, 4))]);
    expect(totals.has("2026-08-04")).toBe(false);
  });

  it("acumula varios gastos del mismo día", () => {
    const totals = expenseTotalsByDay([
      tx("expense", 1000n, localMidnightIso(2026, 7, 4)),
      tx("expense", 250n, new Date(2026, 7, 4, 23, 30).toISOString()),
    ]);
    expect(totals.get("2026-08-04")).toBe(1250n);
  });

  it("no pinta el mapa de calor con compras/ventas de instrumentos — no son consumo", () => {
    const totals = expenseTotalsByDay([
      tx("expense", 1000n, localMidnightIso(2026, 7, 4)),
      tx("investing", -5000n, localMidnightIso(2026, 7, 4)),
      tx("investing", 800n, localMidnightIso(2026, 7, 4)),
    ]);
    expect(totals.get("2026-08-04")).toBe(1000n);
  });
});

describe("periodKeyFromParams", () => {
  it("con cierre 1 reconoce un mes calendario completo", () => {
    const range = monthRange("2026-08");
    expect(periodKeyFromParams(range.from, range.to, 1)).toBe("2026-08-01");
  });

  it("con cierre 25 reconoce el período que cruza de mes", () => {
    expect(periodKeyFromParams(localMidnightIso(2026, 10, 25), localMidnightIso(2026, 11, 25), 25)).toBe("2026-11-25");
  });

  it("devuelve null si el rango no es un período entero", () => {
    const day = dayRange("2026-08-04");
    expect(periodKeyFromParams(day.from, day.to, 1)).toBeNull();
    const range = monthRange("2026-08");
    expect(periodKeyFromParams(range.from, range.to, 25)).toBeNull();
    expect(periodKeyFromParams(null, null, 1)).toBeNull();
  });
});

describe("periodStartFor con día de cierre (#117)", () => {
  // Mediodía local, como el `now` de la pantalla (`todayIso()` + T12:00:00).
  const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12);
  const mid = (y: number, m: number, d: number) => new Date(y, m - 1, d).toISOString();

  it("con cierre 1 es el mes calendario de siempre", () => {
    const now = at(2026, 8, 5);
    expect(periodStartFor("this-month", now, 1)).toEqual({ from: mid(2026, 8, 1) });
    expect(periodStartFor("last-month", now, 1)).toEqual({ from: mid(2026, 7, 1), to: mid(2026, 8, 1) });
    expect(periodStartFor("this-month", now)).toEqual(periodStartFor("this-month", now, 1));
  });

  it("cierre 25: hoy después del día de cierre abre el período el 25 de este mes", () => {
    const now = at(2026, 12, 9 + 17); // 26 dic
    expect(periodStartFor("this-month", now, 25)).toEqual({ from: mid(2026, 12, 25) });
    expect(periodStartFor("last-month", now, 25)).toEqual({ from: mid(2026, 11, 25), to: mid(2026, 12, 25) });
  });

  it("cierre 25: hoy antes del día de cierre el período empezó el mes anterior", () => {
    const now = at(2026, 12, 9);
    expect(periodStartFor("this-month", now, 25)).toEqual({ from: mid(2026, 11, 25) });
    expect(periodStartFor("last-month", now, 25)).toEqual({ from: mid(2026, 10, 25), to: mid(2026, 11, 25) });
  });

  it("el mismo día de cierre ya es el período nuevo", () => {
    expect(periodStartFor("this-month", at(2026, 12, 25), 25).from).toBe(mid(2026, 12, 25));
  });

  it("cruza el año", () => {
    expect(periodStartFor("this-month", at(2027, 1, 10), 25)).toEqual({ from: mid(2026, 12, 25) });
    expect(periodStartFor("last-month", at(2027, 1, 10), 25)).toEqual({ from: mid(2026, 11, 25), to: mid(2026, 12, 25) });
  });

  it("cierre 28 y cierre 31 en febrero se clampan al último día del mes", () => {
    expect(periodStartFor("this-month", at(2027, 2, 28), 28).from).toBe(mid(2027, 2, 28));
    expect(periodStartFor("this-month", at(2027, 2, 27), 28).from).toBe(mid(2027, 1, 28));
    // Febrero 2027 tiene 28 días: el período "31" empieza el 28/2 y el anterior el 31/1.
    expect(periodStartFor("this-month", at(2027, 2, 28), 31).from).toBe(mid(2027, 2, 28));
    expect(periodStartFor("last-month", at(2027, 2, 28), 31)).toEqual({ from: mid(2027, 1, 31), to: mid(2027, 2, 28) });
  });

  it("los presets que no son de período no cambian con el cierre", () => {
    const now = at(2026, 12, 9);
    expect(periodStartFor("today", now, 25)).toEqual(periodStartFor("today", now, 1));
    expect(periodStartFor("last-7", now, 25)).toEqual(periodStartFor("last-7", now, 1));
    expect(periodStartFor("all", now, 25)).toEqual({});
  });
});

describe("paridad resumen de la lista vs. fila en curso del Historial (#117)", () => {
  const baseTx = (id: string, kind: "expense" | "income", amount: bigint, occurredAt: string): TransactionRecord =>
    ({
      id,
      kind,
      amount,
      amountBase: amount,
      fxRate: 1n,
      accountId: "acc-1",
      counterAccountId: null,
      counterAmount: null,
      currencyCode: "UYU",
      counterCurrencyCode: null,
      categoryId: null,
      occurredAt,
      deletedAt: null,
      fxSource: "manual",
    }) as unknown as TransactionRecord;

  it.each([1, 25, 28])("con cierre %i el strip suma lo mismo que la fila en curso", (day) => {
    const now = new Date(2026, 11, 9, 12);
    const all = [
      baseTx("a", "income", 50000n, new Date(2026, 10, 2, 12).toISOString()),
      baseTx("b", "expense", 700n, new Date(2026, 10, 26, 12).toISOString()),
      baseTx("c", "expense", 300n, new Date(2026, 11, 1, 12).toISOString()),
      baseTx("d", "income", 9000n, new Date(2026, 11, 8, 12).toISOString()),
      baseTx("e", "expense", 100n, new Date(2026, 9, 1, 12).toISOString()),
    ];
    const { from, to } = periodStartFor("this-month", now, day);
    const inRange = all.filter((t) => (from === undefined || t.occurredAt >= from) && (to === undefined || t.occurredAt < to));
    let income = 0n;
    let expense = 0n;
    for (const t of inRange) {
      const { bucket, magnitude } = classifyCashFlow(t);
      if (bucket === "inflow") income += magnitude;
      else if (bucket === "outflow") expense += magnitude;
    }
    const current = historyBuckets(historyPeriods({ periodStartDay: day, now }), all).buckets.at(-1);
    expect(current?.inflow).toBe(income);
    expect(current?.outflow).toBe(expense);
    expect(current?.net).toBe(income - expense);
  });
});

describe("periodStartFor: Este año / Año pasado (#123)", () => {
  const mid = (y: number, m: number, d: number) => new Date(y, m, d).toISOString();

  it("es el año calendario, con bordes en medianoche local (UTC−3: 03:00Z)", () => {
    const now = new Date(2026, 8, 15, 12);
    expect(periodStartFor("this-year", now)).toEqual({ from: "2026-01-01T03:00:00.000Z", to: "2027-01-01T03:00:00.000Z" });
    expect(periodStartFor("last-year", now)).toEqual({ from: "2025-01-01T03:00:00.000Z", to: "2026-01-01T03:00:00.000Z" });
  });

  it("no depende del día de cierre del hogar", () => {
    const now = new Date(2026, 8, 15, 12);
    expect(periodStartFor("this-year", now, 25)).toEqual(periodStartFor("this-year", now, 1));
  });

  it("en el borde: 1 ene y 31 dic caen en el año correcto", () => {
    const jan1 = new Date(2026, 0, 1, 0, 30);
    const dec31 = new Date(2026, 11, 31, 23, 30);
    expect(periodStartFor("this-year", jan1).from).toBe(mid(2026, 0, 1));
    expect(periodStartFor("this-year", dec31).to).toBe(mid(2027, 0, 1));
    expect(periodStartFor("last-year", jan1)).toEqual({ from: mid(2025, 0, 1), to: mid(2026, 0, 1) });
    // 23:30 local del 31 dic ya es 02:30Z del 1 ene en UTC−3: el filtro NO debe moverlo al año siguiente.
    const lateNight = new Date(2026, 11, 31, 23, 30).toISOString();
    const { from, to } = periodStartFor("this-year", dec31);
    expect(lateNight >= from! && lateNight < to!).toBe(true);
  });

  it("custom no trae rango propio: lo manda la URL", () => {
    expect(periodStartFor("all", new Date(2026, 8, 15))).toEqual({});
  });
});
