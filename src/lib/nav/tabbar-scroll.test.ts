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
  it("baja 47 px: sin cambio; 49 px acumulados: oculta", () => {
    const { at } = setup();
    at(500);
    expect(at(547)).toBeNull();
    expect(at(549)).toBe("hidden");
  });

  it("oculta, sube 23 px: sin cambio; 25 px: muestra", () => {
    const { c, at, wait } = setup();
    at(500);
    at(550);
    expect(c.state).toBe("hidden");
    wait(LOCK + 1);
    at(550);
    expect(at(527)).toBeNull();
    expect(at(525)).toBe("visible");
  });

  it("zigzag de ±20 px: nunca cambia", () => {
    const { c, at } = setup();
    let top = 500;
    at(top);
    for (let i = 0; i < 20; i++) {
      top += i % 2 === 0 ? 20 : -20;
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
    at(550);
    wait(LOCK + 1);
    at(550);
    expect(at(60)).toBe("visible");
    expect(c.state).toBe("visible");
  });

  it("bajar hasta el final la deja oculta (sin regla de final)", () => {
    const { c, at } = setup();
    at(4000);
    expect(at(4060)).toBe("hidden");
    // max = 4400: seguir hasta el final no la vuelve a mostrar.
    expect(at(4300)).toBeNull();
    expect(at(4400)).toBeNull();
    expect(c.state).toBe("hidden");
  });

  it("bajar cerca del final igual oculta (ya no hay zona de no-ocultar)", () => {
    const { at } = setup();
    at(4300);
    expect(at(4350)).toBe("hidden");
  });

  it("contenido corto (rango scrolleable < alto de las barras): nunca oculta", () => {
    const { c, at } = setup();
    const short = { scrollHeight: 600 + 60 };
    at(10, short);
    expect(at(40, short)).toBeNull();
    expect(at(60, short)).toBeNull();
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
    expect(at(550)).toBe("hidden");
    wait(LOCK - 10);
    // La inercia del gesto (o un rebote) parece "subir": dentro del bloqueo no cuenta.
    expect(at(480)).toBeNull();
    expect(c.state).toBe("hidden");
  });

  it("salto único hasta arriba de todo dentro del bloqueo: visible igual", () => {
    const { c, at, wait } = setup();
    at(500);
    expect(at(550)).toBe("hidden");
    wait(50);
    expect(at(0)).toBe("visible");
    expect(c.state).toBe("visible");
  });

  it("pasado el bloqueo se re-basa con el top actual", () => {
    const { c, at, wait } = setup();
    at(500);
    at(550);
    wait(LOCK - 10);
    at(480); // ignorado, pero fija la base en 480
    wait(20);
    expect(at(470)).toBeNull(); // -10 desde la base, no -80
    expect(c.state).toBe("hidden");
    expect(at(454)).toBe("visible"); // -26 acumulados
  });

  it("contenido que se achica: el recorte de scrollTop no cuenta como subir", () => {
    const { c, at, wait } = setup();
    at(500);
    at(550);
    expect(c.state).toBe("hidden");
    wait(LOCK + 1);
    at(1000);
    // El alto total baja 200 px y el navegador recorta scrollTop 100 px: no es un gesto.
    expect(at(900, { scrollHeight: 4800 })).toBeNull();
    expect(at(880, { scrollHeight: 4800 })).toBeNull(); // -20 reales: aún bajo el umbral
    expect(c.state).toBe("hidden");
    // Un gesto real hacia arriba, con el alto estable, sí la muestra.
    expect(at(850, { scrollHeight: 4800 })).toBe("visible");
  });

  it("scroller horizontal (top 0 sin cambio) no revela la barra", () => {
    const { c, at, wait } = setup();
    const carousel = {};
    at(500);
    at(550);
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
    expect(c.update({ ...base, top: 520, now: 3, source: a })).toBeNull();
    expect(c.update({ ...base, top: 550, now: 4, source: a })).toBe("hidden");
  });

  it("con un campo enfocado (frozen) no cambia y sigue la posición", () => {
    const { c, at } = setup();
    at(500);
    expect(at(600, { frozen: true })).toBeNull();
    expect(c.state).toBe("visible");
    expect(at(620)).toBeNull(); // delta desde 600: solo +20, no +120
  });

  it("reset() vuelve a visible, sin bloqueo ni acumulador", () => {
    const { c, at } = setup();
    at(500);
    at(550);
    expect(c.state).toBe("hidden");
    c.reset();
    expect(c.state).toBe("visible");
    at(900);
    expect(at(950)).toBe("hidden"); // sin bloqueo previo
  });

  it("force() cambia el estado y bloquea", () => {
    const { c, at, wait } = setup();
    at(500);
    at(550);
    c.force("visible", 1000, LOCK);
    expect(c.state).toBe("visible");
    wait(10);
    expect(at(600)).toBeNull(); // bloqueado
  });
});

describe("alto combinado tab bar + header (#115)", () => {
  // El shell pasa la suma de lo que ocupan las barras: 64 (barra) + 68 (header con su aire).
  const CHROME = 64 + 68;
  const chrome = { ...base, tabBarHeight: CHROME };

  it("contenido corto: rango scrolleable < CHROME nunca oculta", () => {
    const c = createTabBarScrollController();
    const source = {};
    const short = { ...chrome, scrollHeight: 600 + 120 };
    c.update({ ...short, top: 10, now: 1000, source });
    expect(c.update({ ...short, top: 100, now: 1000, source })).toBeNull();
  });
});

describe("tabBarLockMs", () => {
  it("duración de la animación por intensidad (completa = techo de 320 ms)", () => {
    expect(tabBarLockMs("full")).toBe(320);
    expect(tabBarLockMs("reduced")).toBe(120);
    expect(tabBarLockMs("minimal")).toBe(100);
  });
});
