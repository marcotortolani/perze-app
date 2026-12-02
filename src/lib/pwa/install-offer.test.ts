import { describe, expect, it } from "vitest";
import { decidePwaInstallOffer, isCapturePath, type PwaInstallOfferInput } from "./install-offer";

const base: PwaInstallOfferInput = {
  standalone: false,
  canInstall: true,
  savedKind: "expense",
  expensesSaved: 1,
  phase: "pending",
  declinedAtCount: 0,
};

describe("decidePwaInstallOffer", () => {
  it("ofrece por primera vez después del primer gasto", () => {
    expect(decidePwaInstallOffer(base)).toBe("first");
  });

  it("nunca ofrece en modo standalone", () => {
    expect(decidePwaInstallOffer({ ...base, standalone: true })).toBeNull();
    expect(decidePwaInstallOffer({ ...base, standalone: true, phase: "declined", expensesSaved: 10 })).toBeNull();
  });

  it("no ofrece si no hay forma de instalar (sin prompt y sin flujo manual)", () => {
    expect(decidePwaInstallOffer({ ...base, canInstall: false })).toBeNull();
  });

  it("los ingresos y las transferencias no disparan la oferta", () => {
    expect(decidePwaInstallOffer({ ...base, savedKind: "income" })).toBeNull();
    expect(decidePwaInstallOffer({ ...base, savedKind: "transfer" })).toBeNull();
    expect(decidePwaInstallOffer({ ...base, savedKind: "income", phase: "declined", expensesSaved: 10 })).toBeNull();
  });

  it("después de un rechazo no vuelve antes del décimo gasto", () => {
    for (let n = 1; n <= 9; n++) {
      expect(decidePwaInstallOffer({ ...base, phase: "declined", expensesSaved: n })).toBeNull();
    }
  });

  it("después de un rechazo vuelve al décimo gasto", () => {
    expect(decidePwaInstallOffer({ ...base, phase: "declined", expensesSaved: 10 })).toBe("second");
  });

  it("si rechazó más tarde que el décimo, exige al menos un gasto nuevo", () => {
    expect(decidePwaInstallOffer({ ...base, phase: "declined", expensesSaved: 15, declinedAtCount: 15 })).toBeNull();
    expect(decidePwaInstallOffer({ ...base, phase: "declined", expensesSaved: 16, declinedAtCount: 15 })).toBe("second");
  });

  it("una sola vez: con la fase cerrada no vuelve nunca", () => {
    expect(decidePwaInstallOffer({ ...base, phase: "done", expensesSaved: 1 })).toBeNull();
    expect(decidePwaInstallOffer({ ...base, phase: "done", expensesSaved: 10 })).toBeNull();
    expect(decidePwaInstallOffer({ ...base, phase: "done", expensesSaved: 100 })).toBeNull();
  });
});

describe("isCapturePath", () => {
  it("detecta la captura, pantalla o modal", () => {
    expect(isCapturePath("/add")).toBe(true);
    expect(isCapturePath("/add/")).toBe(true);
  });
  it("no confunde otras rutas", () => {
    expect(isCapturePath("/")).toBe(false);
    expect(isCapturePath("/address")).toBe(false);
    expect(isCapturePath(null)).toBe(false);
  });
});
