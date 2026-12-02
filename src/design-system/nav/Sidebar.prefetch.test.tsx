// @vitest-environment happy-dom
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Sidebar, type SidebarNavGroup } from "./Sidebar";

// Captura la prop `prefetch` que recibe cada `<Link>` por ruta.
const prefetchByHref = new Map<string, unknown>();
vi.mock("next/link", () => ({
  default: ({ href, prefetch, children }: { href: string; prefetch?: boolean; children: React.ReactNode }) => {
    prefetchByHref.set(href, prefetch);
    return <a href={href}>{children}</a>;
  },
}));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/hooks/use-scroll-overflow", () => ({ useScrollOverflow: () => ({ ref: { current: null }, overflowing: false }) }));

const groups: SidebarNavGroup[] = [
  { id: "primary", items: [{ id: "accounts", route: "/accounts", icon: "wallet", label: "Cuentas" }] },
  { id: "money", prefetch: false, items: [{ id: "tags", route: "/more/tags", icon: "tag", label: "Etiquetas" }] },
  { id: "other", items: [{ id: "x", route: "/x", icon: "gear", label: "X" }] },
];

describe("Sidebar prefetch (PERF-08)", () => {
  it("apaga el prefetch solo en grupos con prefetch=false", () => {
    prefetchByHref.clear();
    render(<Sidebar tabs={[]} groups={groups} />);
    expect(prefetchByHref.get("/accounts")).toBe(true);
    expect(prefetchByHref.get("/more/tags")).toBe(false);
    expect(prefetchByHref.get("/x")).toBe(true);
  });
});
