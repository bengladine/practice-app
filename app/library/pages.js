// Which of an item's own pages exist: /library/<id>/ always (the item as written), /<language>/library/<id>/ only when
// its words are translated into that language (i18n.<language>: the title, and the text if there is one).
// Used by tools/build-pages.mjs, which writes the pages, and library/public.js, which links to them.
export function hasPage(x, l) {
  const t = (x.i18n || {})[l];
  return l === "nl" || !!(t && t.title && (t.desc || !x.desc));
}
