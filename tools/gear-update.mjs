// After a new CAD export: converts the models, all at once, then takes their pictures.
//   npm run gear:update -- <export folder> [item ...]
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ITEMS } from "./gear-items.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const [folder, ...asked] = process.argv.slice(2);
const items = asked.length ? asked : ITEMS.map((item) => item.id);
const run = (tool, ...args) => new Promise((resolve) => {
  spawn(process.execPath, [join(here, tool), ...args], { stdio: "inherit" }).on("exit", (code) => resolve(code));
});
const results = folder ? await Promise.all(items.map((item) => run("gear-models.mjs", folder, item))) : [await run("gear-models.mjs")];
process.exitCode = results.find((code) => code) || await run("gear-stills.mjs", ...items);
