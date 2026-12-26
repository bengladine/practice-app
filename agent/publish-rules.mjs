// Publishes firestore.rules (repository root) to the Firebase project. Run by .github/workflows/firestore-rules.yml:
//   node publish-rules.mjs save <file>   writes the rules that are live now to <file> (nothing changes)
//   node publish-rules.mjs publish       makes firestore.rules the live rules; Firebase checks them first, and when it
//                                        refuses them the old ones stay
// Needs FIREBASE_SERVICE_ACCOUNT (see README.md).
import { readFileSync, writeFileSync } from "node:fs";
import { cert, initializeApp } from "firebase-admin/app";
import { getSecurityRules } from "firebase-admin/security-rules";

const PROJECT = "practice-app-503d7", [what, file] = process.argv.slice(2);
if (!process.env.FIREBASE_SERVICE_ACCOUNT) throw new Error("FIREBASE_SERVICE_ACCOUNT is not set");
const key = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
if (key.project_id !== PROJECT) throw new Error("the key is for another Firebase project than " + PROJECT);
initializeApp({ credential: cert(key) });
const rules = getSecurityRules();
const live = async () => (await rules.getFirestoreRuleset()).source.map(f => f.content).join("\n");

if (what === "save" && file) {
  writeFileSync(file, await live());
  console.log("saved the live rules in " + file);
} else if (what === "publish") {
  const next = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");
  if (await live() === next) console.log("the live rules are already the same");
  else {
    await rules.releaseFirestoreRulesetFromSource(next);
    if (await live() !== next) throw new Error("published, but the live rules are not firestore.rules");
    console.log("published firestore.rules");
  }
} else throw new Error("use: save <file> | publish");
