import { el, mmss, prefs, savePrefs, secs, ytId } from "./dom.js";
import { stopMetronome } from "./metronome.js";
import { fileBytes } from "./store.js";
import { pageList } from "../guitar/tab.js";

// ================= pdf.js (loaded on first use) =================
let pdfjsP = null;
function pdfjs() {
  return pdfjsP = pdfjsP || new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "lib/pdf.min.js";
    s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = "lib/pdf.worker.min.js"; res(window.pdfjsLib); };
    s.onerror = () => { pdfjsP = null; rej(new Error("PDF-lezer laden mislukt")); };
    document.head.append(s);
  });
}

// ================= video =================
function videoBlock(song, startAt, label, autoOpen) {
  if (!song.video) return null;
  const id = ytId(song.video);
  const box = el("div");
  const start = secs(startAt);
  const text = (label || "Video") + (start ? " vanaf " + mmss(start) : "");
  if (!id) return el("a", { class: "btn small", href: song.video, target: "_blank", rel: "noopener" }, "↗ " + text);
  const btn = el("button", { class: "small", onclick: () => {
    if (box.firstChild) { box.textContent = ""; btn.textContent = "▶ " + text; return; }
    stopMetronome();
    box.append(el("div", { class: "video" }, el("iframe", { allow: "autoplay; encrypted-media; fullscreen", allowfullscreen: true,
      src: "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&playsinline=1&rel=0&start=" + start })));
    btn.textContent = "✕ Video sluiten";
  } }, "▶ " + text);
  return [btn, box];
}

// ================= files (PDF / photo) =================
function filesBlock(song, pages) {
  const files = song.files || [];
  if (!files.length) return null;
  const wrap = el("div", { class: "files" + (prefs.zoom ? " zoom" : "") });
  const zoomBtn = el("button", { class: "small" + (prefs.zoom ? " on" : ""), onclick: () => {
    prefs.zoom = !prefs.zoom; savePrefs();
    wrap.classList.toggle("zoom", prefs.zoom); zoomBtn.classList.toggle("on", prefs.zoom);
    wrap.querySelectorAll("canvas[data-page]").forEach(c => c.dispatchEvent(new Event("rerender")));
  } }, "🔍 Groter");
  const body = el("div");
  wrap.append(body);
  files.forEach(f => {
    const slot = el("div", null, el("p", { class: "pg" }, "📄 " + f.name + " – laden…"));
    body.append(slot);
    showFile(f, slot, pages).catch(e => { slot.textContent = ""; slot.append(el("p", { class: "pg" }, "⚠️ " + f.name + ": " + e.message)); });
  });
  return el("section", { class: "card" },
    el("div", { class: "row", style: "margin:0;justify-content:space-between" },
      el("span", { class: "label", style: "margin:0" }, files.some(f => f.mime === "application/pdf") ? "Blad / PDF" : "Blad"), zoomBtn),
    wrap);
}
async function showFile(f, slot, pages) {
  const { mime, bytes } = await fileBytes(f.id);
  slot.textContent = "";
  if (mime !== "application/pdf") {
    slot.append(el("img", { src: URL.createObjectURL(new Blob([bytes], { type: mime })), alt: f.name }));
    return;
  }
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: bytes.slice() }).promise;
  const list = pageList(pages, doc.numPages);
  for (const n of list) {
    const page = await doc.getPage(n);
    const c = el("canvas", { "data-page": n });
    const draw = async () => {
      const cssW = (slot.clientWidth || 600) * (prefs.zoom ? 2 : 1);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: cssW / base.width * Math.min(window.devicePixelRatio || 1, 2) });
      c.width = vp.width; c.height = vp.height;
      await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
    };
    c.addEventListener("rerender", draw);
    if (doc.numPages > 1) slot.append(el("p", { class: "pg" }, f.name + " · pagina " + n + " van " + doc.numPages));
    slot.append(c);
    await draw();
  }
}


export { filesBlock, pdfjs, pdfjsP, showFile, videoBlock };
