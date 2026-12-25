import { addDays, today, todayKey, ymd } from "./dom.js";
import { locale } from "./i18n.js";

// ================= an exercise with an end date =================
// Any exercise or song can have an end date ("Klaar tegen") and practice days; there is no separate goal to make.
// On the item: due ("yyyy-mm-dd"), dueFrom (the day it was set), dueDays ([0..6], Monday = 0). All null without a date.
// Per part: sections.<part>.prac = the days it was practised (core/state.js: something ticked, or a minute played),
// for "last practised" and for the practice days on the streak card.

const DAY = 864e5, SOON = 10;
const parse = s => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); };
const between = (a, b) => Math.round((b - a) / DAY);
const wdOf = d => (d.getDay() + 6) % 7;
const fmtDay = s => parse(s).toLocaleDateString(locale(), { day: "numeric", month: "short" });
// n months after a day; 31 January + 1 month = 28 February, not 3 March
function addMonths(key, n) {
  const d = parse(key), last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
  return ymd(new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last)));
}

// the day a step of the tempo ladder is due: spread evenly, the last one on the end date
const stepDue = (s, i, n) => {
  const from = parse(s.dueFrom || todayKey);
  return ymd(addDays(from, Math.round(between(from, parse(s.due)) * (i + 1) / n)));
};
// null without an end date, else { left (days), frac (of the time, still to go), soon, over }
// soon = almost due, or behind: a step that should be ticked by now isn't (tempos + ticks given)
function dueInfo(s, tempos, ticks) {
  if (!s || !s.due) return null;
  const end = parse(s.due), left = between(today, end), total = Math.max(1, between(parse(s.dueFrom || todayKey), end));
  const behind = !!tempos && tempos.some((t, i) => !(ticks || []).includes(t) && stepDue(s, i, tempos.length) < todayKey);
  return { left, frac: Math.max(0, Math.min(1, left / total)), soon: left <= SOON || behind, over: left < 0 };
}
const leftText = left => left < 0 ? "De tijd is om" : left === 0 ? "vandaag" : left === 1 ? "nog 1 dag" : left > 13 ? "nog " + Math.ceil(left / 7) + " weken" : "nog " + left + " dagen";

// days since a part was last practised; null = never (or not known: it is kept since the end dates came)
function lastPractised(st) {
  const p = (st && st.prac) || [];
  return p.length ? Math.max(0, between(parse(p[p.length - 1]), today)) : null;
}
// is this item planned on that day
const plannedOn = (s, day) => {
  const k = ymd(day);
  return !!s.due && (s.dueDays || []).includes(wdOf(day)) && k >= (s.dueFrom || todayKey) && k <= s.due;
};

export { addMonths, dueInfo, fmtDay, lastPractised, leftText, plannedOn, stepDue };
