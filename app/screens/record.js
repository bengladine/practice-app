import { el, rid, toast } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { metro } from "../core/metronome.js";
import { KEEP, deleteTake, saveTake, takesOf } from "../core/recordings.js";

// ================= "Opnemen" on the practice screen =================
// 🎙 Opnemen → a running clock and ■ Stop (at most MAX seconds); the take is kept on this device (core/recordings.js)
// with the tempo the metronome was on. Play it back right there; the last few takes stay, newest first.
// Recording while the metronome plays is fine: hearing the click in the take shows whether you rush or drag.
const MAX = 300;
const mmss = n => Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
function pickMime() {
  if (!window.MediaRecorder) return null;
  for (const m of ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"]) if (MediaRecorder.isTypeSupported(m)) return m;
  return "";
}
const when = at => { const d = new Date(at), today = new Date().toDateString() === d.toDateString();
  return (today ? "Vandaag" : d.toLocaleDateString(undefined, { day: "numeric", month: "short" })) + " " + d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }); };

function recordCard(song, sec) {
  const key = song.id + "/" + sec.key;
  const list = el("div", { class: "takes" });
  const btn = el("button", { class: "rec-btn", title: "Opnames blijven op dit toestel (de laatste " + KEEP + ")." });
  const clock = el("span", { class: "rec-clock" });
  let rec = null;
  const drawBtn = () => { btn.textContent = ""; btn.classList.toggle("on", !!rec); btn.append(icon(rec ? "stop" : "mic", 18), rec ? " Stop" : " Opnemen"); clock.textContent = rec ? "0:00" : ""; };
  const urls = [];
  const drawList = async () => {
    let takes = [];
    try { takes = await takesOf(key); } catch (e) { list.textContent = ""; list.append(el("p", { class: "hint" }, "Opnames bewaren lukt niet in deze browser.")); return; }
    urls.splice(0).forEach(u => URL.revokeObjectURL(u));
    list.textContent = "";
    takes.forEach(t => {
      const url = URL.createObjectURL(t.blob); urls.push(url);
      list.append(el("div", { class: "take" },
        el("div", { class: "take-head" }, el("span", { class: "hint", style: "margin:0" }, when(t.at) + (t.bpm ? " · " + t.bpm + " bpm" : "") + " · " + mmss(t.secs)),
          el("button", { class: "small ghost", title: "Verwijderen", "aria-label": "Verwijderen", onclick: async () => { await deleteTake(t.id); drawList(); } }, icon("trash", 16))),
        el("audio", { controls: "", src: url, preload: "metadata" })));
    });
    // no takes yet: one short line (the full explanation is the button's tooltip)
    if (!takes.length) list.append(el("p", { class: "hint", style: "margin:4px 0 0" }, "Luister terug wat je tijdens het spelen mist."));
  };
  const stop = () => { if (rec && rec.mr.state === "recording") rec.mr.stop(); };
  btn.onclick = async () => {
    if (rec) return stop();
    const mime = pickMime();
    if (mime == null || !navigator.mediaDevices) return toast("Opnemen lukt niet in deze browser.");
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
    catch (e) { return toast("Geen toegang tot de microfoon. Sta het toe in de instellingen van je browser of gsm.", 5000); }
    const mr = new MediaRecorder(stream, Object.assign({ audioBitsPerSecond: 64000 }, mime ? { mimeType: mime } : {}));
    const r = rec = { mr, chunks: [], t0: Date.now(), bpm: metro && metro.bpm ? metro.bpm : null, mime: mr.mimeType || mime || "audio/webm" };
    mr.ondataavailable = ev => { if (ev.data && ev.data.size) r.chunks.push(ev.data); };
    mr.onstop = async () => {
      stream.getTracks().forEach(t => t.stop()); clearInterval(r.timer); rec = null; drawBtn();
      const secs = Math.max(1, Math.round((Date.now() - r.t0) / 1000));
      try { await saveTake({ id: rid(), key, at: r.t0, bpm: r.bpm, secs, mime: r.mime, blob: new Blob(r.chunks, { type: r.mime }) }); }
      catch (e) { return toast("Bewaren mislukt: " + (e.message || e)); }
      if (list.isConnected) drawList();
    };
    mr.start(1000);
    drawBtn();
    r.timer = setInterval(() => {
      const s = Math.floor((Date.now() - r.t0) / 1000);
      clock.textContent = mmss(s);
      // left the screen, or the limit: stop (the take is still kept)
      if (!btn.isConnected || s >= MAX) stop();
    }, 250);
  };
  drawBtn(); drawList();
  return el("section", { class: "card" },
    el("div", { class: "row", style: "margin:0;justify-content:space-between;align-items:center" }, el("span", { class: "label", style: "margin:0" }, "Opnames"),
      el("span", { class: "row", style: "margin:0;gap:10px;align-items:center" }, clock, btn)),
    list);
}

export { recordCard };
