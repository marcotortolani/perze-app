// @vitest-environment jsdom
import { act, render, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { expect, it } from "vitest";
import { Toaster } from "./sonner";

it("keeps toasts below the notch by adding the top safe area to both offsets", async () => {
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  render(<Toaster position="top-center" />);
  act(() => {
    toast("Hay una versión nueva de PERZE.");
  });

  const list = await waitFor(() => {
    const el = document.querySelector<HTMLElement>("[data-sonner-toaster]");
    expect(el).not.toBeNull();
    return el!;
  });
  expect(list.style.getPropertyValue("--mobile-offset-top")).toBe("calc(var(--safe-top) + 16px)");
  expect(list.style.getPropertyValue("--offset-top")).toBe("calc(var(--safe-top) + 24px)");
  expect(list.style.getPropertyValue("--mobile-offset-left")).toBe("16px");
});
