// The numbers of Google Search (clicks, times shown, position) per day, page, search term, country and device, for the
// owner. The log of a public repository is public, so the report is printed encrypted: only who has the private key of
// REPORT_KEY (an RSA public key, base64 DER) can read it. Run by .github/workflows/google-search.yml, by hand with a key.
import { createCipheriv, createPublicKey, createSign, publicEncrypt, randomBytes } from "node:crypto";
const key = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
const to = createPublicKey({ key: Buffer.from(process.env.REPORT_KEY, "base64"), format: "der", type: "spki" });
const b64 = x => Buffer.from(JSON.stringify(x)).toString("base64url"), now = Math.floor(Date.now() / 1000);
const body = b64({ alg: "RS256", typ: "JWT" }) + "." + b64({ iss: key.client_email, scope: "https://www.googleapis.com/auth/webmasters.readonly", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3000 });
const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
  assertion: body + "." + createSign("RSA-SHA256").update(body).sign(key.private_key, "base64url") }) });
if (!r.ok) throw new Error("signing in at Google: " + r.status);
const { access_token } = await r.json(), day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10), out = {};
for (const dims of [["date"], ["page"], ["query"], ["country"], ["device"], ["query", "page"], ["country", "page"]]) {
  const q = await fetch("https://searchconsole.googleapis.com/webmasters/v3/sites/" + encodeURIComponent("https://practime.app/") + "/searchAnalytics/query", { method: "POST",
    headers: { authorization: "Bearer " + access_token, "content-type": "application/json" },
    body: JSON.stringify({ startDate: day(480), endDate: day(0), dimensions: dims, rowLimit: 5000, dataState: "all" }) });
  const j = await q.json();
  out[dims.join("+")] = q.ok ? (j.rows || []).map(x => [...x.keys, x.clicks, x.impressions, +x.position.toFixed(1)]) : { error: q.status };
}
const k = randomBytes(32), iv = randomBytes(12), c = createCipheriv("aes-256-gcm", k, iv), data = Buffer.concat([c.update(JSON.stringify(out)), c.final()]);
console.log("REPORT " + [publicEncrypt(to, k), iv, c.getAuthTag(), data].map(b => b.toString("base64")).join("."));
