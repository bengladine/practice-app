// Practime in Google Search. Run by .github/workflows/google-search.yml with the Firebase service account:
//   1. switches on the two Google APIs this needs (once; if the key may not do that, it says so)
//   2. proves to Google that practime.app is ours: Google names a file, that file goes in app/ (public by design), and
//      once it is online Google checks it and the service account can use Search Console for the site
//   3. submits sitemap.xml
//   4. asks for every address in the sitemap whether Google has indexed it, and prints the numbers per reason
// The log of a public repository is public: only counts and our own addresses are printed, never what people search for.
// (Asking Google to index one page now is only possible by hand, in Search Console.)
import { createSign } from "node:crypto";
import { existsSync } from "node:fs";

const SITE = "https://practime.app/", SITEMAP = SITE + "sitemap.xml", PROJECT = "practice-app-503d7";
if (!process.env.FIREBASE_SERVICE_ACCOUNT) throw new Error("FIREBASE_SERVICE_ACCOUNT is not set");
const key = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
if (key.project_id !== PROJECT) throw new Error("the key is for another Firebase project than " + PROJECT);
const enc = encodeURIComponent, b64 = x => Buffer.from(JSON.stringify(x)).toString("base64url"), wait = s => new Promise(r => setTimeout(r, s * 1000));

async function login(scope) {
  const now = Math.floor(Date.now() / 1000);
  const body = b64({ alg: "RS256", typ: "JWT" }) + "." + b64({ iss: key.client_email, scope, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3000 });
  const jwt = body + "." + createSign("RSA-SHA256").update(body).sign(key.private_key, "base64url");
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }) });
  if (!r.ok) throw new Error("signing in at Google: " + r.status);
  const { access_token } = await r.json();
  return async (method, url, data) => {
    const r = await fetch(url, { method, headers: { authorization: "Bearer " + access_token, "content-type": "application/json" }, body: data && JSON.stringify(data), signal: AbortSignal.timeout(60000) });
    const text = await r.text();
    let json = {}; try { json = JSON.parse(text); } catch (e) { /* empty answer */ }
    return { ok: r.ok, status: r.status, json, why: r.ok ? "" : r.status + " " + String((json.error || {}).message || "").replaceAll(key.client_email, "(service account)").slice(0, 300) };
  };
}

// ---- 1. the APIs ----
const cloud = await login("https://www.googleapis.com/auth/cloud-platform");
for (const api of ["siteverification.googleapis.com", "searchconsole.googleapis.com"]) {
  const r = await cloud("POST", `https://serviceusage.googleapis.com/v1/projects/${PROJECT}/services/${api}:enable`, {});
  console.log("API " + api + ": " + (r.ok ? "on" : "could not switch it on (" + r.why + ")"));
}

const google = await login("https://www.googleapis.com/auth/siteverification https://www.googleapis.com/auth/webmasters");
// (an API that was just switched on can take a minute)
async function call(...a) {
  let r;
  for (let i = 0; i < 4; i++) { r = await google(...a); if (r.ok || !/has not been used|is disabled/.test(r.why)) break; await wait(20); }
  return r;
}
const stop = msg => { console.log(msg); process.exit(1); };

// ---- 2. is the site ours? ----
const site = { type: "SITE", identifier: SITE };
const sites = await call("GET", "https://searchconsole.googleapis.com/webmasters/v3/sites");
if (!sites.ok) stop("Search Console: " + sites.why);
const mine = (sites.json.siteEntry || []).filter(s => [SITE, "sc-domain:practime.app"].includes(s.siteUrl) && s.permissionLevel !== "siteUnverifiedUser");
let property = mine.length ? mine[0].siteUrl : null;
if (!property) {
  const t = await call("POST", "https://www.googleapis.com/siteVerification/v1/token", { site, verificationMethod: "FILE" });
  if (!t.ok) stop("verification file: " + t.why);
  const file = t.json.token;
  if (!/^google[\w-]+\.html$/.test(file)) stop("verification file: unexpected name");
  if (!existsSync(new URL("../app/" + file, import.meta.url))) stop("TO DO: add app/" + file + ' with the text "google-site-verification: ' + file + '" and publish the site');
  const v = await call("POST", "https://www.googleapis.com/siteVerification/v1/webResource?verificationMethod=FILE", { site });
  if (!v.ok) stop("verification: " + v.why);
  const add = await call("PUT", "https://searchconsole.googleapis.com/webmasters/v3/sites/" + enc(SITE));
  if (!add.ok) stop("adding the site: " + add.why);
  property = SITE;
}
console.log("Search Console: " + property);

// ---- 3. the sitemap ----
const sm = await call("PUT", "https://searchconsole.googleapis.com/webmasters/v3/sites/" + enc(property) + "/sitemaps/" + enc(SITEMAP));
console.log("sitemap: " + (sm.ok ? "submitted" : sm.why));
const st = await call("GET", "https://searchconsole.googleapis.com/webmasters/v3/sites/" + enc(property) + "/sitemaps/" + enc(SITEMAP));
if (st.ok) console.log("sitemap at Google: last read " + (st.json.lastDownloaded || "not yet") + ", errors " + (st.json.errors || 0) + ", warnings " + (st.json.warnings || 0));

// ---- 4. which pages are in Google (at most 2000 questions a day) ----
const urls = [...(await (await fetch(SITEMAP)).text()).matchAll(/<loc>([^<]+)/g)].map(m => m[1]).slice(0, 1500);
const by = new Map(), queue = urls.slice();
let failed = 0, last = "";
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let u; (u = queue.shift());) {
    const r = await call("POST", "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", { inspectionUrl: u, siteUrl: property });
    if (!r.ok) { failed++; last = r.why; continue; }
    const s = (r.json.inspectionResult || {}).indexStatusResult || {}, k = (s.verdict || "?") + " · " + (s.coverageState || "?");
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(u);
  }
}));
console.log("\n" + urls.length + " addresses in the sitemap");
for (const [k, l] of [...by].sort((a, b) => b[1].length - a[1].length)) {
  const main = l.filter(u => !/\/library\/./.test(u));
  console.log(l.length + " × " + k + " (" + main.length + " main pages, " + (l.length - main.length) + " exercises)");
  if (!/^PASS/.test(k)) main.slice(0, 30).forEach(u => console.log("    " + u));
}
if (failed) console.log(failed + " could not be asked: " + last);
if (!sm.ok || failed === urls.length) process.exit(1);
