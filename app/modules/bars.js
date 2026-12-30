// ================= the bars of a drum groove: one groove, or beats to practise one by one =================
// A drum exercise can hold several bars that belong together but aren't one groove (five beats from a lesson).
// item.apart = the teacher (or you, in the form) says so; whoever practises can switch it for themselves: sections.main.apart.
// true: every bar on its own; or where the groups start: "1,4,5" = bars 1 to 3 together, then 4, then 5. Then the practice
// screen (modules/groove.js) plays one group at a time: sections.main.beatNow (a bar in it), .beatsOk = the bars that work.

const barsOf = groove => { const m = String(groove || "").match(/(?:^|&)Measures=(\d+)/i); return m ? Math.max(1, +m[1]) : 1; };
// st: the section's state. Only with more than one bar
// An exercise from before this choice existed has no .apart: it stays one groove, without the switch (new ones get true, groups or false)
const hasChoice = item => item.apart != null && barsOf(item.groove) > 1;
const apartOf = (item, st) => hasChoice(item) ? (st || {}).apart ?? item.apart : false;
const isApart = (item, st) => barsOf(item.groove) > 1 && !!apartOf(item, st);
// the groups of n bars: [[1, 2, 3], [4], [5]]; v: as in item.apart
function groupsOf(n, v) {
  const starts = v === true ? null : String(v || "1").split(",").map(Number), out = [];
  for (let k = 1; k <= n; k++) if (k === 1 || !starts || starts.includes(k)) out.push([k]); else out[out.length - 1].push(k);
  return out;
}
// bar k (2 or later) with the one before it, or on its own again
function flipJoin(n, v, k) {
  const starts = groupsOf(n, v).map(g => g[0]), now = starts.includes(k) ? starts.filter(x => x !== k) : starts.concat(k).sort((a, b) => a - b);
  return now.length === n ? true : now.join(",");
}
// a group works when all its bars do
const groupOk = (g, ok) => g.every(k => (ok || []).includes(k));
const groupName = g => g.length > 1 ? g[0] + "–" + g[g.length - 1] : String(g[0]);

const gcd = (a, b) => b ? gcd(b, a % b) : a;
// How a riff of `riff` bars lies over the drums. bars: the numbers of the bars that play; apart: one bar that repeats; at: the bar you hear
// now, counted from the start (-1: nothing plays).
// → { drums: [{ n, on }], riff: [{ bars, whole, on }], again } (again: after how many bars they start together again)
function fitOf({ apart, bars, riff, at = -1 }) {
  const D = bars.length, n = apart ? riff * Math.ceil(4 / riff) : riff % D ? D : riff, again = apart ? riff : D * riff / gcd(D, riff);
  const from = at < 0 ? 0 : Math.floor(at / n) * n, p = at < 0 ? -1 : at - from;
  const drums = Array.from({ length: n }, (_, i) => ({ n: bars[i % D], on: i === p })), parts = [];
  for (let i = 0; i < n;) {
    const len = Math.min(riff - (from + i) % riff, n - i);
    parts.push({ bars: len, whole: len === riff, on: p >= i && p < i + len });
    i += len;
  }
  return { drums, riff: parts, again };
}

// do they come out together: one bar that repeats always does, else one is a whole number of times the other
const comesOut = ({ apart, bars }, riff) => apart || bars.length % riff === 0 || riff % bars.length === 0;

export { apartOf, barsOf, comesOut, fitOf, flipJoin, groupName, groupOk, groupsOf, hasChoice, isApart };
