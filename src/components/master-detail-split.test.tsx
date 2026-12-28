// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MasterDetailSplit } from "./master-detail-split";

vi.mock("@/components/motion", () => ({
  DetailPanelTransition: ({ transitionKey, children }: { transitionKey: string; children: React.ReactNode }) => <div data-testid="transition" data-key={transitionKey}>{children}</div>,
}));

afterEach(cleanup);

describe("MasterDetailSplit", () => {
  it("renders both columns with the default recipe", () => {
    const { container } = render(<MasterDetailSplit left={<p>left</p>} right={<p>right</p>} />);
    expect(screen.getByText("left")).toBeTruthy();
    expect(screen.getByText("right")).toBeTruthy();
    expect(container.firstElementChild?.className).toContain("grid-cols-[minmax(360px,1fr)_minmax(480px,504px)]");
    expect(container.querySelector(".scroll-fade-bottom")?.className).toContain("max-w-126");
    expect(screen.queryByTestId("transition")).toBeNull();
  });

  it("uses the wider track without a max width for size=wide", () => {
    const { container } = render(<MasterDetailSplit size="wide" left={null} right={null} />);
    expect(container.firstElementChild?.className).toContain("grid-cols-[minmax(360px,1fr)_minmax(480px,560px)]");
    expect(container.querySelector(".scroll-fade-bottom")?.className).not.toContain("max-w-126");
  });

  it("wraps the detail in DetailPanelTransition only when transitionKey is given", () => {
    render(<MasterDetailSplit left={null} right={<p>right</p>} transitionKey="abc" />);
    expect(screen.getByTestId("transition").getAttribute("data-key")).toBe("abc");
  });
});
