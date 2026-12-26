import { DEMO } from "./dom.js";
import { lang } from "./i18n.js";
import { OWNER, store, user } from "./store.js";
import { teacherOk } from "./homework.js";

// ================= exercise library: data =================
// library/<id> (firestore.rules): one shared item, made by someone with access to the app.
//   { type: "item" | "routine" | "theory", title, desc, instrument, kind (module kind for an item, else null),
//     level: "easy" | "medium" | "hard" (the author's), tags: [..], author (a first name, or empty),
//     item: { module config } | routine: { steps: [{ item: {config}, min } | { label, min }] } | theory: { text, abc? },
//     uid, shelf: "new" | "proven", helped, fit: { easy, right, hard }, reports, hidden, created, updated }
//   votes/<uid> { v: "up" | "down" } (👍 / 👎; older votes have no v and are 👍), fits/<uid> { v } (too easy / just right / too hard), reports/<uid> { reason }:
//   one each per person; the counters on the item move by 1 in the same batch (the rules check both).
// 👍 are counted in helped, 👎 in down (missing on older items = 0); the score is 👍 − 👎.
// Bewezen = shelf "proven": set by a curator, or by the vote that makes the score PROVEN_AT (it stays there).
// Everything not hidden is public (the rules); Bewezen just comes first, then the best score.
// hidden = HIDE_AT reports, written with the report that makes it so (a transaction, so the count is fresh); the
// rules hide it from everyone but its author and the owner. Both are stored because the public page
// (practime.app/library/, library/public.js) can only ask for what the rules let anyone read: shelf "proven" and not hidden.
// The level is worked out when shown: the author's, one step easier/harder when at least FIT_MIN people answered and
// most said so.
// libraryConfig/main { open }: the owner opens the library for everyone once it's filled.
const HIDE_AT = 3, PROVEN_AT = 5, FIT_MIN = 5, SHARES_A_DAY = 10;   // SHARES_A_DAY: as in firestore.rules
const LEVELS = ["easy", "medium", "hard"];
const LEVEL_NAMES = { easy: "Makkelijk", medium: "Gemiddeld", hard: "Moeilijk" };
const FIT_NAMES = { easy: "Te makkelijk", right: "Juist goed", hard: "Te moeilijk" };
const ZERO_FIT = () => ({ easy: 0, right: 0, hard: 0 });

const scoreOf = x => (x.helped || 0) - (x.down || 0);
const isProven = x => x.shelf === "proven" || scoreOf(x) >= PROVEN_AT;
// the order of the lists: Bewezen first, then the best score, then the newest
const byBest = (a, b) => (isProven(b) ? 1 : 0) - (isProven(a) ? 1 : 0) || scoreOf(b) - scoreOf(a) || (b.created || 0) - (a.created || 0);
// your vote ("up" | "down" | null) → what changes: { helped, down } deltas
const voteDelta = (prev, v) => ({ helped: (v === "up") - (prev === "up"), down: (v === "down") - (prev === "down") });
const isHidden = x => !!x.hidden || (x.reports || 0) >= HIDE_AT;
function levelOf(x) {
  let i = Math.max(0, LEVELS.indexOf(x.level));
  const f = Object.assign(ZERO_FIT(), x.fit), n = f.easy + f.right + f.hard;
  if (n >= FIT_MIN) { if (f.easy * 2 > n) i--; else if (f.hard * 2 > n) i++; }
  return LEVELS[Math.max(0, Math.min(2, i))];
}
const isOwnerUser = () => DEMO ? !!(store.isAdmin && store.isAdmin()) : !!user && (user.email || "").toLowerCase() === OWNER;
// who may put things on Bewezen straight away: the owner and the teachers he added (teachers/<uid>)
const isCurator = () => isOwnerUser() || (!DEMO && teacherOk);
const myUid = () => DEMO ? "me" : store.auth.currentUser.uid;

// An item can carry translations next to the words it was written in: i18n: { en: { title, desc }, fr: … } (only the
// owner writes those, in the console or later in the app). Shown in your language when there is one; the words as
// written stay in orig, so editing always starts from those and never overwrites them with a translation.
function localized(x) {
  const t = x && x.i18n && x.i18n[lang()];
  if (!t) return x;
  return Object.assign({}, x, { orig: { title: x.title, desc: x.desc }, title: t.title || x.title, desc: t.desc != null ? t.desc : x.desc });
}

// ---- Firestore ----
function fsLib() {
  const { F, db } = store;
  const col = () => F.collection(db, "library");
  const ref = (id, ...more) => F.doc(db, "library", id, ...more);
  const out = d => localized(Object.assign({ id: d.id }, d.data()));
  return {
    // everything not hidden + your own (two queries: the rules only allow what they can prove); the owner: all
    async list() {
      const snaps = isOwnerUser() ? [await F.getDocs(col())]
        : await Promise.all([F.getDocs(F.query(col(), F.where("reports", "<", HIDE_AT))), F.getDocs(F.query(col(), F.where("uid", "==", myUid())))]);
      const byId = {};
      snaps.forEach(q => q.docs.forEach(d => { byId[d.id] = out(d); }));
      return Object.values(byId);
    },
    async get(id) { const d = await F.getDoc(ref(id)); return d.exists() ? out(d) : null; },
    // what you did with it: voted, your level answer, reported
    async mine(id) {
      const one = async c => { try { const d = await F.getDoc(ref(id, c, myUid())); return d.exists() ? d.data() : null; } catch (e) { return null; } };
      const [v, f, r] = await Promise.all([one("votes"), one("fits"), one("reports")]);
      return { vote: v ? v.v || "up" : null, fit: f ? f.v : null, reported: !!r };
    },
    // a new item, counted in libraryQuota/<you> in the same write (the rules allow SHARES_A_DAY a day, teachers
    // excepted). Over the limit it throws an error with code "limit".
    async add(x) {
      const r = F.doc(col()), q = F.doc(db, "libraryQuota", myUid()), day = Math.floor(Date.now() / 86400000);
      let n = 0;
      try {
        await F.runTransaction(db, async t => {
          const was = await t.get(q);
          n = (was.exists() && was.data().day === day ? was.data().n : 0) + 1;
          t.set(r, Object.assign({}, x, { uid: myUid(), helped: 0, reports: 0, hidden: false, fit: ZERO_FIT(), created: Date.now(), updated: Date.now() }));
          t.set(q, { day, n });
        });
      } catch (e) {
        if (e.code === "permission-denied" && n > SHARES_A_DAY) throw Object.assign(new Error("limit"), { code: "limit" });
        // a variation, while the rules that know "basedOn" aren't published yet: share it without the link
        if (e.code === "permission-denied" && x.basedOn) { const { basedOn, ...rest } = x; return this.add(rest); }
        throw e;
      }
      return r.id;
    },
    async edit(id, patch) { await F.updateDoc(ref(id), Object.assign({ updated: Date.now() }, patch)); },
    async remove(id) { await F.deleteDoc(ref(id)); },
    // 👍 / 👎 ("up" | "down"), or null to take your vote back; prev = your vote before. Returns { helped, down, shelf }.
    // v = the vote you want now ("up" | "down" | null). Your vote before is read in the same transaction (not taken
    // from the screen, which may be stale: another device, another tab). Returns { helped, down, shelf, vote }.
    async vote(id, v) {
      return F.runTransaction(db, async t => {
        const r = ref(id, "votes", myUid());
        const [item, mineNow] = await Promise.all([t.get(ref(id)), t.get(r)]);
        const cur = item.data(), prev = mineNow.exists() ? mineNow.data().v || "up" : null;
        const out = { helped: cur.helped || 0, down: cur.down || 0, shelf: cur.shelf, vote: prev };
        if (prev === v) return out;                         // already so: nothing to change
        const d = voteDelta(prev, v), patch = {};
        out.helped += d.helped; out.down += d.down; out.vote = v;
        if (d.helped) patch.helped = out.helped;
        if (d.down) patch.down = out.down;
        if (out.helped - out.down >= PROVEN_AT && cur.shelf !== "proven") patch.shelf = out.shelf = "proven";
        if (v) t.set(r, { created: Date.now(), v }); else t.delete(r);
        t.update(ref(id), patch);
        return out;
      });
    },
    async fit(id, v, prev) {
      const b = F.writeBatch(db), p = { ["fit." + v]: F.increment(1) };
      if (prev) p["fit." + prev] = F.increment(-1);
      b.set(ref(id, "fits", myUid()), { v, at: Date.now() });
      b.update(ref(id), p);
      await b.commit();
    },
    async report(id, reason) {
      await F.runTransaction(db, async t => {
        const reports = ((await t.get(ref(id))).data().reports || 0) + 1;
        t.set(ref(id, "reports", myUid()), { reason: String(reason || "").slice(0, 300), at: Date.now() });
        t.update(ref(id), { reports, hidden: reports >= HIDE_AT });
      });
    },
    async setShelf(id, shelf) { await F.updateDoc(ref(id), { shelf }); },
    async setI18n(id, i18n) { await F.updateDoc(ref(id), { i18n }); },
    async clearReports(id) { await F.updateDoc(ref(id), { reports: 0, hidden: false }); },
    async reasons(id) { return (await F.getDocs(F.collection(db, "library", id, "reports"))).docs.map(d => d.data()); },
    async isOpen() { try { const d = await F.getDoc(F.doc(db, "libraryConfig", "main")); return d.exists() && !!d.data().open; } catch (e) { return false; } },
    async setOpen(open) { await F.setDoc(F.doc(db, "libraryConfig", "main"), { open: !!open }, { merge: true }); }
  };
}

// ---- demo (?demo): a few examples, kept in this browser ----
function demoLib() {
  const K = "gitaar-demo-lib";
  let d;
  try { d = JSON.parse(localStorage.getItem(K)); } catch (e) { d = null; }
  if (!d) d = { items: DEMO_ITEMS(), mine: {} };
  else localizeDemo(d.items);
  const save = () => { try { localStorage.setItem(K, JSON.stringify(d)); } catch (e) {} };
  const mine = id => (d.mine[id] = d.mine[id] || {});
  const it = id => d.items[id];
  return {
    async list() { return Object.entries(d.items).map(([id, x]) => Object.assign({ id }, x)).filter(x => !isHidden(x) || x.uid === "me" || isOwnerUser()); },
    async get(id) { return it(id) ? Object.assign({ id }, it(id)) : null; },
    async mine(id) { const m = d.mine[id] || {}; return { vote: m.vote || null, fit: m.fit || null, reported: !!m.reported }; },
    async add(x) { const id = "l" + Date.now().toString(36); d.items[id] = Object.assign({}, x, { uid: "me", helped: 0, reports: 0, hidden: false, fit: ZERO_FIT(), created: Date.now(), updated: Date.now() }); save(); return id; },
    async edit(id, patch) { Object.assign(it(id), patch, { updated: Date.now() }); save(); },
    async remove(id) { delete d.items[id]; save(); },
    async vote(id, v) {
      const m = mine(id), x = it(id), d = voteDelta(m.vote || null, v);
      x.helped = (x.helped || 0) + d.helped; x.down = (x.down || 0) + d.down; m.vote = v;
      if (scoreOf(x) >= PROVEN_AT) x.shelf = "proven";
      save();
      return { helped: x.helped, down: x.down, shelf: x.shelf, vote: v };
    },
    async fit(id, v, prev) { const x = it(id); x.fit[v]++; if (prev) x.fit[prev]--; mine(id).fit = v; save(); },
    async report(id, reason) { mine(id).reported = true; const x = it(id); x.reports++; x.hidden = x.reports >= HIDE_AT; (x._reasons = x._reasons || []).push({ reason }); save(); },
    async setShelf(id, shelf) { it(id).shelf = shelf; save(); },
    async setI18n(id, i18n) { it(id).i18n = i18n; save(); },
    async clearReports(id) { it(id).reports = 0; it(id).hidden = false; save(); },
    async reasons(id) { return it(id)._reasons || []; },
    async isOpen() { return true; },
    async setOpen() {}
  };
}
const ROCK = "TimeSig=4/4&Div=16&Tempo=90&Measures=1&H=|x-x-x-x-x-x-x-x-|&S=|----o-------o---|&K=|o-------o-o-----|";
// the demo's texts in the visitor's language (they're stored like anyone's items, and those aren't translated)
const DEMO_TEXT = {
  nl: { d1: ["Paradiddle met bassdrum op de tel", "Eerst traag en gelijk. Pas als elke slag even luid is, het tempo omhoog.", ["rudiment", "beginner"]],
        d2: ["Rock-groove met achtsten", "De groove waar alles mee begint.", ["groove", "rock"]],
        d3: ["A pentatonisch mineur · positie 1", "", ["solo", "blues"]],
        d4: ["Waarom een majeurtoonladder zo klinkt", "Een majeurtoonladder heeft zeven tonen. De afstanden zijn altijd: heel, heel, half, heel, heel, heel, half.\n\nOp gitaar is een hele toon twee fretten, een halve toon één fret. Speel het op één snaar vanaf de open E: dan hoor en zie je het patroon.", ["theorie"]],
        d5: ["Tien minuten opwarmen op de pad", "Enkele slagen, rustig", ["opwarmen"]] },
  en: { d1: ["Paradiddle with bass drum on the beat", "Slow and even first. Only when every stroke is equally loud, raise the tempo.", ["rudiment", "beginner"]],
        d2: ["Rock groove with eighth notes", "The groove where it all starts.", ["groove", "rock"]],
        d3: ["A minor pentatonic · position 1", "", ["solo", "blues"]],
        d4: ["Why a major scale sounds the way it does", "A major scale has seven notes. The steps are always: whole, whole, half, whole, whole, whole, half.\n\nOn guitar a whole step is two frets, a half step one fret. Play it on one string from the open E: then you hear and see the pattern.", ["theory"]],
        d5: ["Ten-minute warm-up on the pad", "Single strokes, relaxed", ["warm-up"]] },
  fr: { d1: ["Paradiddle avec grosse caisse sur le temps", "D'abord lent et régulier. Monte le tempo seulement quand chaque coup a le même volume.", ["rudiment", "débutant"]],
        d2: ["Groove rock en croches", "Le groove par lequel tout commence.", ["groove", "rock"]],
        d3: ["A pentatonique mineure · position 1", "", ["solo", "blues"]],
        d4: ["Pourquoi une gamme majeure sonne ainsi", "Une gamme majeure a sept notes. Les intervalles sont toujours : ton, ton, demi-ton, ton, ton, ton, demi-ton.\n\nÀ la guitare, un ton fait deux cases, un demi-ton une case. Joue-la sur une corde à partir du mi à vide : tu entends et tu vois le motif.", ["théorie"]],
        d5: ["Dix minutes d'échauffement sur le pad", "Coups simples, calmement", ["échauffement"]] },
  es: { d1: ["Paradiddle con bombo en el tiempo", "Primero lento y parejo. Sube el tempo solo cuando cada golpe suene igual de fuerte.", ["rudimento", "principiante"]],
        d2: ["Groove de rock en corcheas", "El groove con el que empieza todo.", ["groove", "rock"]],
        d3: ["A pentatónica menor · posición 1", "", ["solo", "blues"]],
        d4: ["Por qué una escala mayor suena así", "Una escala mayor tiene siete notas. Los intervalos son siempre: tono, tono, semitono, tono, tono, tono, semitono.\n\nEn la guitarra, un tono son dos trastes y un semitono un traste. Tócala en una cuerda desde el mi al aire: así oyes y ves el patrón.", ["teoría"]],
        d5: ["Diez minutos de calentamiento en el pad", "Golpes simples, con calma", ["calentamiento"]] },
  de: { d1: ["Paradiddle mit Bassdrum auf der Zählzeit", "Erst langsam und gleichmäßig. Erst wenn jeder Schlag gleich laut ist, das Tempo erhöhen.", ["Rudiment", "Anfänger"]],
        d2: ["Rock-Groove mit Achteln", "Der Groove, mit dem alles anfängt.", ["Groove", "Rock"]],
        d3: ["A-Moll-Pentatonik · Position 1", "", ["Solo", "Blues"]],
        d4: ["Warum eine Durtonleiter so klingt", "Eine Durtonleiter hat sieben Töne. Die Abstände sind immer: ganz, ganz, halb, ganz, ganz, ganz, halb.\n\nAuf der Gitarre ist ein Ganzton zwei Bünde, ein Halbton ein Bund. Spiel sie auf einer Saite ab der leeren E-Saite: dann hörst und siehst du das Muster.", ["Theorie"]],
        d5: ["Zehn Minuten Aufwärmen auf dem Pad", "Einzelschläge, locker", ["Aufwärmen"]] },
  pt: { d1: ["Paradiddle com bumbo no tempo", "Primeiro devagar e uniforme. Só aumente o andamento quando todos os toques soarem com o mesmo volume.", ["rudimento", "iniciante"]],
        d2: ["Groove de rock em colcheias", "O groove por onde tudo começa.", ["groove", "rock"]],
        d3: ["A pentatônica menor · posição 1", "", ["solo", "blues"]],
        d4: ["Por que uma escala maior soa assim", "Uma escala maior tem sete notas. Os intervalos são sempre: tom, tom, semitom, tom, tom, tom, semitom.\n\nNa guitarra, um tom são duas casas e um semitom, uma casa. Toque-a em uma só corda a partir do mi solto: assim você ouve e vê o padrão.", ["teoria"]],
        d5: ["Dez minutos de aquecimento no pad", "Toques simples, com calma", ["aquecimento"]] },
  it: { d1: ["Paradiddle con la cassa sul movimento", "Prima lento e uniforme. Alza il tempo solo quando ogni colpo ha lo stesso volume.", ["rudimento", "principiante"]],
        d2: ["Groove rock in ottavi", "Il groove da cui comincia tutto.", ["groove", "rock"]],
        d3: ["A pentatonica minore · posizione 1", "", ["solo", "blues"]],
        d4: ["Perché una scala maggiore suona così", "Una scala maggiore ha sette note. Gli intervalli sono sempre: tono, tono, semitono, tono, tono, tono, semitono.\n\nSulla chitarra un tono sono due tasti, un semitono un tasto. Suonala su una sola corda a partire dal mi a vuoto: così senti e vedi lo schema.", ["teoria"]],
        d5: ["Dieci minuti di riscaldamento sul pad", "Colpi singoli, con calma", ["riscaldamento"]] },
  pl: { d1: ["Paradiddle ze stopą na każdą miarę", "Najpierw wolno i równo. Przyspiesz dopiero wtedy, gdy każde uderzenie brzmi tak samo głośno.", ["rudyment", "początkujący"]],
        d2: ["Rockowy groove ósemkami", "Groove, od którego wszystko się zaczyna.", ["groove", "rock"]],
        d3: ["Pentatonika a-moll · pozycja 1", "", ["solo", "blues"]],
        d4: ["Dlaczego gama durowa tak brzmi", "Gama durowa ma siedem dźwięków. Odległości są zawsze takie: cały ton, cały ton, półton, cały ton, cały ton, cały ton, półton.\n\nNa gitarze cały ton to dwa progi, a półton to jeden próg. Zagraj ją na jednej strunie, zaczynając od pustej struny E: wtedy słyszysz i widzisz wzór.", ["teoria"]],
        d5: ["Dziesięć minut rozgrzewki na padzie", "Pojedyncze uderzenia, na luzie", ["rozgrzewka"]] },
  ru: { d1: ["Парадиддл с бочкой на каждую долю", "Сначала медленно и ровно. Прибавляй темп, только когда все удары звучат одинаково громко.", ["рудимент", "начинающим"]],
        d2: ["Рок-грув восьмыми", "Грув, с которого всё начинается.", ["грув", "рок"]],
        d3: ["Минорная пентатоника ля · позиция 1", "", ["соло", "блюз"]],
        d4: ["Почему мажорная гамма так звучит", "В мажорной гамме семь нот. Расстояния всегда такие: тон, тон, полутон, тон, тон, тон, полутон.\n\nНа гитаре тон — это два лада, полутон — один лад. Сыграй её на одной струне от открытой ми: так ты слышишь и видишь рисунок.", ["теория"]],
        d5: ["Десять минут разминки на пэде", "Одиночные удары, спокойно", ["разминка"]] },
  ar: { d1: ["بارادِدل مع الباص درام على النبضة", "ابدأ ببطء وانتظام. ارفع السرعة فقط حين يصبح لكل الضربات الصوت نفسه.", ["رودمنت", "مبتدئ"]],
        d2: ["غروف روك بذات السن", "الغروف الذي يبدأ منه كل شيء.", ["غروف", "روك"]],
        d3: ["خماسي لا الصغير · الوضعية 1", "", ["سولو", "بلوز"]],
        d4: ["لماذا يبدو السلّم الكبير هكذا", "في السلّم الكبير سبع نغمات. والمسافات بينها دائمًا: بُعد، بُعد، نصف بُعد، بُعد، بُعد، بُعد، نصف بُعد.\n\nعلى الغيتار، البُعد الكامل خانتان ونصف البُعد خانة واحدة. اعزفه على وتر واحد بدءًا من وتر مي المفتوح: فتسمع النمط وتراه.", ["نظرية"]],
        d5: ["عشر دقائق إحماء على الباد", "ضربات مفردة، بهدوء", ["إحماء"]] }
};
const demoText = () => DEMO_TEXT[lang()] || DEMO_TEXT.en;
// the demo items' own words in the language on screen (also for a demo library made earlier in another language)
function localizeDemo(items) {
  const t = demoText();
  for (const [id, [title, text, tags]] of Object.entries(t)) {
    const x = items[id];
    if (!x || x.uid !== "ben") continue;
    x.title = title; x.tags = tags;
    if (x.type === "theory") x.theory = Object.assign({}, x.theory, { text });
    else if (x.type === "routine") { if (x.routine && x.routine.steps && x.routine.steps[0] && x.routine.steps[0].label != null) x.routine.steps[0].label = text; }
    else x.desc = text;
  }
  return items;
}
const DEMO_ITEMS = () => {
  const base = (x, helped, shelf) => Object.assign({ desc: "", tags: [], author: "Ben", uid: "ben", shelf: shelf || "new", helped, fit: ZERO_FIT(), reports: 0, hidden: false, created: helped, updated: helped }, x);
  return localizeDemo({
    d1: base({ type: "item", kind: "rudiment", instrument: "drums", level: "easy", item: { kind: "rudiment", rud: "paradiddle", kick: true, bpm: 90 } }, 12, "proven"),
    d2: base({ type: "item", kind: "groove", instrument: "drums", level: "easy", item: { kind: "groove", name: "Rock", groove: ROCK, bpm: 100 } }, 7, "proven"),
    d3: base({ type: "item", kind: "toonladder", instrument: "guitar", level: "medium", item: { kind: "toonladder", root: "A", type: "pentmin", pos: "1" } }, 3),
    d4: base({ type: "theory", kind: null, instrument: "guitar", level: "easy", theory: { text: "", abc: "X:1\nL:1/4\nK:C\nC D E F | G A B c |]" } }, 2),
    d5: base({ type: "routine", kind: null, instrument: "drums", level: "medium",
      routine: { steps: [{ label: "", min: 3 }, { item: { kind: "rudiment", rud: "paradiddle", kick: false, bpm: 80 }, min: 4 }, { item: { kind: "groove", name: "Rock", groove: ROCK, bpm: 90 }, min: 3 }] } }, 1)
  });
};

let api = null;
const lib = () => api || (api = DEMO ? demoLib() : fsLib());

// is the library visible for everyone yet? (read once; curators always see it)
let openState = null;
async function loadOpen() { if (openState == null) openState = await lib().isOpen(); return openState; }
const libraryVisible = () => isCurator() || openState === true;
function setOpenState(v) { openState = v; }
const openKnown = () => openState != null;
const libraryOpenNow = () => openState === true;

export { localized, SHARES_A_DAY, FIT_MIN, FIT_NAMES, HIDE_AT, LEVELS, LEVEL_NAMES, PROVEN_AT, byBest, isCurator, isHidden, isOwnerUser, isProven, levelOf, lib, libraryOpenNow, libraryVisible, loadOpen, myUid, openKnown, scoreOf, setOpenState };
