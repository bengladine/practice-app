import { click, ensureAudio } from "../guitar/sound.js";
import { audio, metro, setMetro, stopMetronome, vizStart } from "./metronome.js";

// ---- a band that loops: bar after bar, at a tempo you can change while it plays ----
// startSeq (guitar/sound.js) plays equal steps at one tempo; here every bar is asked for when it comes up, so another
// groove, chord or meter comes in at the next bar, and setBpm() works at once. Positions count in quarter notes.
//   nextBar(i) → { len, count, unit, events: [{ at (quarter notes from the bar's start), play(time, quarter, later) }] }
//     quarter = how long a quarter note lasts now (s); later(time, fn) runs fn when that sound is heard
//   countIn: a bar of clicks first. Shares the metronome's on/off (its bar with Stop shows). Returns { setBpm }.
const AHEAD = .2;
function startBand({ bpm, countIn, nextBar, onStop }) {
  stopMetronome();
  ensureAudio();
  const timers = [], later = (t, fn) => timers.push(setTimeout(fn, Math.max(0, (t - audio.currentTime) * 1000)));
  // the tempo so far: position p sounds at t0 + (p - p0) quarter notes
  let cur = bpm, p0 = 0, t0 = audio.currentTime + .12;
  const at = p => t0 + (p - p0) * 60 / cur;
  let i = 0, end = 0, queue = [], barAt = 0;
  // what the metronome bar shows: its dots start again at every bar (another groove can have another meter)
  const per = unit => unit / 4;
  const show = b => {
    if (metro && metro.timer === timer) Object.assign(metro.visual, { t0: at(b.start), bar: b.count, per: per(b.unit), maat: b.count + "/" + b.unit });
  };
  const addBar = () => {
    const first = i === 0 && countIn, b = nextBar(first ? 0 : countIn ? i - 1 : i), start = end;
    if (first) for (let n = 0; n < b.count; n++) queue.push({ p: start + n / per(b.unit), play: t => click(t, n === 0) });
    else b.events.forEach(e => queue.push({ p: start + e.at, play: e.play }));
    const bar = { start, count: b.count, unit: b.unit };
    queue.push({ p: start, play: t => later(t, () => { barAt = start; show(bar); }) });
    end = start + b.len; i++;
    queue.sort((x, y) => x.p - y.p);
    return b;
  };
  const tick = () => {
    const until = audio.currentTime + AHEAD;
    while (at(end) < until + .05) addBar();
    while (queue.length && at(queue[0].p) < until) { const e = queue.shift(), t = at(e.p); if (t > audio.currentTime - .05) e.play(t, 60 / cur, later); }
    if (timers.length > 400) timers.splice(0, 200);   // long done
  };
  const b0 = addBar(), timer = setInterval(tick, 40);
  setMetro({ bpm, timer, onStop: () => { timers.forEach(clearTimeout); onStop && onStop(); },
    visual: { t0, bpm, bar: b0.count, per: per(b0.unit), maat: b0.count + "/" + b0.unit, countUntil: countIn ? at(end) : 0 } });
  tick();
  vizStart();
  return {
    setBpm(v) {
      if (v === cur || !metro || metro.timer !== timer) return;
      // what is already on its way keeps its time; from there on the new tempo
      const t = Math.max(t0, audio.currentTime + AHEAD), p = p0 + (t - t0) * cur / 60;
      p0 = p; t0 = t; cur = v;
      metro.bpm = v;
      Object.assign(metro.visual, { bpm: v, t0: at(barAt) }, metro.visual.countUntil > audio.currentTime ? { countUntil: at(b0.len) } : {});
    }
  };
}

export { startBand };
