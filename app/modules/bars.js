// ================= the bars of a drum groove: one groove, or beats to practise one by one =================
// A drum exercise can hold several bars that belong together but aren't one groove (five beats from a lesson).
// item.apart = the teacher (or you, in the form) says so; whoever practises can switch it for themselves: sections.main.apart.
// Then the practice screen (modules/groove.js) plays one bar at a time: sections.main.beatNow (1-based), .beatsOk = the ones
// that work.

const barsOf = groove => { const m = String(groove || "").match(/(?:^|&)Measures=(\d+)/i); return m ? Math.max(1, +m[1]) : 1; };
// st: the section's state. Only with more than one bar
const isApart = (item, st) => barsOf(item.groove) > 1 && !!((st || {}).apart ?? item.apart);
// the beats that work, without ones the groove no longer has
const beatsOk = (item, st) => ((st || {}).beatsOk || []).filter(k => k >= 1 && k <= barsOf(item.groove));

const gcd = (a, b) => b ? gcd(b, a % b) : a;
// How a riff of `riff` bars lies over the drums. bars: the numbers of the bars that play (one when apart); at: the bar you hear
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

export { barsOf, beatsOk, fitOf, isApart };
