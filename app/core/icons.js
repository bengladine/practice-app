// ================= line icons (instead of emoji) =================
// icon("chat") → <span class="ic"><svg …></span>; the stroke follows the text colour (currentColor), so it works in
// light and dark mode. Decorative: aria-hidden; give the button around it an aria-label or text.
const P = {
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 7 19.4l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 13.7H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10.3 3V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
  students: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  play: '<path d="M7 4.5v15l12.5-7.5Z" fill="currentColor" stroke="none"/>',
  home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/>',
  note: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  pin: '<path d="M12 17v5"/><path d="M9 10.8V4h6v6.8l3 3.2v2H6v-2Z"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16Z"/><path d="m13.5 6.5 4 4"/>',
  drill: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
  routine: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>',
  bell: '<path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 8 2.5 8h-17S6 15 6 9Z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  drum: '<ellipse cx="12" cy="10" rx="8" ry="3"/><path d="M4 10v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6M8 12.6v6M16 12.6v6M14 7l6-5M10 7 4 2"/>',
  guitar: '<path d="m13 11 7-7M18 2l4 4"/><path d="M11 9.5a4 4 0 0 0-5.5 1.5c-.5 1-.5 1.8-1.6 2.6-1.8 1.3-1.8 3.8-.2 5.4s4.1 1.6 5.4-.2c.8-1.1 1.6-1.1 2.6-1.6A4 4 0 0 0 13.5 12"/><circle cx="8.5" cy="15.5" r="1.3"/>',
  piano: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 13v7M15 13v7"/><rect x="7.5" y="4" width="3" height="9" fill="currentColor" stroke="none"/><rect x="13.5" y="4" width="3" height="9" fill="currentColor" stroke="none"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="15" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="9" r="1.3" fill="currentColor" stroke="none"/><circle cx="9" cy="15" r="1.3" fill="currentColor" stroke="none"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  file: '<path d="M14 3H6v18h12V7Z"/><path d="M14 3v4h4M9 13h6M9 17h6"/>',
  more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z"/>',
  volume: '<path d="M4 9v6h4l5 4V5L8 9Z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
  mute: '<path d="M4 9v6h4l5 4V5L8 9Z"/><path d="m17 9 5 6M22 9l-5 6"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  score: '<path d="M3 5h18M3 9h18M3 13h18M3 17h18"/><circle cx="9" cy="17" r="2.2" fill="currentColor"/><path d="M11.2 17V6"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path d="M3 3l18 18"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  book: '<path d="M2 5c3-1.5 7-1.5 10 1 3-2.5 7-2.5 10-1v14c-3-1.5-7-1.5-10 1-3-2.5-7-2.5-10-1Z"/><path d="M12 6v14"/>',
  shuffle: '<path d="M3 7h3c5 0 7 10 12 10h3M3 17h3c2 0 3.5-1.6 4.8-3.6M13.2 9.6C14.5 8 16 7 18 7h3"/><path d="m18 4 3 3-3 3M18 14l3 3-3 3"/>',
  puzzle: '<path d="M4 8h4a2 2 0 1 1 4 0h4v4a2 2 0 1 1 0 4v4H4Z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  wind: '<path d="M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h7"/>',
  foot: '<path d="M8 21c-2.5 0-3.5-2-3-4.5L7 8c.6-2.5 4-2.5 4.5 0L12 15c.4 3-1.5 6-4 6Z"/><circle cx="14.5" cy="5" r="1.3"/><circle cx="17.5" cy="7.5" r="1.1"/><circle cx="19.5" cy="11" r="1"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  tap: '<path d="M9 11V4.5a1.5 1.5 0 0 1 3 0V10l5 1.2c1.4.3 2.2 1.6 2 3L18 20H9.5L6 14.5a1.6 1.6 0 0 1 2.6-1.8L9 13"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  tag: '<path d="M3 3h8l10 10-8 8L3 11Z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  ear: '<path d="M6 9a6 6 0 1 1 12 0c0 4-3 5-3.5 7.5S12 21 10 21s-3-1.5-3-3"/><path d="M10 9a2 2 0 1 1 4 0c0 1.5-2 2-2 3.5"/>',
  hourglass: '<path d="M6 2h12M6 22h12"/><path d="M7 2v3a5 5 0 0 0 10 0V2M7 22v-3a5 5 0 0 1 10 0v3"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z"/><path d="M19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7Z"/>',
  share: '<path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 13v7h14v-7"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 15.5-6.3L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.3L3 16"/><path d="M3 21v-5h5"/>',
  hammer: '<path d="m14 12-8.5 8.5a2.1 2.1 0 0 1-3-3L11 9"/><path d="M15 13 9 7l3-3 3 1 4 4-1 1 2 2-2 2-2-2Z"/>',
  flame: '<path d="M12 22a7 7 0 0 0 7-7c0-5-5-7-5-12-3 2-6 5-6 9a3 3 0 0 1-2-2c-1 1.5-1 3-1 5a7 7 0 0 0 7 7Z"/>',
  disc: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0Z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/>',
  zap: '<path d="M13 2 4 14h7l-1 8 9-12h-7Z"/>',
  alert: '<path d="M12 3 2 20h20Z"/><path d="M12 10v4M12 17h.01"/>',
  sticks: '<path d="M5 21 15 3M9 21 19 3"/>',
  reply: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  headphones: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="5" height="7" rx="2"/><rect x="16" y="14" width="5" height="7" rx="2"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 19h14"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  heart: '<path d="M12 20s-8-4.5-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15.5 12 20 12 20Z"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"/>',
  money: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9v.01M18 15v.01"/>',
  hand: '<path d="M7 11V5.5a1.5 1.5 0 0 1 3 0V10M10 9V4a1.5 1.5 0 0 1 3 0v6M13 9.5V5a1.5 1.5 0 0 1 3 0v6M16 10a1.5 1.5 0 0 1 3 0v4a7 7 0 0 1-7 7c-3 0-4.6-1.4-6-3.5L3.5 14a1.6 1.6 0 0 1 2.7-1.7L7 13.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/>',
};
// a leading emoji in a button / link / heading text → this icon (core/dom.js does the swap)
const EMOJI = {
  "✏️": "edit", "✏": "edit", "✍️": "edit", "✍": "edit", "📝": "file", "⏱": "routine", "⏱️": "routine", "⏰": "bell", "📌": "pin", "🎤": "mic", "🎙️": "mic", "🎙": "mic",
  "🔔": "bell", "🔕": "mute", "🥁": "drum", "🪘": "drum", "🎸": "guitar", "🎹": "piano", "⛪": "piano", "🎷": "note", "🎵": "note", "🎶": "note", "♪": "note", "🎼": "score",
  "🎲": "dice", "✕": "x", "✖": "x", "✖️": "x", "❌": "x", "📄": "file", "📜": "file", "📃": "file", "🗑": "trash", "🗑️": "trash", "💡": "bulb", "⚙︎": "settings", "⚙️": "settings", "⚙": "settings",
  "🔊": "volume", "🔈": "volume", "🔇": "mute", "🎯": "target", "👁": "eye", "👀": "eye", "👁️": "eye", "🙈": "eyeoff", "📋": "copy", "📖": "book", "📚": "book", "🔀": "shuffle", "🧩": "puzzle",
  "📅": "calendar", "🗓": "calendar", "🗓️": "calendar", "🔎": "search", "🔍": "search", "🌬": "wind", "🌬️": "wind", "🦶": "foot", "👥": "students", "👩‍🏫": "students", "🧑‍🏫": "students",
  "🔗": "link", "➕": "plus", "＋": "plus", "👆": "tap", "🔁": "repeat", "🔄": "refresh", "↺": "refresh", "🧹": "refresh", "🏷": "tag", "🏷️": "tag", "👂": "ear", "⏳": "hourglass", "⌛": "hourglass",
  "✨": "sparkle", "🎉": "sparkle", "🥢": "sticks", "📤": "share", "📲": "phone", "⏸": "pause", "⏸️": "pause", "■": "stop", "⏹": "stop", "⏹️": "stop", "▶": "play", "▶️": "play",
  "🔨": "hammer", "🛠": "hammer", "🛠️": "hammer", "✅": "check", "✓": "check", "✔️": "check", "✔": "check", "🔥": "flame", "📀": "disc", "💿": "disc", "🏆": "trophy", "⚡": "zap", "⚡️": "zap",
  "⚠️": "alert", "⚠": "alert", "🏠": "home", "💬": "chat", "↩︎": "reply", "↩️": "reply", "↩": "reply", "✉️": "mail", "✉": "mail", "📧": "mail", "🎧": "headphones", "📊": "chart", "📈": "chart",
  "⬇️": "download", "⬇": "download", "📥": "download", "🔒": "lock", "❤️": "heart", "⭐": "star", "⭐️": "star", "💶": "money", "💰": "money", "💸": "money", "✋": "hand", "🖐": "hand", "🤚": "hand",
  "←": "left", "🏫": "students", "👩‍🎓": "students", "🎚": "chart", "🎚️": "chart", "📆": "calendar", "🕒": "routine", "⏲": "routine", "⏲️": "routine",
};
const EMOJI_RE = new RegExp("^(" + Object.keys(EMOJI).sort((a, b) => b.length - a.length).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")\ufe0f?(?:\\s+|$)");
// "✏️ Bewerken" → [icon, "Bewerken"]; null when the text doesn't start with a known emoji
function emojiIcon(text) {
  const m = EMOJI_RE.exec(text);
  if (!m) return null;
  const ic = icon(EMOJI[m[1]]);
  ic.classList.add("ic-text");
  const rest = text.slice(m[0].length);
  return rest ? [ic, rest] : [ic];
}
function icon(name, size) {
  const s = document.createElement("span");
  s.className = "ic ic-" + name;
  s.setAttribute("aria-hidden", "true");
  const px = size || 20;
  s.innerHTML = '<svg width="' + px + '" height="' + px + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (P[name] || "") + "</svg>";
  return s;
}

// ================= light / dark =================
// "auto" follows the phone; "light" / "dark" is your choice in ⚙︎ (this device only)
const THEME_KEY = "pa-theme";
const theme = () => { try { return localStorage.getItem(THEME_KEY) || "auto"; } catch (e) { return "auto"; } };
function applyTheme(t) {
  const v = t || theme(), root = document.documentElement;
  if (v === "auto") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", v);
  const dark = v === "dark" || (v === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute("content", dark ? "#141210" : "#f6f1ea");
}
function setTheme(t) { try { localStorage.setItem(THEME_KEY, t); } catch (e) {} applyTheme(t); }
applyTheme();
try { matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyTheme()); } catch (e) {}

export { applyTheme, emojiIcon, icon, setTheme, theme };
