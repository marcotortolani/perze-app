import { describe, expect, it } from "vitest";
import { PRECACHE_GLOB_IGNORES, findDevOnlyChunks } from "../../../scripts/sw-precache-filter.mjs";

describe("findDevOnlyChunks", () => {
  it("devuelve solo los chunks que ninguna ruta fuera de /dev usa", () => {
    const result = findDevOnlyChunks([
      { route: "/dev/components/page", chunks: ["/a.js", "/shared.js", "/dev-only.js"] },
      { route: "/dev/tokens/page", chunks: ["/shared.js", "/dev-only-2.js"] },
      { route: "/accounts/page", chunks: ["/a.js", "/shared.js", "/accounts.js"] },
    ]);
    expect([...result].sort()).toEqual(["/dev-only-2.js", "/dev-only.js"]);
  });

  it("no excluye los chunks globales aunque solo los declare una ruta /dev", () => {
    const result = findDevOnlyChunks([{ route: "/dev/tokens/page", chunks: ["/boot.js", "/dev-only.js"] }], ["/boot.js"]);
    expect([...result]).toEqual(["/dev-only.js"]);
  });

  it("no confunde rutas que solo empiezan con 'dev'", () => {
    expect(findDevOnlyChunks([{ route: "/developers/page", chunks: ["/x.js"] }]).size).toBe(0);
  });
});

describe("PRECACHE_GLOB_IGNORES", () => {
  it("excluye los splash de iOS", () => {
    expect(PRECACHE_GLOB_IGNORES).toContain("public/splash/**");
  });
});
