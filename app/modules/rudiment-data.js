// Rudiment data and links, without anything that needs a browser: used by modules/rudiment.js and by the
// request agent (agent/), which checks Claude's answers against it.
const RUDIMENTS = [
  // [id, name, group, Div (notes per 4/4 bar: 8 = eighths, 12 = eighth triplets, 16 = sixteenths), snare, sticking]
  ["single", "Single stroke roll", "Rolls", 16, "oooooooooooooooo", "RLRLRLRLRLRLRLRL"],
  ["double", "Double stroke roll", "Rolls", 16, "oooooooooooooooo", "RRLLRRLLRRLLRRLL"],
  ["triplets", "Single stroke triplets", "Rolls", 12, "OooOooOooOoo", "RLRLRLRLRLRL"],
  ["five", "Five stroke roll", "Rolls", 16, "ooooO---ooooO---", "RRLLR---LLRRL---"],
  ["paradiddle", "Single paradiddle", "Diddles", 16, "OoooOoooOoooOooo", "RLRRLRLLRLRRLRLL"],
  ["dblparadiddle", "Double paradiddle", "Diddles", 12, "OoooooOooooo", "RLRLRRLRLRLL"],
  ["paradiddlediddle", "Paradiddle-diddle", "Diddles", 12, "OoooooOooooo", "RLRRLLRLRRLL"],
  ["flam", "Flam", "Flams", 8, "ffffffff", "RLRLRLRL"],
  ["flamtap", "Flam tap", "Flams", 16, "fofofofofofofofo", "RRLLRRLLRRLLRRLL"],
  ["flamaccent", "Flam accent", "Flams", 12, "foofoofoofoo", "RLRLRLRLRLRL"],
  ["drag", "Drag", "Drags", 8, "dddddddd", "RLRLRLRL"]
].map(([id, name, group, div, snare, stick]) => ({ id, name, group, div, snare, stick }));

// "eigen": ">RLRR >LRLL" (> = accent, - = rest), repeated to fill the bar; null if it doesn't fit
function ownRudiment(text, div) {
  const notes = [];
  let acc = false;
  for (const ch of String(text || "").toUpperCase()) {
    if (ch === ">") acc = true;
    else if (ch === "R" || ch === "L") { notes.push([ch, acc ? "O" : "o"]); acc = false; }
    else if (ch === "-") { notes.push(["-", "-"]); acc = false; }
  }
  if (!notes.length || notes.length > div || div % notes.length) return null;
  const full = Array.from({ length: div }, (_, i) => notes[i % notes.length]);
  return { id: "eigen", name: "Eigen sticking", div, snare: full.map(n => n[1]).join(""), stick: full.map(n => n[0]).join("") };
}
const rudimentOf = d => d.rud === "eigen" ? ownRudiment(d.own, +d.div || 16) : RUDIMENTS.find(r => r.id === d.rud) || null;
// the Drumsheet link query for it
function rudimentQuery(d) {
  const r = rudimentOf(d);
  if (!r) return null;
  const n = r.div, beat = n / 4;
  const kick = d.kick ? Array.from({ length: n }, (_, i) => i % beat === 0 ? "o" : "-").join("") : "-".repeat(n);
  return "TimeSig=4/4&Div=" + n + "&Tempo=" + (+d.bpm || 80) + "&Measures=1&Title=" + encodeURIComponent(r.name) +
    "&H=|" + "-".repeat(n) + "|&S=|" + r.snare + "|&K=|" + kick + "|&Stickings=|" + r.stick + "|";
}

export { RUDIMENTS, ownRudiment, rudimentOf, rudimentQuery };
