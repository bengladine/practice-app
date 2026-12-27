// Which of an item's own pages exist: /library/<id>/ always (in Dutch if it's translated, else as written),
// /<language>/library/<id>/ only when its words are in that language: written in it (i18nAuto.from, found by
// agent/translate-library.mjs) or translated into it (i18n.<language>: the title, and the text if there is one).
// Used by tools/build-pages.mjs, which writes the pages, and library/public.js, which links to them.
export function hasPage(x, l) {
  const t = (x.i18n || {})[l];
  return l === "nl" || (x.i18nAuto || {}).from === l || !!(t && t.title && (t.desc || !x.desc));
}
