import { createRequire } from "node:module";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const loader = createRequire(import.meta.url)("../../../scripts/phosphor-weights-loader.cjs") as (this: { resourcePath: string }, source: string) => string;
const DEFS = path.resolve("node_modules/@phosphor-icons/react/dist/defs");
const weightsOf = (source: string) => [...source.matchAll(/\n {2}\[\n {4}"([a-z]+)",/g)].map((m) => m[1]);

describe("phosphor-weights-loader", () => {
  it("deja bold, fill y regular intactos en todos los íconos del paquete instalado", () => {
    const files = readdirSync(DEFS).filter((f) => f.endsWith(".es.js"));
    expect(files.length).toBeGreaterThan(1000);
    for (const file of files) {
      const source = readFileSync(path.join(DEFS, file), "utf8");
      const out = loader.call({ resourcePath: file }, source);
      expect(weightsOf(source), file).toEqual(["bold", "duotone", "fill", "light", "regular", "thin"]);
      expect(weightsOf(out), file).toEqual(["bold", "fill", "regular"]);
      // Lo que queda es exactamente el original sin las tres entradas: mismo principio y mismo cierre.
      const entry = (s: string, w: string) => new RegExp(`\\n  \\[\\n    "${w}",\\n[\\s\\S]*?\\n  \\]`).exec(s)?.[0];
      for (const w of ["bold", "fill", "regular"]) expect(entry(out, w), file).toBe(entry(source, w));
      expect(out.slice(out.indexOf("\n]);")), file).toBe(source.slice(source.indexOf("\n]);")));
    }
  });

  it("falla con un mensaje claro si el paquete cambia de formato", () => {
    expect(() => loader.call({ resourcePath: "X.es.js" }, "export default 1")).toThrow(/cambió de formato/);
  });
});
