// Every text in the app has a translation in English, French, Spanish and German (tools/check-i18n.mjs).
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { collect, missing } from "../../tools/check-i18n.mjs";

// the app's modules leave timers running, which would keep this test file waiting forever
after(() => setTimeout(() => process.exit(), 200));

test("every text has a translation in every language", async () => {
  const { total, list } = await missing();
  assert.ok(total > 1500, "the check found only " + total + " texts: does it still read the code?");
  assert.deepEqual(list.map(x => x.at + " [" + x.langs + "] " + x.text), [], "add these with tools/add-i18n.mjs");
});

test("the check sees short labels, joined texts and module names", () => {
  const texts = [...collect().keys()];
  assert.ok(texts.includes("Opgeslagen ✓"));
  assert.ok(texts.includes("Nieuw: noten op de hals"));
  assert.ok(texts.some(t => /^Lesset ‘\u0001’ verwijderen\?/.test(t)));
});
