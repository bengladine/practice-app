import { micProblem, micStream } from "../core/mic-in.js";
import { el, toast } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { clipUrl, markSolved, seenAt, sendClip, sendMessage } from "../core/homework.js";

// ================= questions and recordings per homework exercise =================
// One conversation per exercise, the same card for the student (practice screen) and the teacher (student screen).
// A message marked "solved" closes that round: it folds away and a new question starts a fresh round.
// Recordings: max 60 s, ~48 kbit/s (≈ 360 KB), made for drums (no noise suppression / auto gain), stored as a
// separate doc; the message only points to it, so a recording is downloaded only when you press ▶.
// role: "student" | "teacher"; redraw(): draw the screen again after a change.
const MAX_REC = 60;
const drafts = {}, recs = {}, clipCache = {};
const mmss = n => Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
const key = (e, hw, i) => e.id + "~" + hw.id + "~" + i;

function pickMime() {
  if (!window.MediaRecorder) return null;
  for (const m of ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"]) if (MediaRecorder.isTypeSupported(m)) return m;
  return "";
}
async function startRec(k, redraw) {
  const mime = pickMime();
  if (mime == null || !navigator.mediaDevices) return toast("Opnemen lukt niet in deze browser.");
  let stream;
  try { stream = await micStream(); }
  catch (err) { return toast(micProblem(err), 5000); }
  const mr = new MediaRecorder(stream, Object.assign({ audioBitsPerSecond: 48000 }, mime ? { mimeType: mime } : {}));
  const r = recs[k] = { phase: "rec", mr, chunks: [], t0: Date.now(), mime: mr.mimeType || mime || "audio/webm" };
  mr.ondataavailable = ev => { if (ev.data && ev.data.size) r.chunks.push(ev.data); };
  mr.onstop = () => {
    stream.getTracks().forEach(t => t.stop());
    clearInterval(r.timer);
    if (recs[k] !== r) return;   // cancelled
    r.secs = Math.max(1, Math.round((Date.now() - r.t0) / 1000));
    r.blob = new Blob(r.chunks, { type: r.mime });
    r.url = URL.createObjectURL(r.blob);
    r.phase = "review"; redraw();
  };
  mr.start(1000);
  r.timer = setInterval(() => {
    const sec = Math.floor((Date.now() - r.t0) / 1000);
    const n = document.querySelector('[data-rec-time="' + CSS.escape(k) + '"]');
    if (n) n.textContent = mmss(sec) + " / " + mmss(MAX_REC);
    if (sec >= MAX_REC && mr.state === "recording") mr.stop();
  }, 250);
  redraw();
}
function cancelRec(k) {
  const r = recs[k]; delete recs[k];
  if (r && r.mr.state === "recording") r.mr.stop();
  if (r && r.url) URL.revokeObjectURL(r.url);
}

function clipPlayer(e, m) {
  const box = el("div", { class: "clip" });
  if (clipCache[m.clip]) { box.append(el("audio", { controls: "", src: clipCache[m.clip], preload: "metadata" })); return box; }
  const btn = el("button", { class: "small" }, "▶ Opname" + (m.dur ? " · " + mmss(m.dur) : ""));
  btn.addEventListener("click", async () => {
    btn.disabled = true; btn.textContent = "…";
    try {
      clipCache[m.clip] = await clipUrl(e.id, m.clip);
      box.textContent = "";
      const a = el("audio", { controls: "", src: clipCache[m.clip], preload: "auto" });
      box.append(a); a.play().catch(() => {});
    } catch (err) { btn.textContent = "Opname niet gevonden"; }
  });
  box.append(btn);
  return box;
}

// role: who is looking; names: { student, teacher } for the labels
function messageCard(e, hw, i, role, redraw, names = {}) {
  const k = key(e, hw, i), ex = hw.exercises[i];
  const thread = (e.messages || []).filter(m => m.hw === hw.id && m.ex === i);
  const rounds = [[]];
  thread.forEach(m => { rounds[rounds.length - 1].push(m); if (m.solved) rounds.push([]); });
  const current = rounds.pop();
  const who = m => m.from === role ? "Jij" : m.from === "teacher" ? (names.teacher || "Leraar") : (names.student || "Leerling");
  const bubble = m => el("div", { class: "msg " + (m.from === role ? "mine" : "theirs") },
    el("div", { class: "msg-who" }, el("span", { "data-notr": m.from !== role ? "" : null }, who(m)),
      m.from !== role && m.at > seenAt(e, role, m) ? el("span", { class: "chip msg-new" }, "nieuw") : null),
    m.text ? el("div", { class: "msg-text", "data-notr": "" }, m.text) : null,
    m.clip ? clipPlayer(e, m) : null);
  const card = el("section", { class: "card msgs" },
    el("p", { class: "label", style: "margin-top:0" }, role === "student" ? "Vraag of opmerking voor je leraar" : "Gesprek"));
  rounds.forEach(r => card.append(el("details", { class: "msg-old" }, el("summary", null, "Opgelost · " + r.length + (r.length === 1 ? " bericht" : " berichten")), r.map(bubble))));
  current.forEach(m => card.append(bubble(m)));
  const exTitle = ex.title || "";
  const done = msg => { delete drafts[k]; redraw(); toast(msg); };

  // nothing said yet: one quiet line
  if (role === "student" && !thread.length && drafts[k] == null) {
    card.textContent = ""; card.classList.add("flat");
    card.append(el("button", { type: "button", class: "flat-row", onclick: () => { drafts[k] = ""; redraw(); } }, icon("chat", 20), "Stuur je leraar een bericht"));
    return card;
  }
  // closed: one button to write a message (a recording can go with it), and "Opgelost" for the last round
  if (drafts[k] == null) {
    const last = current[current.length - 1];
    card.append(el("div", { class: "row" },
      el("button", { class: "small", onclick: () => { drafts[k] = ""; redraw(); } }, icon("chat", 16), role === "teacher" && current.length ? "Antwoorden" : "Bericht sturen"),
      last ? el("button", { class: "small ghost", onclick: async () => {
        try { await markSolved(e, last); redraw(); } catch (err) { toast("Opslaan mislukt"); }
      } }, icon("check", 16), "Opgelost") : null));
    return card;
  }
  // open: the text, and under it a recording to add (record → listen back → keep / again / remove)
  const rec = recs[k];
  const ta = el("textarea", { rows: 3, maxlength: "1000", placeholder: role === "student" ? "Bv. de fill in maat 4 lukt nog niet…" : "Je antwoord…" });
  ta.value = drafts[k];
  ta.addEventListener("input", () => { drafts[k] = ta.value; });
  let recBox;
  if (rec && rec.phase === "rec") {
    recBox = el("div", { class: "rec-box" },
      el("div", { class: "rec-live" }, el("span", { class: "rec-dot" }), "Opnemen… ", el("span", { "data-rec-time": k }, mmss(Math.floor((Date.now() - rec.t0) / 1000)) + " / " + mmss(MAX_REC))),
      el("p", { class: "hint" }, "Leg je gsm een paar meter van je drums of instrument, niet erop."),
      el("div", { class: "row" },
        el("button", { class: "primary", onclick: () => rec.mr.state === "recording" && rec.mr.stop() }, "■ Stop"),
        el("button", { onclick: () => { cancelRec(k); redraw(); } }, "Annuleren")));
  } else if (rec && rec.phase === "review") {
    recBox = el("div", { class: "rec-box" },
      el("audio", { controls: "", src: rec.url, preload: "metadata" }),
      el("div", { class: "row" },
        el("button", { class: "small", onclick: () => { cancelRec(k); startRec(k, redraw); } }, "Opnieuw"),
        el("button", { class: "small ghost", onclick: () => { cancelRec(k); redraw(); } }, "🗑 Opname weg")));
  } else {
    recBox = el("div", { class: "row" }, el("button", { class: "small", onclick: () => startRec(k, redraw) }, icon("mic", 16), "Opname toevoegen"));
  }
  const send = el("button", { class: "primary", disabled: !!(rec && rec.phase === "rec") }, "Versturen");
  send.addEventListener("click", async () => {
    const text = ta.value.trim(), clip = rec && rec.phase === "review" ? rec : null;
    if (!text && !clip) return ta.focus();
    send.disabled = true;
    const m = { text, hw: hw.id, ex: i, exTitle };
    try {
      if (clip) {
        await sendClip(e, role, clip.blob, clip.mime, clip.secs, m);
        clipCache[e.messages[e.messages.length - 1].clip] = clip.url;
        delete recs[k];
      } else await sendMessage(e, role, m);
      done(role === "student" ? "Verstuurd ✓ Je leraar ziet het." : "Verstuurd ✓");
    } catch (err) { send.disabled = false; toast(err.message === "too long" ? "De opname is te groot. Neem een kortere op." : "Versturen lukte niet. Probeer later opnieuw."); }
  });
  card.append(ta, recBox, el("div", { class: "row" }, send, el("button", { onclick: () => { cancelRec(k); delete drafts[k]; redraw(); } }, "Annuleren")));
  if (!rec) setTimeout(() => ta.focus(), 0);
  return card;
}

export { messageCard };
