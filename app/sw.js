// Service worker for the app (works under any path, e.g. drumhof.com/gitaar/ or <user>.github.io/practice-app/app/): makes the page installable and lets it open without internet.
// Network first (so changes show up right away), the last copy from the cache when offline.
// Songs/PDFs themselves come from Firestore, which keeps its own offline copy (persistentLocalCache).
const CACHE = "gitaar-v3";
const SCOPE = new URL(self.registration.scope).pathname; // the folder this app lives in
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  const r = e.request, url = new URL(r.url);
  if (r.method !== "GET") return;
  const own = url.origin === location.origin && url.pathname.startsWith(SCOPE);
  const firebaseLib = url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/");
  const fonts = url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";
  if (!own && !firebaseLib && !fonts) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      // own files: always ask the server if there is a newer version (fresh Request: a page load can't take options)
      const res = await fetch(own ? new Request(r.url, { cache: "no-cache", credentials: "same-origin" }) : r);
      // The server forwarded us (e.g. practime.app/app → /app/): a page load may not be answered with a forwarded
      // response (the browser shows ERR_FAILED), so pass the forward on to the browser instead
      if (res.redirected) return r.mode === "navigate" ? Response.redirect(res.url, 302) : res;
      if (res.ok || (fonts && res.type === "opaque")) cache.put(r, res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(r, { ignoreSearch: url.pathname === SCOPE || url.pathname.endsWith("/index.html") });
      if (hit) return hit;
      throw err;
    }
  })());
});

// Practice reminders (push/send.mjs). Payload: { title, body, url, tag }.
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil((async () => {
    // an open app fetches the new homework/messages right away (core/homework.js)
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    wins.forEach(w => w.postMessage({ type: "pa-push", tag: d.tag || "" }));
    await self.registration.showNotification(d.title || "🔔", {
      body: d.body || "", icon: "img/icon-192.png", badge: "img/icon-192.png",
      tag: d.tag || undefined, renotify: !!d.tag, data: { url: d.url || self.registration.scope }
    });
  })());
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || self.registration.scope, self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    // the app is open: bring it to the front and go to the exercise / student the notification is about
    for (const w of wins) if (w.url.startsWith(self.registration.scope) && "focus" in w) {
      await w.focus();
      if (w.url !== url && "navigate" in w) await w.navigate(url).catch(() => {});
      return;
    }
    return self.clients.openWindow(url);
  })());
});
