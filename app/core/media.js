import { pageList } from "../guitar/tab.js";
import { el, mmss, secs, ytId } from "./dom.js";
import { stopMetronome } from "./metronome.js";
import { fileBytes } from "./store.js";
import { openSheetViewer } from "./sheetview.js";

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
// The sheet on the practice screen, as wide as the card. "⛶ Volledig scherm" (or a tap on a page) opens it full
// screen with zoom and autoscroll (core/sheetview.js).
function filesBlock(song, pages) {
  const files = song.files || [];
  if (!files.length) return null;
  const wrap = el("div", { class: "files" });
  // what the full screen shows: per file its pages / photo, filled in as they load (in the files' order)
  const shown = files.map(() => []);
  const open = () => openSheetViewer(shown.flat(), files.length === 1 ? files[0].name : "");
  const fullBtn = el("button", { class: "small", onclick: open }, "⛶ Volledig scherm");
  wrap.addEventListener("click", e => { if (e.target.closest("canvas, img")) open(); });
  const body = el("div");
  wrap.append(body);
  files.forEach((f, i) => {
    const slot = el("div", null, el("p", { class: "pg" }, "📄 " + f.name + " – laden…"));
    body.append(slot);
    showFile(f, slot, pages, shown[i]).catch(e => { slot.textContent = ""; slot.append(el("p", { class: "pg" }, "⚠️ " + f.name + ": " + e.message)); });
  });
  return el("section", { class: "card" },
    el("div", { class: "row", style: "margin:0;justify-content:space-between" },
      el("span", { class: "label", style: "margin:0" }, files.some(f => f.mime === "application/pdf") ? "Blad / PDF" : "Blad"), fullBtn),
    wrap);
}
// out (optional): gets { page, label } per PDF page shown, or { img, label } for a photo
async function showFile(f, slot, pages, out) {
  const { mime, bytes } = await fileBytes(f.id);
  slot.textContent = "";
  if (mime !== "application/pdf") {
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    slot.append(el("img", { src: url, alt: f.name }));
    if (out) out.push({ img: url, label: f.name });
    return;
  }
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: bytes.slice() }).promise;
  const list = pageList(pages, doc.numPages);
  for (const n of list) {
    const page = await doc.getPage(n);
    const c = el("canvas", { "data-page": n });
    const draw = async () => {
      const cssW = slot.clientWidth || 600;
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: cssW / base.width * Math.min(window.devicePixelRatio || 1, 2) });
      c.width = vp.width; c.height = vp.height;
      await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
    };
    c.addEventListener("rerender", draw);
    const label = f.name + " · pagina " + n + " van " + doc.numPages;
    if (doc.numPages > 1) slot.append(el("p", { class: "pg" }, label));
    slot.append(c);
    if (out) out.push({ page, label: doc.numPages > 1 ? label : f.name });
    await draw();
  }
}

export { filesBlock, pdfjs, pdfjsP, showFile, videoBlock };
