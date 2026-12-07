import { addDays, today, todayKey, ymd } from "./dom.js";

// ================= the streak =================
// Days you practised (meta.days, "YYYY-MM-DD"). Up to REST days in a row without practice don't break it: those are
// rest days (shown in blue), because musicians rest and a streak that breaks too easily gets dropped. The number is
// the days you practised in the chain, not the calendar days. A third day off in a row ends it.
const REST = 2;
// { n: practised days in the chain, rest: Set of rest days in it, lead: days off since the last practice (not counting
//   today), todayDone, atRisk: today is the last chance to keep it }
function streakInfo(days) {
  const set = new Set(days || []), rest = new Set(), todayDone = set.has(todayKey);
  let n = 0, gap = [], lead = null, d = today;
  for (let i = 0; i < 1000; i++, d = addDays(d, -1)) {
    const k = ymd(d);
    if (set.has(k)) { if (lead == null) lead = gap.length; n++; gap.forEach(x => rest.add(x)); gap = []; continue; }
    if (k === todayKey) continue;                     // today isn't over yet
    gap.push(k);
    if (gap.length > REST) break;
  }
  if (lead == null) lead = gap.length;
  return { n, rest, lead, todayDone, atRisk: !todayDone && n > 0 && lead === REST };
}

export { REST, streakInfo };
