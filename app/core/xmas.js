// ================= Christmas theme (temporary) =================
// On by itself from FROM up to and including UNTIL, then the app looks normal again. Can be switched off in
// ⚙︎ Instellingen › Weergave (this device only). The look is in xmas.css, for <html data-xmas="light" / "dark">
// (set by applyTheme() in core/icons.js, and before the first paint in index.html: the same dates there).
const FROM = "2026-12-01", UNTIL = "2027-01-06", KEY = "pa-xmas";
const localDay = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const xmasSeason = () => { const d = localDay(); return d >= FROM && d <= UNTIL; };
const xmasWanted = () => { try { return localStorage.getItem(KEY) !== "off"; } catch (e) { return true; } };
const xmasOn = () => xmasSeason() && xmasWanted();
function wantXmas(on) { try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, "off"); } catch (e) {} }

export { wantXmas, xmasOn, xmasSeason, xmasWanted };
