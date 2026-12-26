// Adds texts to all the dictionaries (app/core/i18n-<language>.js, the list below) in one go.
// Usage: node tools/add-i18n.mjs file.json   with { "Dutch text": { "en": "…", "fr": "…", "es": "…", "de": "…", "pt": "…", "it": "…", "pl": "…", "ru": "…", "ar": "…", … }, … }
// and optionally "__rules": { "en": ["[/^…$/, m => …],", …], "fr": […], … } for texts with your own content in them.
// A text that is already in a dictionary is replaced there (so running it twice is harmless).
import { readFileSync, writeFileSync } from "node:fs";
const dir = new URL("../app/core/", import.meta.url);
const add = JSON.parse(readFileSync(process.argv[2], "utf8"));
const rules = add.__rules || {}; delete add.__rules;
for (const l of ["en", "fr", "es", "de", "pt", "it", "pl", "ru", "ar", "tr", "id", "uk", "ja", "ko", "zh", "sv", "da", "no", "fi", "cs", "ro", "hu", "el"]) {
  const U = l.toUpperCase(), file = new URL("i18n-" + l + ".js", dir);
  let src = readFileSync(file, "utf8");
  const lines = src.split("\n");
  const start = lines.findIndex(x => x.startsWith("const " + U + " = {"));
  const end = lines.findIndex((x, i) => i > start && x.startsWith("};"));
  const ins = [];
  for (const [nl, t] of Object.entries(add)) {
    if (t[l] == null) continue;
    const k = JSON.stringify(nl), v = JSON.stringify(t[l]);
    // replace an existing entry on its own line, else add one
    const at = lines.findIndex((x, i) => i > start && i < end && x.trim().startsWith(k + ":") && x.trim().endsWith(","));
    if (at >= 0 && lines[at].trim() === lines[at].trim().match(/^"(?:[^"\\]|\\.)*": "(?:[^"\\]|\\.)*",$/)?.[0]) lines[at] = "  " + k + ": " + v + ",";
    else ins.push("  " + k + ": " + v + ",");
  }
  lines.splice(end, 0, ...ins);
  if (rules[l] && rules[l].length) {
    const rStart = lines.findIndex(x => x.startsWith("const " + U + "_RULES = ["));
    const rEnd = lines.findIndex((x, i) => i > rStart && x.startsWith("];"));
    lines.splice(rEnd, 0, ...rules[l].map(r => "  " + r));
  }
  writeFileSync(file, lines.join("\n"));
}
console.log("added", Object.keys(add).length, "texts");
