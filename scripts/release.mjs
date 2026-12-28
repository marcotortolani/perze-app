// @ts-check
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { addPublicEntry, addTechnicalEntry, nextVersion, readChanges } from "./release-notes.mjs";

/**
 * `pnpm release` — junta los archivos de `changes/` en una versión: sube
 * `package.json`, escribe los dos changelogs y borra los archivos usados.
 * No commitea ni pushea. Todo se arma en memoria antes de escribir: un archivo
 * inválido corta sin tocar nada.
 */
try {
  const { values } = parseArgs({ options: { date: { type: "string" } } });
  // `sv` formatea como AAAA-MM-DD, en la hora local de quien publica.
  const date = values.date ?? new Intl.DateTimeFormat("sv").format(new Date());
  const root = process.cwd();
  const read = (/** @type {string} */ file) => fs.readFileSync(path.join(root, file), "utf8");

  const pending = readChanges(path.join(root, "changes"));
  if (pending.length === 0) throw new Error("No hay cambios en changes/: nada que publicar.");
  const changes = pending.map((p) => p.change);

  const packageJson = read("package.json");
  const current = JSON.parse(packageJson).version;
  const version = nextVersion(current, changes);
  const output = {
    "package.json": packageJson.replace(`"version": "${current}"`, `"version": "${version}"`),
    "CHANGELOG.md": addTechnicalEntry(read("CHANGELOG.md"), version, date, changes),
    "CHANGELOG-PUBLIC.md": addPublicEntry(read("CHANGELOG-PUBLIC.md"), version, date, changes),
  };

  for (const [file, text] of Object.entries(output)) fs.writeFileSync(path.join(root, file), text);
  for (const { file } of pending) fs.rmSync(file);

  console.log(`Versión ${current} → ${version} con ${pending.length} cambio(s). Revisá el diff y commiteá.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
