import { pageList } from "../guitar/tab.js";
import { el, mmss, secs, ytId } from "./dom.js";
import { stopMetronome } from "./metronome.js";
import { fileBytes } from "./store.js";
import { openSheetViewer } from "./sheetview.js";
import { autoscroll } from "./autoscroll.js";
import { icon } from "./icons.js";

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
// The sheet on the practice screen starts folded: its name, "⌄ Tonen" (open it here, as wide as the card) and
// "⛶ Volledig scherm" (zoom and autoscroll over the whole screen, core/sheetview.js). Opened here, a bar stays at
// the top while you scroll through it, with autoscroll (core/autoscroll.js: the page scrolls by itself, at a
// speed you pick). The PDF is only read once you open it one way or the other.
function filesBlock(song, pages) {
  const files = song.files || [];
  if (!files.length) return null;
  const wrap = el("div", { class: "files", hidden: true });
  // what the full screen shows: per file its pages / photo, filled in as they load (in the files' order)
  const shown = files.map(() => []);
  const body = el("div");
  let loading = null;
  const load = () => loading = loading || Promise.all(files.map((f, i) => {
    const slot = el("div", null, el("p", { class: "pg" }, "📄 " + f.name + " – laden…"));
    body.append(slot);
    return showFile(f, slot, pages, shown[i]).catch(e => { slot.textContent = ""; slot.append(el("p", { class: "pg" }, "⚠️ " + f.name + ": " + e.message)); });
  }));
  const full = async () => { await load(); openSheetViewer(shown.flat(), files.length === 1 ? files[0].name : ""); };
  const fullBtn = el("button", { class: "small", onclick: full }, "⛶ Volledig scherm");
  // autoscroll here: the page itself scrolls, until the end of the sheet is on screen
  const auto = autoscroll({
    step: px => window.scrollBy(0, px),
    atEnd: () => wrap.getBoundingClientRect().bottom <= window.innerHeight + 1 || window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1,
    restart: () => window.scrollBy(0, wrap.getBoundingClientRect().top - 8)
  });
  const bar = el("div", { class: "files-bar" }, auto.box);
  wrap.append(bar, body);
  wrap.addEventListener("click", e => { if (e.target.closest("canvas, img")) full(); });
  const names = el("p", { class: "hint files-names", "data-notr": "" }, files.map(f => f.name).join(" · "));
  const toggle = el("button", { class: "small", "aria-expanded": "false" });
  const setOpen = open => {
    wrap.hidden = !open; names.hidden = open;
    toggle.textContent = ""; toggle.append(icon(open ? "up" : "down", 16), open ? "Verbergen" : "Tonen");
    toggle.setAttribute("aria-expanded", String(open));
    if (!open) return auto.set(false);
    // pages read while folded (for the full screen) were drawn at a guessed width: again at the card's
    load().then(() => body.querySelectorAll("canvas[data-page]").forEach(c => c.dispatchEvent(new Event("rerender"))));
  };
  toggle.addEventListener("click", () => setOpen(wrap.hidden));
  setOpen(false);
  return el("section", { class: "card" },
    el("div", { class: "row", style: "margin:0;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap" },
      el("span", { class: "label", style: "margin:0" }, files.some(f => f.mime === "application/pdf") ? "Blad / PDF" : "Blad"),
      el("span", { class: "row", style: "margin:0;gap:6px" }, toggle, fullBtn)),
    names, wrap);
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
