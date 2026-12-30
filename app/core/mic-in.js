import { prefs, savePrefs } from "./dom.js";
import { audio } from "./metronome.js";

// ================= the microphone: one place that opens it, for everything that listens or records =================
// As it is (no echo or noise tricks: they eat an instrument), from the microphone you chose on this device (prefs.mic; a PC often
// has several, and the browser's own choice can be the webcam). Asked for as "exact": with "ideal" a browser may still give
// another one. Unplugged since then: the browser picks another one. strict (a screen where you choose the microphone): when yours
// is there but doesn't open, that is an error to show; elsewhere another one is better than none.
async function micStream(strict) {
  if (!navigator.mediaDevices) throw new Error("no-mic");
  const want = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  const get = more => navigator.mediaDevices.getUserMedia({ audio: Object.assign({}, want, more) });
  let stream = null;
  if (prefs.mic) {
    try { stream = await get({ deviceId: { exact: prefs.mic } }); }
    catch (e) {
      const gone = e.name === "OverconstrainedError" || e.name === "NotFoundError";
      if (!gone && (strict || e.name === "NotAllowedError")) throw e;
    }
  }
  if (!stream) stream = await get();
  // the permission prompt can leave the audio suspended (desktop Chrome / Edge): nothing would come in. Never wait for it
  // for long: without a tap it may never start
  if (audio && audio.state !== "running") await Promise.race([audio.resume().catch(() => {}), new Promise(r => setTimeout(r, 600))]);
  return stream;
}
// what to tell someone when it didn't open
const micProblem = e => ({
  NotAllowedError: "Geen toegang tot de microfoon. Sta het toe in de instellingen van je browser of gsm.",
  NotFoundError: "Geen microfoon gevonden. Sluit er een aan en probeer opnieuw.",
  NotReadableError: "Je microfoon is bezet. Sluit andere apps die hem gebruiken en probeer opnieuw."
}[e && e.name] || "Opnemen lukt niet in deze browser.");
// [{ id, name }], only once you allowed the microphone (before that a browser gives no names)
async function micList() {
  try { return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "audioinput" && d.label).map(d => ({ id: d.deviceId, name: d.label })); }
  catch (e) { return []; }
}
const micOf = stream => { const t = stream.getAudioTracks()[0]; return t && t.getSettings ? t.getSettings().deviceId : ""; };
function chooseMic(id) { prefs.mic = id; savePrefs(); }

export { chooseMic, micList, micOf, micProblem, micStream };
