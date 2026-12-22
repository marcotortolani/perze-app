// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Sidebar, type SidebarNavGroup } from "./Sidebar";

vi.mock("next/link", () => ({
  default: ({ href, onClick, children, ...rest }: React.ComponentProps<"a"> & { prefetch?: boolean }) => (
    <a
      href={href}
      // `prefetch` es de `<Link>`, no un atributo de `<a>`.
      {...{ ...rest, prefetch: undefined }}
      onClick={(e) => {
        e.preventDefault();
        onClick?.(e);
      }}
    >
      {children}
    </a>
  ),
}));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/hooks/use-scroll-overflow", () => ({ useScrollOverflow: () => ({ ref: () => {}, overflowing: false }) }));

afterEach(cleanup);

const groups: SidebarNavGroup[] = [
  { id: "money", caption: "Dinero", items: [{ id: "accounts", route: "/accounts", icon: "wallet", label: "Cuentas" }] },
];
const props = { tabs: [], groups, active: "accounts", onSignOut: () => {}, signOutLabel: "Salir" };

const toggle = () => screen.getByRole("button", { name: /ds\.sidebar\.(expand|collapse)/ });
const expand = () => fireEvent.click(toggle());
const isExpanded = () => toggle().getAttribute("aria-expanded") === "true";

describe("Sidebar rail (#135)", () => {
  it("has no toggle without rail", () => {
    render(<Sidebar {...props} />);
    expect(screen.queryByRole("button", { name: /ds\.sidebar\.(expand|collapse)/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Cuentas" }).getAttribute("aria-current")).toBe("page");
  });

  it("collapsed: keeps accessible names, captions and aria-controls", () => {
    render(<Sidebar {...props} rail />);
    expect(isExpanded()).toBe(false);
    expect(document.getElementById(toggle().getAttribute("aria-controls")!)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Cuentas" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("button", { name: "ds.tabBar.add" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Salir" })).toBeTruthy();
    expect(screen.getByText("Dinero").className).toContain("sr-only");
  });

  it("expands and collapses with the same toggle element", () => {
    render(<Sidebar {...props} rail />);
    const button = toggle();
    expand();
    expect(toggle()).toBe(button);
    expect(isExpanded()).toBe(true);
    expect(screen.getByText("Dinero").className).not.toContain("sr-only");
    fireEvent.click(button);
    expect(isExpanded()).toBe(false);
  });

  it("Escape collapses and returns focus to the toggle", () => {
    render(<Sidebar {...props} rail />);
    expand();
    screen.getByRole("link", { name: "Cuentas" }).focus();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(isExpanded()).toBe(false);
    expect(document.activeElement).toBe(toggle());
  });

  it.each([
    ["an item", () => screen.getByRole("link", { name: "Cuentas" })],
    ["add", () => screen.getByRole("button", { name: "ds.tabBar.add" })],
    ["sign out", () => screen.getByRole("button", { name: "Salir" })],
  ])("collapses on %s", (_name, target) => {
    render(<Sidebar {...props} rail />);
    expand();
    fireEvent.click(target());
    expect(isExpanded()).toBe(false);
  });

  it("collapses on pointer down outside, not inside", () => {
    render(<Sidebar {...props} rail />);
    expand();
    fireEvent.pointerDown(screen.getByText("Dinero"));
    expect(isExpanded()).toBe(true);
    fireEvent.pointerDown(document.body);
    expect(isExpanded()).toBe(false);
  });

  it("collapses when focus leaves the panel", () => {
    render(
      <>
        <Sidebar {...props} rail />
        <button type="button">outside</button>
      </>,
    );
    expand();
    // happy-dom no completa `relatedTarget` al mover el foco: se pasa a mano.
    fireEvent.focusOut(toggle(), { relatedTarget: screen.getByRole("button", { name: "outside" }) });
    expect(isExpanded()).toBe(false);
  });

  it("forgets the expanded state when rail turns off", () => {
    const { rerender } = render(<Sidebar {...props} rail />);
    expand();
    rerender(<Sidebar {...props} rail={false} />);
    rerender(<Sidebar {...props} rail />);
    expect(isExpanded()).toBe(false);
  });
});
