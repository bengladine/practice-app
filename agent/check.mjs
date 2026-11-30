// Checks a change Claude made for a request, before it becomes a pull request (request-build.yml):
//  1. only files under app/ changed (the agent, workflows and docs are off limits);
//  2. every app JavaScript file parses as an ES module;
//  3. every import names something its target file exports, and no file assigns to an imported name.
// usage: node check.mjs [base-ref]   (base-ref: what to compare with for 1., default origin/main)
// Exit code 0 = fine, 1 = problems (listed).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as acorn from "acorn";
import * as walk from "acorn-walk";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appDir = path.join(root, "app");

export function changedFiles(base) {
  const out = execFileSync("git", ["diff", "--name-only", base, "--"], { cwd: root, encoding: "utf8" });
  const untracked = execFileSync("git", ["ls-files", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8" });
  return [...new Set((out + "\n" + untracked).split("\n").map(s => s.trim()).filter(Boolean))];
}

function jsFiles(dir) {
  const out = [];
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) { if (!["lib", "img"].includes(f)) out.push(...jsFiles(p)); }
    else if (f.endsWith(".js") && f !== "sw.js") out.push(p);
  }
  return out;
}

export function checkModules(dir = appDir) {
  const problems = [], parsed = {};
  const files = jsFiles(dir);
  for (const f of files) {
    try { parsed[f] = acorn.parse(fs.readFileSync(f, "utf8"), { ecmaVersion: "latest", sourceType: "module", locations: true }); }
    catch (e) { problems.push(path.relative(root, f) + ": does not parse: " + e.message); }
  }
  const exportsOf = f => {
    const exp = new Set();
    for (const n of (parsed[f] || { body: [] }).body) {
      if (n.type !== "ExportNamedDeclaration") continue;
      n.specifiers.forEach(s => exp.add(s.exported.name));
      if (n.declaration && n.declaration.id) exp.add(n.declaration.id.name);
      if (n.declaration && n.declaration.declarations) n.declaration.declarations.forEach(d => exp.add(d.id.name));
    }
    return exp;
  };
  for (const f of Object.keys(parsed)) {
    const imported = new Set();
    for (const n of parsed[f].body) {
      if (n.type !== "ImportDeclaration" || !n.source.value.startsWith(".")) continue;
      const target = path.resolve(path.dirname(f), n.source.value);
      if (!parsed[target]) { problems.push(path.relative(root, f) + ": imports a missing file " + n.source.value); continue; }
      const exp = exportsOf(target);
      for (const s of n.specifiers) {
        imported.add(s.local.name);
        if (s.type === "ImportSpecifier" && !exp.has(s.imported.name)) problems.push(path.relative(root, f) + ": " + n.source.value + " has no export " + s.imported.name);
      }
    }
    // assigning to an imported binding fails at runtime (unless a local declaration shadows it)
    walk.ancestor(parsed[f], {
      AssignmentExpression(n, anc) {
        if (n.left.type !== "Identifier" || !imported.has(n.left.name)) return;
        const shadowed = anc.some(a => /Function/.test(a.type) && declares(a, n.left.name));
        if (!shadowed) problems.push(path.relative(root, f) + ":" + n.loc.start.line + ": assigns to imported " + n.left.name);
      }
    });
  }
  return { files: files.length, problems };
}
function declares(fn, name) {
  let found = false;
  (fn.params || []).forEach(p => walk.full(p, x => { if (x.type === "Identifier" && x.name === name) found = true; }));
  walk.full(fn.body, x => { if (x.type === "VariableDeclarator") walk.full(x.id, y => { if (y.type === "Identifier" && y.name === name) found = true; }); });
  return found;
}

if (import.meta.url === "file://" + process.argv[1]) {
  const base = process.argv[2] || "origin/main";
  const problems = [];
  const outside = changedFiles(base).filter(f => !f.startsWith("app/"));
  outside.forEach(f => problems.push("changed outside app/: " + f));
  const m = checkModules();
  problems.push(...m.problems);
  console.log(m.files + " files checked, " + problems.length + " problem(s)");
  problems.forEach(p => console.log(" - " + p));
  process.exit(problems.length ? 1 : 0);
}
