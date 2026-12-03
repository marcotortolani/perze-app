// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OtpInput } from "../OtpInput";

/** UX-16 — autofill/pegado multi-dígito, foco al montar y refoco tras error. */

const messages = {
  ds: { otpInput: { groupLabel: "Código", digitLabel: "Dígito {index} de {total}", pasteCode: "Pegar" } },
};

function Harness({ onValue, autoFocus, focusKey }: { onValue?: (v: string) => void; autoFocus?: boolean; focusKey?: number }) {
  const [value, setValue] = useState("");
  return (
    <NextIntlClientProvider locale="es" messages={messages}>
      <OtpInput
        value={value}
        autoFocus={autoFocus}
        focusKey={focusKey}
        onChange={(v) => {
          setValue(v);
          onValue?.(v);
        }}
      />
    </NextIntlClientProvider>
  );
}

const box = (i: number) => screen.getByLabelText(`Dígito ${i} de 6`) as HTMLInputElement;

describe("OtpInput", () => {
  afterEach(cleanup);

  it("distribuye un valor de 6 dígitos (autofill) que llega a la primera casilla", () => {
    const onValue = vi.fn();
    render(<Harness onValue={onValue} />);
    fireEvent.change(box(1), { target: { value: "123456" } });
    expect(onValue).toHaveBeenLastCalledWith("123456");
    expect(box(1).value).toBe("1");
    expect(box(6).value).toBe("6");
  });

  it("ignora no-dígitos y recorta a la longitud", () => {
    const onValue = vi.fn();
    render(<Harness onValue={onValue} />);
    fireEvent.change(box(1), { target: { value: "12 34-5678" } });
    expect(onValue).toHaveBeenLastCalledWith("123456");
  });

  it("un dígito suelto sigue entrando en su casilla", () => {
    const onValue = vi.fn();
    render(<Harness onValue={onValue} />);
    fireEvent.change(box(1), { target: { value: "7" } });
    expect(onValue).toHaveBeenLastCalledWith("7");
  });

  it("escribir sobre una casilla llena reemplaza el dígito, no distribuye", () => {
    const onValue = vi.fn();
    render(<Harness onValue={onValue} />);
    fireEvent.change(box(1), { target: { value: "7" } });
    fireEvent.change(box(1), { target: { value: "78" } });
    expect(onValue).toHaveBeenLastCalledWith("8");
  });

  it("primera casilla con one-time-code y teclado numérico; sin maxLength que corte el autofill", () => {
    render(<Harness />);
    expect(box(1).getAttribute("autocomplete")).toBe("one-time-code");
    expect(box(1).getAttribute("inputmode")).toBe("numeric");
    expect(box(1).hasAttribute("maxlength")).toBe(false);
  });

  it("enfoca la primera casilla al montar con autoFocus", () => {
    render(<Harness autoFocus />);
    expect(document.activeElement).toBe(box(1));
  });

  it("no roba el foco si no se pide", () => {
    render(<Harness />);
    expect(document.activeElement).not.toBe(box(1));
  });

  it("vuelve a enfocar la primera casilla cuando cambia focusKey", () => {
    const { rerender } = render(<Harness focusKey={0} />);
    box(3).focus();
    expect(document.activeElement).toBe(box(3));
    rerender(<Harness focusKey={1} />);
    expect(document.activeElement).toBe(box(1));
  });
});
