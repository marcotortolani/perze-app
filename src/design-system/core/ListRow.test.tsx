// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ListRow } from "./ListRow";

afterEach(cleanup);

describe("ListRow maxLines", () => {
  it("sin definir: el label va en una línea y el meta no tiene tope", () => {
    render(<ListRow label="Nombre" meta="Tipo" />);
    expect(screen.getByText("Nombre").style.whiteSpace).toBe("nowrap");
    expect(screen.getByText("Tipo").style.overflow).toBe("");
  });

  it("definido: label y meta pueden partirse y cortan ahí", () => {
    render(<ListRow label="Nombre" meta="Tipo" maxLines={2} />);
    for (const text of ["Nombre", "Tipo"]) {
      const { style } = screen.getByText(text);
      expect(style.whiteSpace).toBe("normal");
      expect(style.overflow).toBe("hidden");
      expect(style.webkitLineClamp).toBe("2");
    }
  });
});
