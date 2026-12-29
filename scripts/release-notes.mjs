// @ts-check
import fs from "node:fs";
import path from "node:path";

/**
 * Cada PR deja su entrada de changelog en un archivo propio de `changes/` y
 * `pnpm release` las junta. Si cada PR editara `package.json` y los changelogs,
 * dos PR abiertos a la vez chocarían siempre en las mismas líneas.
 * El formato está en `changes/README.md`.
 */

const BUMPS = /** @type {const} */ (["patch", "minor", "major"]);
const CATEGORIES = ["Nuevo", "Mejorado", "Arreglado"];

/**
 * @typedef {object} Change
 * @property {typeof BUMPS[number]} bump
 * @property {string} technical
 * @property {{ category: string; item: string }[]} publicItems
 */

/** @param {string} text @returns {Change} */
function parseChange(text) {
  const frontmatter = text.match(/^---\nbump: *(\S+) *\n---\n/);
  const bump = BUMPS.find((b) => b === frontmatter?.[1]);
  if (!frontmatter || !bump) throw new Error(`tiene que empezar con "bump: ${BUMPS.join(" | ")}" entre dos líneas "---"`);

  /** @type {Record<string, string>} */
  const sections = {};
  let section = "";
  let inFence = false;
  for (const line of text.slice(frontmatter[0].length).split("\n")) {
    if (line.trimStart().startsWith("```")) inFence = !inFence;
    const name = inFence ? undefined : line.match(/^## (.+)$/)?.[1]?.trim();
    if (name === undefined) {
      if (section) sections[section] += `${line}\n`;
      else if (line.trim()) throw new Error('hay texto antes de "## Técnico"');
      continue;
    }
    if (name !== "Técnico" && name !== "Público") throw new Error(`sección desconocida "## ${name}": solo "## Técnico" y "## Público"`);
    if (name in sections) throw new Error(`sección repetida "## ${name}"`);
    sections[name] = "";
    section = name;
  }

  if (inFence) throw new Error("hay un bloque de código sin cerrar");

  const technical = sections["Técnico"]?.trim();
  if (!technical) throw new Error('falta el contenido de "## Técnico"');

  /** @type {Change["publicItems"]} */
  const publicItems = [];
  let category = "";
  for (const line of (sections["Público"] ?? "").split("\n")) {
    if (!line.trim()) continue;
    const heading = line.match(/^### (.+)$/)?.[1]?.trim();
    if (heading) {
      if (!CATEGORIES.includes(heading)) throw new Error(`categoría pública desconocida "${heading}": ${CATEGORIES.join(", ")}`);
      category = heading;
    } else if (line.startsWith("- ")) {
      if (!category) throw new Error(`en "## Público" cada línea va debajo de una categoría: ${CATEGORIES.join(", ")}`);
      publicItems.push({ category, item: line });
    } else {
      const last = publicItems.at(-1);
      if (!last || last.category !== category || !line.startsWith("  ")) throw new Error(`línea inesperada en "## Público": ${line}`);
      last.item += `\n${line}`;
    }
  }
  if ("Público" in sections && publicItems.length === 0) throw new Error('"## Público" está vacío: borralo si el cambio no se nota al usar la app');

  return { bump, technical, publicItems };
}

/** @param {string} dir @returns {{ file: string; change: Change }[]} */
export function readChanges(dir) {
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".md") && name !== "README.md")
    .sort()
    .map((name) => {
      const file = path.join(dir, name);
      try {
        return { file, change: parseChange(fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n")) };
      } catch (error) {
        throw new Error(`changes/${name}: ${error instanceof Error ? error.message : error}`);
      }
    });
}

/** @param {string} version @param {Change[]} changes */
export function nextVersion(version, changes) {
  const match = version.match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!match) throw new Error(`versión inválida en package.json: ${version}`);
  const [major, minor, patch] = match.slice(1).map(Number);
  const level = Math.max(...changes.map((c) => BUMPS.indexOf(c.bump)));
  if (level === 2) return `${Number(major) + 1}.0.0`;
  if (level === 1) return `${major}.${Number(minor) + 1}.0`;
  return `${major}.${minor}.${Number(patch) + 1}`;
}

/**
 * Inserta la versión nueva arriba de la más reciente.
 * @param {string} changelog @param {RegExp} latest @param {string} entry @param {string} file
 */
function insertBefore(changelog, latest, entry, file) {
  const at = changelog.search(latest);
  if (at === -1) throw new Error(`no encontré la última versión en ${file}`);
  return changelog.slice(0, at) + entry + changelog.slice(at);
}

/** @param {string} changelog @param {string} version @param {string} isoDate @param {Change[]} changes */
export function addTechnicalEntry(changelog, version, isoDate, changes) {
  const body = changes.map((c) => c.technical).join("\n\n");
  return insertBefore(changelog, /^## \[\d/m, `## [${version}] — ${isoDate}\n\n${body}\n\n---\n\n`, "CHANGELOG.md");
}

/** @param {string} changelog @param {string} version @param {string} isoDate @param {Change[]} changes */
export function addPublicEntry(changelog, version, isoDate, changes) {
  const items = changes.flatMap((c) => c.publicItems);
  if (items.length === 0) return changelog;
  const body =
    items.length === 1
      ? items[0]?.item
      : CATEGORIES.map((category) => ({ category, own: items.filter((i) => i.category === category) }))
          .filter(({ own }) => own.length > 0)
          .map(({ category, own }) => `### ${category}\n\n${own.map((i) => i.item).join("\n")}`)
          .join("\n\n");
  const date = new Intl.DateTimeFormat("es", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${isoDate}T00:00:00Z`));
  return insertBefore(changelog, /^## \d/m, `## ${version} — ${date}\n\n${body}\n\n`, "CHANGELOG-PUBLIC.md");
}
