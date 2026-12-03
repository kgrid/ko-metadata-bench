import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Copies app/ko-config-explorer.js (the pure evaluation-configuration model) into the
// standalone edition, so both editions read the declared evaluation conditions with the same code and wording.
const root = process.cwd();
const moduleSource = readFileSync(join(root, "app/ko-config-explorer.js"), "utf8");
const names = [...moduleSource.matchAll(/^export (?:const|function) ([A-Za-z0-9_]+)/gm)].map((match) => match[1]);
if (!names.length) throw new Error("app/ko-config-explorer.js exports nothing");
const source = moduleSource.replace(/^import .*\n/gm, "").replace(/^export /gm, "").trim();
const start = "/* KO_CONFIG_EXPLORER_START */";
const end = "/* KO_CONFIG_EXPLORER_END */";
const block = `${start}\nconst KoConfigExplorer = (() => {\n${source}\nreturn Object.freeze({ ${names.join(", ")} });\n})();\n${end}`;
const path = join(root, "outputs/Knowledge-Object-Workbench.html");
let html = readFileSync(path, "utf8");
const from = html.indexOf(start);
const through = html.indexOf(end, from);
if (from >= 0 || through >= 0) {
  if (from < 0 || through < 0) throw new Error("Incomplete standalone evaluation-configuration block");
  html = html.slice(0, from) + block + html.slice(through + end.length);
} else {
  const anchor = html.indexOf("function openKnowledgeObjectGraphicView(objectId,kind=\"overview\"){");
  if (anchor < 0) throw new Error("Standalone evaluation-configuration insertion point not found");
  html = html.slice(0, anchor) + block + "\n" + html.slice(anchor);
}
writeFileSync(path, html);
