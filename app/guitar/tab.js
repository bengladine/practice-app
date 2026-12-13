import { slug } from "../core/dom.js";
import { isDrill } from "../modules/index.js";
import { isChordName } from "./sheets.js";

// ================= tab → parts =================
// Ultimate Guitar tabs have headings like [Intro], [Verse 1], [Riff 2]. Every heading starts a part.
// Text before the first heading becomes "Begin"; no headings at all = one part "Heel het liedje".
function cleanTab(t) {
  return unwrapTab(String(t || "").replace(/\r/g, "")
    .replace(/\[\/?(ch|tab)\]/g, ""))       // UG's own markup, when copied from the source
    .replace(/\n{4,}/g, "\n\n\n").replace(/\s+$/, "");
}
// Copying a tab on a phone often breaks the long string lines: "e|----…" with the rest ("-----|")
// on lines further down. A block of 4–7 string lines followed by just as many lines that look like
// tab but have no string name = the broken-off ends; glue them back on.
function unwrapTab(text) {
  const L = text.split("\n");
  const isStr = l => /^\s*[a-gA-G][#b]?\s*[|:]/.test(l);
  const isRest = l => l.trim() !== "" && !isStr(l) && /^\s*[-|0-9hpbr\/\\~x()<>^.*]/i.test(l) && (l.match(/-/g) || []).length >= 2;
  const out = [];
  for (let i = 0; i < L.length;) {
    let n = 0;
    while (i + n < L.length && isStr(L[i + n])) n++;
    if (n >= 4 && n <= 7) {
      const rest = L.slice(i + n, i + 2 * n);
      if (rest.length === n && rest.every(isRest)) {
        for (let j = 0; j < n; j++) out.push(L[i + j].replace(/\s+$/, "") + rest[j].trim());
        i += 2 * n; continue;
      }
    }
    if (n) { out.push(...L.slice(i, i + n)); i += n; } else { out.push(L[i]); i++; }
  }
  return out.join("\n");
}
function parseSections(tab) {
  const lines = cleanTab(tab).split("\n");
  const out = [], seen = {};
  let cur = null;
  const push = title => {
    const base = slug(title);
    seen[base] = (seen[base] || 0) + 1;
    cur = { key: seen[base] > 1 ? base + "-" + seen[base] : base, title, lines: [] };
    out.push(cur);
  };
  for (const line of lines) {
    const h = line.match(/^\s*\[([^\]]{1,40})\]\s*$/);
    if (h && isChordName(h[1])) { if (!cur) push("Begin"); cur.lines.push(line); continue; }
    if (h) { push(h[1].trim()); continue; }
    if (!cur) { if (!line.trim()) continue; push("Begin"); }
    cur.lines.push(line);
  }
  if (out.length === 1 && out[0].title === "Begin") out[0].title = "Heel het liedje";
  // same heading twice → "Chorus (2)"
  const count = {};
  out.forEach(s => { const n = count[s.title] = (count[s.title] || 0) + 1; if (n > 1) s.title += " (" + n + ")"; });
  out.forEach(s => {
    while (s.lines.length && !s.lines[0].trim()) s.lines.shift();
    while (s.lines.length && !s.lines[s.lines.length - 1].trim()) s.lines.pop();
    s.text = s.lines.join("\n");
  });
  // a repeated [Chorus] without text of its own shows the first one's
  out.forEach(s => {
    if (!s.text) { const base = s.title.replace(/ \(\d+\)$/, ""); const twin = out.find(o => o !== s && o.title === base && o.text); if (twin) s.text = twin.text; }
  });
  return out;
}
// Parts of an item. Only a PDF/photo and no tab text? Then the whole thing is one part.
function partsOf(item) {
  if (isDrill(item)) return [{ key: "main", title: item.title, text: "" }];
  const p = parseSections(item.tab);
  // only files, or nothing at all yet (a free exercise like "Solo maken"): one part for the whole thing, so it can
  // still be pinned to "Nu oefenen" and practised with the metronome
  if (!p.length) {
    const whole = { key: "geheel", title: item.kind === "oefening" ? "Heel de oefening" : "Heel het liedje", text: "" };
    // parts named on the item ("Onderdelen toevoegen", screens/drum-form.js), next to the whole thing
    const seen = {};
    return [whole].concat((item.parts || []).filter(t => String(t || "").trim()).map(t => {
      const base = "p-" + slug(t), n = seen[base] = (seen[base] || 0) + 1;
      return { key: n > 1 ? base + "-" + n : base, title: String(t).trim(), text: "" };
    }));
  }
  if (p.length === 1 && p[0].title === "Heel het liedje" && item.kind === "oefening") p[0].title = "Heel de oefening";
  return p;
}
// "2-3, 5" → [2,3,5]
function pageList(str, max) {
  const out = [];
  String(str || "").split(/[,;\s]+/).forEach(x => {
    const m = x.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) return;
    const a = +m[1], b = m[2] ? +m[2] : a;
    for (let i = Math.min(a, b); i <= Math.max(a, b) && i <= max; i++) if (i >= 1 && !out.includes(i)) out.push(i);
  });
  return out.length ? out : Array.from({ length: max }, (_, i) => i + 1);
}

export { cleanTab, pageList, parseSections, partsOf, unwrapTab };
