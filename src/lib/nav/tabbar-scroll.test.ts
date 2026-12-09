import { describe, expect, it } from "vitest";
import {
  createTabBarScrollController,
  tabBarLockMs,
  type TabBarScrollSample,
} from "./tabbar-scroll";

const TAB_BAR = 64;
const LOCK = 320;
// Scroller de 600 px con 5000 px de contenido: lejos del tope y del final.
const base = { clientHeight: 600, scrollHeight: 5000, tabBarHeight: TAB_BAR, lockMs: LOCK };

function setup() {
  const c = createTabBarScrollController();
  const source = {};
  let now = 1000;
  const at = (top: number, extra: Partial<TabBarScrollSample> = {}) =>
    c.update({ ...base, top, now, source, ...extra });
  const wait = (ms: number) => {
    now += ms;
  };
  return { c, at, wait };
}

describe("createTabBarScrollController", () => {
  it("baja 11 px: sin cambio; 13 px acumulados: oculta", () => {
    const { at } = setup();
    at(500);
    expect(at(511)).toBeNull();
    expect(at(513)).toBe("hidden");
  });

  it("oculta, sube 7 px: sin cambio; 9 px: muestra", () => {
    const { c, at, wait } = setup();
    at(500);
    at(520);
    expect(c.state).toBe("hidden");
    wait(LOCK + 1);
    at(520);
    expect(at(513)).toBeNull();
    expect(at(511)).toBe("visible");
  });

  it("zigzag de ±6 px: nunca cambia", () => {
    const { c, at } = setup();
    let top = 500;
    at(top);
    for (let i = 0; i < 20; i++) {
      top += i % 2 === 0 ? 6 : -6;
      expect(at(top)).toBeNull();
    }
    expect(c.state).toBe("visible");
  });

  it("en los primeros 64 px siempre visible aunque baje", () => {
    const { c, at } = setup();
    at(0);
    for (let top = 10; top <= 64; top += 10) expect(at(top)).toBeNull();
    expect(c.state).toBe("visible");
  });

  it("oculto, volver a la zona superior lo muestra", () => {
    const { c, at, wait } = setup();
    at(500);
    at(520);
    wait(LOCK + 1);
    at(520);
    expect(at(60)).toBe("visible");
    expect(c.state).toBe("visible");
  });

  it("al llegar al final (distancia <= 2) lo muestra", () => {
    const { at, wait } = setup();
    at(500);
    at(520);
    wait(LOCK + 1);
    at(520);
    // max = 4400
    expect(at(4399)).toBe("visible");
  });

  it("bajar dentro de los últimos 64 + 12 px no oculta (anti-oscilación)", () => {
    const { c, at } = setup();
    at(4300);
    expect(at(4330)).toBeNull(); // distancia 70 < 76
    expect(at(4340)).toBeNull();
    expect(c.state).toBe("visible");
    // Justo fuera de la zona sí oculta.
    const other = setup();
    other.at(4300);
    expect(other.at(4320)).toBe("hidden"); // distancia 80
  });

  it("contenido corto (rango scrolleable < 2 × tab bar): nunca oculta", () => {
    const { c, at } = setup();
    const short = { scrollHeight: 600 + 127 };
    at(100, short);
    expect(at(120, short)).toBeNull();
    expect(at(127, short)).toBeNull();
    expect(c.state).toBe("visible");
  });

  it("rebote de iOS: top negativo o pasado del final se recorta, sin cambio espurio", () => {
    const { c, at } = setup();
    at(0);
    expect(at(-40)).toBeNull();
    expect(at(-80)).toBeNull();
    const end = setup();
    end.at(4400);
    expect(end.at(4440)).toBeNull();
    expect(end.at(4480)).toBeNull();
    expect(c.state).toBe("visible");
    expect(end.c.state).toBe("visible");
  });

  it("bloqueo: tras un cambio, un delta de -64 dentro de lockMs se ignora", () => {
    const { c, at, wait } = setup();
    at(500);
    expect(at(520)).toBe("hidden");
    wait(LOCK - 10);
    // El navegador recorta scrollTop al crecer el scroller: parece "subir".
    expect(at(456)).toBeNull();
    expect(c.state).toBe("hidden");
  });

  it("salto único hasta arriba de todo dentro del bloqueo: visible igual", () => {
    const { c, at, wait } = setup();
    at(500);
    expect(at(520)).toBe("hidden");
    wait(50);
    expect(at(0)).toBe("visible");
    expect(c.state).toBe("visible");
  });

  it("salto único hasta el final dentro del bloqueo: visible igual", () => {
    const { at, wait } = setup();
    at(500);
    at(520);
    wait(50);
    expect(at(4400)).toBe("visible");
  });

  it("pasado el bloqueo se re-basa con el top actual", () => {
    const { c, at, wait } = setup();
    at(500);
    at(520);
    wait(LOCK - 10);
    at(456); // ignorado, pero fija la base en 456
    wait(20);
    expect(at(450)).toBeNull(); // -6 desde la base, no -70
    expect(c.state).toBe("hidden");
    expect(at(447)).toBe("visible"); // -9 acumulados
  });

  it("scroller horizontal (top 0 sin cambio) no revela la barra", () => {
    const { c, at, wait } = setup();
    const carousel = {};
    at(500);
    at(520);
    wait(LOCK + 1);
    c.update({ ...base, top: 0, now: 5000, source: carousel });
    expect(c.update({ ...base, top: 0, now: 5100, source: carousel })).toBeNull();
    expect(c.state).toBe("hidden");
  });

  it("cada scroller guarda su propia posición", () => {
    const c = createTabBarScrollController();
    const a = {};
    const b = {};
    c.update({ ...base, top: 500, now: 1, source: a });
    c.update({ ...base, top: 2000, now: 2, source: b });
    // Si compartieran base, esto sería un salto de -1500.
    expect(c.update({ ...base, top: 505, now: 3, source: a })).toBeNull();
    expect(c.update({ ...base, top: 520, now: 4, source: a })).toBe("hidden");
  });

  it("con un campo enfocado (frozen) no cambia y sigue la posición", () => {
    const { c, at } = setup();
    at(500);
    expect(at(600, { frozen: true })).toBeNull();
    expect(c.state).toBe("visible");
    expect(at(605)).toBeNull(); // delta desde 600
  });

  it("reset() vuelve a visible, sin bloqueo ni acumulador", () => {
    const { c, at } = setup();
    at(500);
    at(520);
    expect(c.state).toBe("hidden");
    c.reset();
    expect(c.state).toBe("visible");
    at(900);
    expect(at(915)).toBe("hidden"); // sin bloqueo previo
  });

  it("force() cambia el estado y bloquea", () => {
    const { c, at, wait } = setup();
    at(500);
    at(520);
    c.force("visible", 1000, LOCK);
    expect(c.state).toBe("visible");
    wait(10);
    expect(at(600)).toBeNull(); // bloqueado
  });
});

describe("alto combinado tab bar + header (#115)", () => {
  // El shell pasa la suma de lo que se libera al ocultar: 64 (barra) + 68 (header con su aire).
  const CHROME = 64 + 68;
  const chrome = { ...base, tabBarHeight: CHROME };

  it("no oculta a menos de CHROME + 12 px del final (el scroller crece en la suma)", () => {
    const c = createTabBarScrollController();
    const source = {};
    // máx = 4400: 4400 - 4270 = 130 < 132 + 12
    c.update({ ...chrome, top: 4250, now: 1000, source });
    expect(c.update({ ...chrome, top: 4270, now: 1000, source })).toBeNull();
    // 4400 - 4200 = 200 > 144: ahí sí.
    const d = createTabBarScrollController();
    d.update({ ...chrome, top: 4180, now: 1000, source });
    expect(d.update({ ...chrome, top: 4200, now: 1000, source })).toBe("hidden");
  });

  it("contenido corto: rango scrolleable < 2 × CHROME nunca oculta", () => {
    const c = createTabBarScrollController();
    const source = {};
    const short = { ...chrome, scrollHeight: 600 + 250 };
    c.update({ ...short, top: 100, now: 1000, source });
    expect(c.update({ ...short, top: 200, now: 1000, source })).toBeNull();
  });
});

describe("tabBarLockMs", () => {
  it("duración de la animación + margen, por intensidad", () => {
    expect(tabBarLockMs("full")).toBe(320);
    expect(tabBarLockMs("reduced")).toBe(200);
    expect(tabBarLockMs("minimal")).toBe(180);
  });
});
