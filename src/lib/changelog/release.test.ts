import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readChanges } from "../../../scripts/release-notes.mjs";
import { parsePublicChangelog } from "./parse-public-changelog";

const SCRIPT = path.resolve("scripts/release.mjs");
const TECH = "# Changelog\n\nIntro.\n\n---\n\n## [0.66.1] — 2026-12-28\n\n### Viejo\n\n- a\n";
const PUBLIC = "# Novedades\n\n## Cómo escribir una entrada acá\n\n- Regla.\n\n## 0.66.1 — 28 de diciembre de 2026\n\n- Viejo.\n";
const PKG = '{\n  "name": "x",\n  "version": "0.66.1",\n  "private": true\n}\n';

let dir: string;
const write = (file: string, text: string) => fs.writeFileSync(path.join(dir, file), text);
const now = new Date();
const TODAY = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
const TODAY_LONG = now.toLocaleDateString("es", { dateStyle: "long" });
const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");
const release = (...args: string[]) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: dir, encoding: "utf8" });
const snapshot = () => [read("package.json"), read("CHANGELOG.md"), read("CHANGELOG-PUBLIC.md"), fs.readdirSync(path.join(dir, "changes")).map((name) => [name, read(`changes/${name}`)])];

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "perze-release-"));
  fs.mkdirSync(path.join(dir, "changes"));
  write("changes/README.md", "# No es un cambio\n");
  write("package.json", PKG);
  write("CHANGELOG.md", TECH);
  write("CHANGELOG-PUBLIC.md", PUBLIC);
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("pnpm release", () => {
  it("joins every change into one version, using the highest bump, and deletes the files", () => {
    write("changes/a.md", "---\nbump: patch\n---\n\n## Técnico\n\n### Arreglo A\n\n- detalle a\n\n## Público\n\n### Arreglado\n\n- Se arregló A.\n");
    write("changes/b.md", "---\nbump: minor\n---\n\n## Técnico\n\n### Vista B (#133)\n\n- detalle b\n\n## Público\n\n### Nuevo\n\n- Podés ver B,\n  con detalle.\n");

    const result = release();

    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("0.66.1 → 0.67.0");
    expect(read("package.json")).toBe(PKG.replace("0.66.1", "0.67.0"));
    expect(read("CHANGELOG.md")).toBe(
      TECH.replace("## [0.66.1]", `## [0.67.0] — ${TODAY}\n\n### Arreglo A\n\n- detalle a\n\n### Vista B (#133)\n\n- detalle b\n\n---\n\n## [0.66.1]`),
    );
    expect(parsePublicChangelog(read("CHANGELOG-PUBLIC.md"))[0]).toEqual({
      type: "version",
      version: "0.67.0",
      date: TODAY_LONG,
      groups: [
        { heading: "Nuevo", items: ["Podés ver B, con detalle."] },
        { heading: "Arreglado", items: ["Se arregló A."] },
      ],
    });
    expect(read("CHANGELOG-PUBLIC.md")).toContain("- Viejo.");
    expect(fs.readdirSync(path.join(dir, "changes"))).toEqual(["README.md"]);
  });

  it("accepts CRLF files and `## ` lines inside code fences", () => {
    write("changes/a.md", "---\nbump: patch\n---\n\n## Técnico\n\n### A\n\n```markdown\n## Ejemplo\n```\n".replaceAll("\n", "\r\n"));
    const result = release();
    expect(result.stderr).toBe("");
    expect(read("CHANGELOG.md")).toContain(`## [0.66.2] — ${TODAY}\n\n### A\n\n\`\`\`markdown\n## Ejemplo\n\`\`\`\n\n---\n`);
  });

  it("leaves the public changelog alone when no change is user-facing", () => {
    write("changes/a.md", "---\nbump: patch\n---\n\n## Técnico\n\n### Interno\n\n- x\n");
    expect(release().status).toBe(0);
    expect(read("package.json")).toContain('"version": "0.66.2"');
    expect(read("CHANGELOG-PUBLIC.md")).toBe(PUBLIC);
  });

  it("omits the category heading when the version brings a single public item", () => {
    write("changes/a.md", "---\nbump: patch\n---\n\n## Técnico\n\n### A\n\n- x\n\n## Público\n\n### Arreglado\n\n- Se arregló A.\n");
    expect(release().status).toBe(0);
    expect(read("CHANGELOG-PUBLIC.md")).toContain(`## 0.66.2 — ${TODAY_LONG}\n\n- Se arregló A.\n\n## 0.66.1`);
  });

  it("fails without touching anything when there are no changes", () => {
    const before = snapshot();
    const result = release();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("No hay cambios en changes/");
    expect(snapshot()).toEqual(before);
  });

  it("rejects any argument instead of ignoring it and releasing", () => {
    write("changes/a.md", "---\nbump: patch\n---\n\n## Técnico\n\n### A\n\n- x\n");
    const before = snapshot();
    const result = release("--dry-run");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("--dry-run");
    expect(snapshot()).toEqual(before);
  });

  it.each([
    ["an unclosed code fence", "---\nbump: patch\n---\n\n## Técnico\n\n```\nx\n\n## Público\n\n### Nuevo\n\n- x\n", "sin cerrar"],
    ["an unknown bump", "---\nbump: big\n---\n\n## Técnico\n\n### A\n\n- x\n", "bump"],
    ["no technical section", "---\nbump: patch\n---\n\n## Público\n\n### Nuevo\n\n- x\n", "## Técnico"],
    ["an unknown section", "---\nbump: patch\n---\n\n## Técnico\n\n### A\n\n- x\n\n## Publico\n\n### Nuevo\n\n- x\n", "Publico"],
    ["an unknown public category", "---\nbump: patch\n---\n\n## Técnico\n\n### A\n\n- x\n\n## Público\n\n### Fixes\n\n- x\n", "Fixes"],
    ["a public item without category", "---\nbump: patch\n---\n\n## Técnico\n\n### A\n\n- x\n\n## Público\n\n- x\n", "categoría"],
    ["an indented line right after a category", "---\nbump: patch\n---\n\n## Técnico\n\n### A\n\n- x\n\n## Público\n\n### Nuevo\n\n- x\n\n### Arreglado\n\n  - suelta\n", "suelta"],
  ])("rejects %s, names the file and writes nothing", (_name, text, message) => {
    write("changes/good.md", "---\nbump: patch\n---\n\n## Técnico\n\n### A\n\n- x\n");
    write("changes/zz-bad.md", text);
    const before = snapshot();
    const result = release();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("changes/zz-bad.md");
    expect(result.stderr).toContain(message);
    expect(snapshot()).toEqual(before);
  });
});

it("every pending change in the repo is valid", () => {
  expect(() => readChanges(path.resolve("changes"))).not.toThrow();
});
