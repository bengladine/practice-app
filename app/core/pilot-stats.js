// The owner's pilot numbers, computed from pilotWeeks/<sid> (written by the student's app, core/homework.js):
// { teacher, joined, opened: [Monday, ...], practised: [Monday, ...] }. No imports, so it can be tested on its own.
// The question it answers: do students still practise in their 2nd, 3rd, 4th week with a teacher?

const WEEKS = 6;   // columns: week 1 … week 6 after joining
const pad = n => String(n).padStart(2, "0");
const key = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
function mondayOf(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
const plusWeeks = (monday, n) => { const x = new Date(monday); x.setDate(x.getDate() + 7 * n); return key(x); };

// a student's retention: weeks since joining, weeks they practised, practice days in the last 28 days (newer apps
// send the dates; null = not known), and the newest homework {date, of, ticked}
function studentInfo(d, now = new Date()) {
  const thisMonday = key(mondayOf(now)), start = mondayOf(d.joined ? new Date(d.joined) : now);
  let weeksSince = 0;
  while (weeksSince < 520 && plusWeeks(start, weeksSince) <= thisMonday) weeksSince++;
  const from = new Date(now); from.setDate(from.getDate() - 27);
  const practised = d.practised || [];
  return { teacher: d.teacher, joined: d.joined || 0, weeksSince, weeksActive: new Set(practised).size,
    active4: [0, 1, 2, 3].some(n => { const m = mondayOf(now); m.setDate(m.getDate() - 7 * n); return practised.includes(key(m)); }),
    days28: Array.isArray(d.days) ? d.days.filter(x => x >= key(from) && x <= key(now)).length : null,
    hw: d.hw || null };
}

// rows: one per teacher (and "all" first), each { teacher, students, active4 (practised in the last 4 weeks),
// thisWeek: {practised, opened}, weeks: [{reached, practised}], list: [studentInfo, …] (newest first) }
function pilotStats(docs, now = new Date()) {
  const thisMonday = key(mondayOf(now));
  const row = teacher => ({ teacher, students: 0, active4: 0, list: [], thisWeek: { practised: 0, opened: 0 },
    weeks: Array.from({ length: WEEKS }, () => ({ reached: 0, practised: 0 })) });
  const all = row("all"), by = {};
  for (const d of docs) {
    if (!d || !d.teacher) continue;
    const r = by[d.teacher] = by[d.teacher] || row(d.teacher);
    const start = mondayOf(d.joined ? new Date(d.joined) : now);
    const practised = new Set(d.practised || []), opened = new Set(d.opened || []);
    const info = studentInfo(d, now);
    r.list.push(info);
    for (const x of [all, r]) {
      x.students++;
      if (info.active4) x.active4++;
      if (practised.has(thisMonday)) x.thisWeek.practised++;
      if (opened.has(thisMonday) || practised.has(thisMonday)) x.thisWeek.opened++;
      for (let n = 0; n < WEEKS; n++) {
        const w = plusWeeks(start, n);
        if (w > thisMonday) break;          // that week hasn't started yet for this student
        x.weeks[n].reached++;
        if (practised.has(w)) x.weeks[n].practised++;
      }
    }
  }
  Object.values(by).forEach(r => r.list.sort((a, b) => b.joined - a.joined));
  return [all, ...Object.values(by).sort((a, b) => b.students - a.students)];
}

export { WEEKS, pilotStats, studentInfo };
