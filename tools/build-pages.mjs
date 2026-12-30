// Static pages for search engines and link previews, written at build time (.github/workflows/pages.yml) into the
// site folder after app/ is copied there. Without JavaScript every page of the app shows only "Laden…"; these pages
// carry the real text, per language, with their own <title>, description, og: tags and hreflang links:
//   /            /en/  /fr/  …            (every language in LANGS)                the app's start page + what Practime is
//   /leraren/    /en/leraren/    …                                                for teachers (from app/leraren/index.html)
//   /scholen/    /en/scholen/    …                                                for music schools (from app/scholen/index.html)
//   /library/    /en/library/    …                                                the public exercise library
//   /library/<id>/  /en/library/<id>/  …                                          each public library item: as written, and in the
//                                                                                 languages it is translated into (app/library/pages.js)
//   /sitemap.xml                                                                  all of the above, with their languages
// Every page is still the app (or the public library): the script starts as always and replaces the static text, which
// is hidden as soon as scripts run (html.js .prerender), so a visitor sees the app and a search engine sees the text.
// The start page's text is not hidden: it stands under the app (.intro, core/local.js) for everyone without an account.
// Google runs the page too: with only the opening screen to see, it took the start pages for empty ("Soft 404", 2026-12).
// A language page sets the app's language when the visitor hasn't chosen one yet.
// The library items are read from Firestore (the public query the rules allow: hidden == false). If that fails, the
// build goes on without item pages. An item can carry translations: i18n: { en: { title, desc }, … } (screens/library.js).
// A drum groove's page also shows its notation: /library/<id>/groove.svg, drawn here by Drumsheet's own code (abc2svg and
// js/groove_utils.js) when DRUMSHEET_DIR points to a checkout of it (pages.yml checks out bengladine/beatsheet); without
// it the pages are built without notation. Its title and description say what people search for: "drum beat with
// sheet music", the time signature, bars, tempo and level.
// Run: node tools/build-pages.mjs _site     (locally: cp -r app/. /tmp/site && DRUMSHEET_DIR=../beatsheet node tools/build-pages.mjs /tmp/site)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import vm from "node:vm";
import { hasPage } from "../app/library/pages.js";

const SITE = process.argv[2] || "_site";
const ORIGIN = "https://practime.app";
const LANGS = ["nl", "en", "fr", "es", "de", "pt", "it", "pl", "ru", "ar", "tr", "id", "uk", "ja", "ko", "zh", "sv", "da", "no", "fi", "cs", "ro", "hu", "el"];
const RTL = ["ar"];
const pre = l => l === "nl" ? "/" : "/" + l + "/";           // a language's root path
const OG_LOCALE = { nl: "nl_BE", en: "en_GB", fr: "fr_BE", es: "es_ES", de: "de_DE", pt: "pt_BR", it: "it_IT", pl: "pl_PL", ru: "ru_RU", ar: "ar_AR",
  tr: "tr_TR", id: "id_ID", uk: "uk_UA", ja: "ja_JP", ko: "ko_KR", zh: "zh_CN", sv: "sv_SE", da: "da_DK", no: "nb_NO", fi: "fi_FI", cs: "cs_CZ", ro: "ro_RO", hu: "hu_HU", el: "el_GR" };
const esc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const read = p => readFileSync(join(SITE, p), "utf8");
const write = (p, s) => { mkdirSync(join(SITE, p, ".."), { recursive: true }); writeFileSync(join(SITE, p), s); };
const pages = [];   // [{ path (per language), langs }] for the sitemap

// ---- the app's own translations (core/i18n*.js), loaded with a few stand-ins for the browser ----
const mem = {};
globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
globalThis.sessionStorage = globalThis.localStorage;
globalThis.location = { search: "", pathname: "/", href: ORIGIN + "/", hash: "" };
Object.defineProperty(globalThis, "navigator", { value: { language: "nl", userAgent: "node" }, configurable: true });
const stub = () => ({ setAttribute() {}, removeAttribute() {}, getAttribute() { return null; }, classList: { add() {}, remove() {}, toggle() {} }, append() {}, style: {} });
globalThis.document = { getElementById: () => null, createElement: stub, querySelector: () => null, querySelectorAll: () => [], documentElement: stub(), addEventListener() {} };
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const APP = new URL("../app/", import.meta.url).href;
const { LANGS: APP_LANGS, tr, loadLang } = await import(APP + "core/i18n.js");
for (const l of LANGS) await loadLang(l);
const { prefs } = await import(APP + "core/dom.js");
const inLang = (l, f) => { prefs.lang = l; try { return f(); } finally { prefs.lang = "nl"; } };
const T = (l, nl) => inLang(l, () => tr(nl));
// which instruments are still "beta" (core/instruments.js BETA; read from the source, it can't be imported here)
const BETA = (() => { const m = read("core/instruments.js").match(/const BETA = \{([^}]*)\}/); return m ? Object.fromEntries([...m[1].matchAll(/(\w+): (true|false)/g)].map(x => [x[1], x[2] === "true"])) : {}; })();

// ---- a groove's notation, drawn with Drumsheet (see the top) ----
// one <svg> for the whole groove: abc2svg draws one per line of music, they are stacked here
async function drumsheetDrawer() {
  const dir = process.env.DRUMSHEET_DIR && resolve(process.env.DRUMSHEET_DIR);
  if (!dir || !existsSync(join(dir, "js/groove_utils.js"))) { console.log("notation: no DRUMSHEET_DIR, pages without notation"); return null; }
  vm.runInThisContext(readFileSync(join(dir, "js/abc2svg-1.js"), "utf8"));
  const { GrooveUtils } = await import(pathToFileURL(join(dir, "js/groove_utils.js")).href);
  const gu = new GrooveUtils();
  return q => {
    try {
      const gd = gu.getGrooveDataFromUrlString("?" + String(q).replace(/^\?/, ""));
      gd.title = gd.author = gd.comments = ""; gd.showLegend = false;
      const out = gu.renderABCtoSVG(gu.createABCFromGrooveData(gd, 800)).svg || "";
      const parts = out.match(/<svg\b[\s\S]*?<\/svg>/g) || [];
      let y = 0, w = 0;
      const stacked = parts.map(p => {
        const vb = (p.match(/viewBox="([^"]+)"/) || [])[1];
        if (!vb) return "";
        const [, , vw, vh] = vb.split(/\s+/).map(Number);
        const inner = p.replace(/<title>[^<]*<\/title>/, "").replace(/<svg\b[^>]*>/, m => m.replace(/\s(width|height|x|y)="[^"]*"/g, "").replace("<svg", '<svg x="0" y="' + y + '" width="' + vw + '" height="' + vh + '"'));
        y += vh; w = Math.max(w, vw);
        return inner;
      }).join("\n");
      if (!stacked) return null;
      return { w, h: y, svg: '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ' + w + " " + y + '" width="' + w + '" height="' + y + '">\n<rect width="100%" height="100%" fill="#fff"/>\n' + stacked + "\n</svg>\n" };
    } catch (e) { return null; }
  };
}
const drawGroove = await drumsheetDrawer().catch(e => { console.warn("notation: Drumsheet not loaded (" + e.message + ")"); return null; });
const grooveParam = (q, k) => { const m = String(q || "").match(new RegExp("(?:^|&)" + k + "=([^&]*)")); return m ? decodeURIComponent(m[1]) : null; };
const isFill = x => (x.tags || []).includes("fill");

// ---- the texts of these pages (the app's dictionaries don't have them) ----
const TXT = {
  nl: { title: "Practime – oefenapp voor elk instrument, voor leerlingen en leraren",
    desc: "Gratis oefenapp voor drums, gitaar, bas, ukelele, piano, orgel, cello en zang: metronoom en tempo-ladder, grooves, rudimenten, toonladders, gehoortraining en huiswerk van je leraar.",
    h1: "Practime: oefenen met een plan", lead: "Een oefenapp voor elk instrument, voor leerlingen en hun leraar. Gratis voor leerlingen, zonder iets te installeren.",
    stuH: "Voor leerlingen", stu: "Kies je instrument en oefen met metronoom en tempo-ladder: grooves en rudimenten, toonladders en akkoorden, gehoortraining en bladlezen. Je ziet je oefendagen, en wat je kan, komt na een tijdje terug om te checken.",
    teaH: "Voor leraren", tea: "Geef huiswerk in de app en zie vóór de les wat je leerlingen oefenden: de dagen, wat afgevinkt is, opnames en vragen. Met lesadministratie en Google Agenda erbij. Gemaakt door een leraar die het zelf in zijn lessen gebruikt.",
    teaLink: "Practime voor leraren", schLink: "Practime voor muziekscholen", insH: "Instrumenten", open: "Open de app", lib: "Bibliotheek", privacy: "Privacy",
    libTitle: "Oefenbibliotheek – Practime", libH1: "Oefenbibliotheek", libDesc: "Oefeningen, routines en theorie gedeeld door muzikanten en leraren in Practime: grooves, rudimenten, toonladders en meer.",
    libLead: "Oefeningen, routines en theorie gedeeld door muzikanten en leraren. Neem mee wat je helpt: in de app wordt het je eigen oefening.",
    empty: "Nog leeg. Binnenkort!", add: "Toevoegen aan mijn oefenlijst", back: "← Bibliotheek", by: "Gedeeld door", proven: "Bewezen", steps: "Stappen", min: "min",
    itemDesc: (t, k) => t + ": " + k + " in de oefenbibliotheek van Practime. Gratis oefenen met metronoom en tempo-ladder." },
  en: { title: "Practime – practice app for every instrument, for students and teachers",
    desc: "Free practice app for drums, guitar, bass, ukulele, piano, organ, cello and voice: metronome and tempo ladder, grooves, rudiments, scales, ear training and homework from your teacher.",
    h1: "Practime: practise with a plan", lead: "A practice app for every instrument, for students and their teacher. Free for students, nothing to install.",
    stuH: "For students", stu: "Pick your instrument and practise with a metronome and tempo ladder: grooves and rudiments, scales and chords, ear training and sight-reading. You see your practice days, and what you can play comes back now and then for a check-up.",
    teaH: "For teachers", tea: "Give homework in the app and see before the lesson what your students practised: the days, what's ticked off, recordings and questions. With lesson bookkeeping and Google Calendar built in. Made by a working teacher who uses it in his own lessons.",
    teaLink: "Practime for teachers", schLink: "Practime for music schools", insH: "Instruments", open: "Open the app", lib: "Library", privacy: "Privacy",
    libTitle: "Practice library – Practime", libH1: "Practice library", libDesc: "Exercises, routines and theory shared by musicians and teachers in Practime: grooves, rudiments, scales and more.",
    libLead: "Exercises, routines and theory shared by musicians and teachers. Take what helps you: in the app it becomes your own exercise.",
    empty: "Empty for now. Coming soon!", add: "Add to my practice list", back: "← Library", by: "Shared by", proven: "Proven", steps: "Steps", min: "min",
    itemDesc: (t, k) => t + ": " + k + " in the Practime practice library. Practise free with a metronome and tempo ladder." },
  fr: { title: "Practime – appli d'entraînement pour tous les instruments, pour élèves et profs",
    desc: "Appli d'entraînement gratuite pour batterie, guitare, basse, ukulélé, piano, orgue, violoncelle et chant : métronome et échelle de tempo, grooves, rudiments, gammes, oreille et devoirs de ton prof.",
    h1: "Practime : s'entraîner avec un plan", lead: "Une appli d'entraînement pour tous les instruments, pour les élèves et leur prof. Gratuite pour les élèves, rien à installer.",
    stuH: "Pour les élèves", stu: "Choisis ton instrument et entraîne-toi avec métronome et échelle de tempo : grooves et rudiments, gammes et accords, oreille et lecture à vue. Tu vois tes jours d'entraînement, et ce que tu sais jouer revient de temps en temps pour une vérification.",
    teaH: "Pour les profs", tea: "Donne des devoirs dans l'appli et vois avant le cours ce que tes élèves ont travaillé : les jours, ce qui est coché, les enregistrements et les questions. Avec la gestion des cours et Google Agenda intégrés. Faite par un prof en activité qui l'utilise dans ses propres cours.",
    teaLink: "Practime pour les profs", schLink: "Practime pour les écoles de musique", insH: "Instruments", open: "Ouvrir l'appli", lib: "Bibliothèque", privacy: "Confidentialité",
    libTitle: "Bibliothèque d'exercices – Practime", libH1: "Bibliothèque d'exercices", libDesc: "Exercices, routines et théorie partagés par des musiciens et des profs dans Practime : grooves, rudiments, gammes et plus.",
    libLead: "Exercices, routines et théorie partagés par des musiciens et des profs. Prends ce qui t'aide : dans l'appli, ça devient ton propre exercice.",
    empty: "Encore vide. Bientôt !", add: "Ajouter à ma liste", back: "← Bibliothèque", by: "Partagé par", proven: "Éprouvé", steps: "Étapes", min: "min",
    itemDesc: (t, k) => t + " : " + k + " dans la bibliothèque d'exercices de Practime. Entraîne-toi gratuitement avec métronome et échelle de tempo." },
  es: { title: "Practime – app de práctica para cualquier instrumento, para alumnos y profes",
    desc: "App de práctica gratuita para batería, guitarra, bajo, ukelele, piano, órgano, violonchelo y voz: metrónomo y escalera de tempo, grooves, rudimentos, escalas, oído y deberes de tu profe.",
    h1: "Practime: practicar con un plan", lead: "Una app de práctica para cualquier instrumento, para alumnos y su profe. Gratis para alumnos, sin instalar nada.",
    stuH: "Para alumnos", stu: "Elige tu instrumento y practica con metrónomo y escalera de tempo: grooves y rudimentos, escalas y acordes, oído y lectura a primera vista. Ves tus días de práctica, y lo que ya sabes vuelve de vez en cuando para repasarlo.",
    teaH: "Para profes", tea: "Pon deberes en la app y mira antes de la clase qué practicaron tus alumnos: los días, lo marcado, grabaciones y preguntas. Con la administración de clases y Google Calendar incluidos. Hecha por un profe en activo que la usa en sus propias clases.",
    teaLink: "Practime para profes", schLink: "Practime para escuelas de música", insH: "Instrumentos", open: "Abrir la app", lib: "Biblioteca", privacy: "Privacidad",
    libTitle: "Biblioteca de ejercicios – Practime", libH1: "Biblioteca de ejercicios", libDesc: "Ejercicios, rutinas y teoría compartidos por músicos y profes en Practime: grooves, rudimentos, escalas y más.",
    libLead: "Ejercicios, rutinas y teoría compartidos por músicos y profes. Llévate lo que te ayude: en la app se convierte en tu propio ejercicio.",
    empty: "Vacía por ahora. ¡Pronto!", add: "Añadir a mi lista", back: "← Biblioteca", by: "Compartido por", proven: "Probado", steps: "Pasos", min: "min",
    itemDesc: (t, k) => t + ": " + k + " en la biblioteca de ejercicios de Practime. Practica gratis con metrónomo y escalera de tempo." },
  de: { title: "Practime – Übe-App für jedes Instrument, für Schüler und Lehrkräfte",
    desc: "Kostenlose Übe-App für Schlagzeug, Gitarre, Bass, Ukulele, Klavier, Orgel, Cello und Gesang: Metronom und Tempoleiter, Grooves, Rudiments, Tonleitern, Gehörbildung und Hausaufgaben von deiner Lehrkraft.",
    h1: "Practime: üben mit Plan", lead: "Eine Übe-App für jedes Instrument, für Schüler und ihre Lehrkraft. Kostenlos für Schüler, ohne Installation.",
    stuH: "Für Schüler", stu: "Wähle dein Instrument und übe mit Metronom und Tempoleiter: Grooves und Rudiments, Tonleitern und Akkorde, Gehörbildung und Blattlesen. Du siehst deine Übungstage, und was du kannst, kommt ab und zu zum Überprüfen zurück.",
    teaH: "Für Lehrkräfte", tea: "Gib Hausaufgaben in der App und sieh vor der Stunde, was deine Schüler geübt haben: die Tage, was abgehakt ist, Aufnahmen und Fragen. Mit Unterrichtsverwaltung und Google Kalender. Gemacht von einem aktiven Lehrer, der sie in seinem eigenen Unterricht nutzt.",
    teaLink: "Practime für Lehrkräfte", schLink: "Practime für Musikschulen", insH: "Instrumente", open: "App öffnen", lib: "Bibliothek", privacy: "Datenschutz",
    libTitle: "Übungsbibliothek – Practime", libH1: "Übungsbibliothek", libDesc: "Übungen, Routinen und Theorie, geteilt von Musikern und Lehrkräften in Practime: Grooves, Rudiments, Tonleitern und mehr.",
    libLead: "Übungen, Routinen und Theorie, geteilt von Musikern und Lehrkräften. Nimm mit, was dir hilft: In der App wird es deine eigene Übung.",
    empty: "Noch leer. Bald!", add: "Zu meiner Übungsliste hinzufügen", back: "← Bibliothek", by: "Geteilt von", proven: "Bewährt", steps: "Schritte", min: "Min.",
    itemDesc: (t, k) => t + ": " + k + " in der Übungsbibliothek von Practime. Kostenlos üben mit Metronom und Tempoleiter." },
  pt: { title: "Practime – app para praticar qualquer instrumento, para alunos e professores",
    desc: "App grátis para praticar bateria, guitarra, violão, baixo, ukulele, piano, órgão, violoncelo e canto: metrônomo e andamento gradual, grooves, rudimentos, escalas, percepção musical e lição de casa do seu professor.",
    h1: "Practime: pratique com um plano", lead: "Um app para praticar qualquer instrumento, para alunos e seus professores. Grátis para alunos, sem instalar nada.",
    stuH: "Para alunos", stu: "Escolha seu instrumento e pratique com metrônomo e andamento gradual: grooves e rudimentos, escalas e acordes, percepção musical e leitura à primeira vista. Você vê os dias em que praticou, e o que já sabe tocar volta de vez em quando para uma revisão.",
    teaH: "Para professores", tea: "Passe a lição de casa no app e veja antes da aula o que seus alunos praticaram: os dias, o que foi marcado como feito, gravações e perguntas. Com administração de aulas e Google Agenda incluídos. Feito por um professor em atividade, que usa o app nas próprias aulas.",
    teaLink: "Practime para professores", schLink: "Practime para escolas de música", insH: "Instrumentos", open: "Abrir o app", lib: "Biblioteca", privacy: "Privacidade",
    libTitle: "Biblioteca de exercícios – Practime", libH1: "Biblioteca de exercícios", libDesc: "Exercícios, rotinas e teoria compartilhados por músicos e professores no Practime: grooves, rudimentos, escalas e mais.",
    libLead: "Exercícios, rotinas e teoria compartilhados por músicos e professores. Leve o que ajuda você: no app vira seu próprio exercício.",
    empty: "Ainda vazia. Em breve!", add: "Adicionar à minha lista de prática", back: "← Biblioteca", by: "Compartilhado por", proven: "Comprovado", steps: "Etapas", min: "min",
    itemDesc: (t, k) => t + ": " + k + " na biblioteca de exercícios do Practime. Pratique grátis com metrônomo e andamento gradual." },
  it: { title: "Practime – app per esercitarsi con qualsiasi strumento, per allievi e insegnanti",
    desc: "App gratuita per esercitarsi con batteria, chitarra, basso, ukulele, pianoforte, organo, violoncello e canto: metronomo e tempo graduale, groove, rudimenti, scale, ear training e compiti del tuo insegnante.",
    h1: "Practime: studia con metodo", lead: "Un'app per esercitarsi con qualsiasi strumento, per gli allievi e i loro insegnanti. Gratis per gli allievi, senza installare nulla.",
    stuH: "Per gli allievi", stu: "Scegli il tuo strumento ed esercitati con il metronomo e il tempo graduale: groove e rudimenti, scale e accordi, ear training e lettura a prima vista. Vedi i giorni in cui ti sei esercitato, e quello che sai già suonare torna ogni tanto per un ripasso.",
    teaH: "Per gli insegnanti", tea: "Assegna i compiti nell'app e guarda prima della lezione che cosa hanno studiato i tuoi allievi: i giorni, che cosa è stato spuntato, registrazioni e domande. Con gestione delle lezioni e Google Calendar inclusi. Creata da un insegnante in attività che la usa nelle proprie lezioni.",
    teaLink: "Practime per insegnanti", schLink: "Practime per le scuole di musica", insH: "Strumenti", open: "Apri l'app", lib: "Libreria", privacy: "Privacy",
    libTitle: "Libreria di esercizi – Practime", libH1: "Libreria di esercizi", libDesc: "Esercizi, routine e teoria condivisi da musicisti e insegnanti in Practime: groove, rudimenti, scale e altro.",
    libLead: "Esercizi, routine e teoria condivisi da musicisti e insegnanti. Prendi quello che ti aiuta: nell'app diventa un esercizio tutto tuo.",
    empty: "Ancora vuota. A presto!", add: "Aggiungi alla mia lista di studio", back: "← Libreria", by: "Condiviso da", proven: "Collaudato", steps: "Passi", min: "min",
    itemDesc: (t, k) => t + ": " + k + " nella libreria di esercizi di Practime. Esercitati gratis con il metronomo e il tempo graduale." },
  pl: { title: "Practime – aplikacja do ćwiczenia na każdym instrumencie, dla uczniów i nauczycieli",
    desc: "Darmowa aplikacja do ćwiczenia na perkusji, gitarze, basie, ukulele, pianinie, organach, wiolonczeli i do śpiewu: metronom i drabinka tempa, groove’y, rudymenty, gamy, kształcenie słuchu i zadania od nauczyciela.",
    h1: "Practime: ćwicz z planem",
    lead: "Aplikacja do ćwiczenia na każdym instrumencie, dla uczniów i ich nauczycieli. Za darmo dla uczniów, bez instalowania.",
    stuH: "Dla uczniów",
    stu: "Wybierz instrument i ćwicz z metronomem i drabinką tempa: groove’y i rudymenty, gamy i akordy, kształcenie słuchu i czytanie nut. Widzisz swoje dni ćwiczeń, a to, co już umiesz, wraca od czasu do czasu do sprawdzenia.",
    teaH: "Dla nauczycieli",
    tea: "Zadawaj ćwiczenia w aplikacji i jeszcze przed lekcją zobacz, co ćwiczyli uczniowie: dni, odhaczone kroki, nagrania i pytania. Z rozliczaniem lekcji i Kalendarzem Google. Stworzona przez czynnego nauczyciela, który używa jej na własnych lekcjach.",
    teaLink: "Practime dla nauczycieli",
    schLink: "Practime dla szkół muzycznych",
    insH: "Instrumenty",
    open: "Otwórz aplikację",
    lib: "Biblioteka",
    privacy: "Prywatność",
    libTitle: "Biblioteka ćwiczeń – Practime",
    libH1: "Biblioteka ćwiczeń",
    libDesc: "Ćwiczenia, rutyny i teoria, którymi dzielą się muzycy i nauczyciele w Practime: groove’y, rudymenty, gamy i nie tylko.",
    libLead: "Ćwiczenia, rutyny i teoria, którymi dzielą się muzycy i nauczyciele. Weź to, co Ci pomaga: w aplikacji staje się Twoim własnym ćwiczeniem.",
    empty: "Na razie pusto. Już wkrótce!",
    add: "Dodaj do mojej listy ćwiczeń",
    back: "← Biblioteka",
    by: "Udostępnia:",
    proven: "Sprawdzone",
    steps: "Kroki",
    min: "min",
    itemDesc: (t, k) => t + ": " + k + " w bibliotece ćwiczeń Practime. Ćwicz za darmo z metronomem i drabinką tempa." },
  ru: { title: "Practime – приложение для занятий на любом инструменте, для учеников и преподавателей",
    desc: "Бесплатное приложение для занятий на ударных, гитаре, басу, укулеле, фортепиано, органе, виолончели и вокалом: метроном и лесенка темпа, грувы, рудименты, гаммы, тренировка слуха и задания от преподавателя.",
    h1: "Practime: занимайся по плану",
    lead: "Приложение для занятий на любом инструменте, для учеников и их преподавателей. Для учеников бесплатно, устанавливать ничего не нужно.",
    stuH: "Для учеников",
    stu: "Выбери инструмент и занимайся с метрономом и лесенкой темпа: грувы и рудименты, гаммы и аккорды, тренировка слуха и чтение с листа. Ты видишь дни занятий, а то, что уже получается, время от времени возвращается для проверки.",
    teaH: "Для преподавателей",
    tea: "Давай задания в приложении и ещё до урока смотри, чем занимались ученики: дни, отметки, записи и вопросы. С учётом уроков и Google Календарём. Создано действующим преподавателем, который пользуется им на своих уроках.",
    teaLink: "Practime для преподавателей",
    schLink: "Practime для музыкальных школ",
    insH: "Инструменты",
    open: "Открыть приложение",
    lib: "Библиотека",
    privacy: "Конфиденциальность",
    libTitle: "Библиотека упражнений – Practime",
    libH1: "Библиотека упражнений",
    libDesc: "Упражнения, программы и теория, которыми делятся музыканты и преподаватели в Practime: грувы, рудименты, гаммы и другое.",
    libLead: "Упражнения, программы и теория, которыми делятся музыканты и преподаватели. Бери то, что помогает: в приложении это станет твоим собственным упражнением.",
    empty: "Пока пусто. Скоро!",
    add: "Добавить в мой список",
    back: "← Библиотека",
    by: "Автор:",
    proven: "Проверенное",
    steps: "Шаги",
    min: "мин",
    itemDesc: (t, k) => t + ": " + k + " в библиотеке упражнений Practime. Занимайся бесплатно с метрономом и лесенкой темпа." },
  ar: { title: "Practime – تطبيق للتمرّن على أي آلة موسيقية، للطلاب والمعلّمين",
    desc: "تطبيق مجاني للتمرّن على الدرامز والغيتار والباص واليوكوليلي والبيانو والأورغن والتشيلو والغناء: مترونوم وتدرّج السرعة، وغروفات وسلالم موسيقية وتدريب الأذن وواجبات من معلّمك.",
    h1: "Practime: تمرّن وفق خطة",
    lead: "تطبيق للتمرّن على أي آلة موسيقية، للطلاب ومعلّميهم. مجاني للطلاب ودون تثبيت أي شيء.",
    stuH: "للطلاب",
    stu: "اختر آلتك وتمرّن مع المترونوم وتدرّج السرعة: غروفات ورودمنتس، وسلالم وكوردات، وتدريب الأذن والقراءة الفورية للنوتة. ترى الأيام التي تمرّنت فيها، وما أتقنته يعود إليك من حين إلى آخر للمراجعة.",
    teaH: "للمعلّمين",
    tea: "أعطِ الواجبات في التطبيق واعرف قبل الدرس ما الذي تمرّن عليه طلابك: الأيام وما أُنجز والتسجيلات والأسئلة. ومعه إدارة الدروس وتقويم Google. صمّمه معلّم يمارس التدريس ويستخدمه في دروسه.",
    teaLink: "Practime للمعلّمين",
    schLink: "Practime لمدارس الموسيقى",
    insH: "الآلات",
    open: "افتح التطبيق",
    lib: "المكتبة",
    privacy: "الخصوصية",
    libTitle: "مكتبة التمارين – Practime",
    libH1: "مكتبة التمارين",
    libDesc: "تمارين وروتينات ونظرية يشاركها موسيقيون ومعلّمون في Practime: غروفات ورودمنتس وسلالم والمزيد.",
    libLead: "تمارين وروتينات ونظرية يشاركها موسيقيون ومعلّمون. خذ ما يفيدك: في التطبيق يصبح تمرينك الخاص.",
    empty: "فارغة حاليًا. قريبًا!",
    add: "أضف إلى قائمة تمارينك",
    back: "→ المكتبة",
    by: "شاركه",
    proven: "مجرَّب",
    steps: "الخطوات",
    min: "د",
    itemDesc: (t, k) => t + ": " + k + " في مكتبة تمارين Practime. تمرّن مجانًا مع المترونوم وتدرّج السرعة." },
  tr: { title: "Practime – her çalgı için çalışma uygulaması, öğrenciler ve öğretmenler için",
    desc: "Davul, gitar, bas, ukulele, piyano, org, çello ve şan için ücretsiz çalışma uygulaması: metronom ve tempo merdiveni, groove’lar, rudimentler, gamlar, kulak eğitimi ve öğretmeninden ödevler.",
    h1: "Practime: planlı çalış",
    lead: "Her çalgı için, öğrenciler ve öğretmenleri için bir çalışma uygulaması. Öğrencilere ücretsiz, kurulacak bir şey yok.",
    stuH: "Öğrenciler için",
    stu: "Çalgını seç, metronom ve tempo merdiveniyle çalış: groove’lar ve rudimentler, gamlar ve akorlar, kulak eğitimi ve deşifre. Çalışma günlerini görürsün; çalabildiklerin de arada bir kontrol için geri gelir.",
    teaH: "Öğretmenler için",
    tea: "Uygulamada ödev ver ve öğrencilerinin ne çalıştığını dersten önce gör: günler, işaretlenenler, kayıtlar ve sorular. Ders kayıtları ve Google Takvim de içinde. Kendi derslerinde kullanan bir öğretmen tarafından yapıldı.",
    teaLink: "Öğretmenler için Practime",
    schLink: "Müzik okulları için Practime",
    insH: T("tr", "Instrumenten"),
    open: "Uygulamayı aç",
    lib: "Kütüphane",
    privacy: "Gizlilik",
    libTitle: "Egzersiz kütüphanesi – Practime",
    libH1: "Egzersiz kütüphanesi",
    libDesc: "Müzisyenlerin ve öğretmenlerin Practime’da paylaştığı egzersizler, rutinler ve teori: groove’lar, rudimentler, gamlar ve daha fazlası.",
    libLead: "Müzisyenlerin ve öğretmenlerin paylaştığı egzersizler, rutinler ve teori. İşine yarayanı al: uygulamada kendi egzersizin olur.",
    empty: "Şimdilik boş. Çok yakında!",
    add: "Çalışma listeme ekle",
    back: "← Kütüphane",
    by: "Paylaşan:",
    proven: "Kanıtlanmış",
    steps: "Adımlar",
    min: "dk",
    itemDesc: (t, k) => t + ": " + k + ", Practime egzersiz kütüphanesinde. Metronom ve tempo merdiveniyle ücretsiz çalış." },
  id: { title: "Practime – aplikasi latihan untuk semua instrumen, bagi murid dan guru",
    desc: "Aplikasi latihan gratis untuk drum, gitar, bas, ukulele, piano, organ, selo, dan vokal: metronom dan tangga tempo, groove, rudimen, tangga nada, latihan pendengaran, dan PR dari gurumu.",
    h1: "Practime: berlatih dengan rencana",
    lead: "Aplikasi latihan untuk semua instrumen, bagi murid dan gurunya. Gratis untuk murid, tidak perlu memasang apa pun.",
    stuH: "Untuk murid",
    stu: "Pilih instrumenmu dan berlatihlah dengan metronom dan tangga tempo: groove dan rudimen, tangga nada dan akor, latihan pendengaran dan prima vista. Kamu melihat hari latihanmu, dan yang sudah kamu kuasai sesekali muncul lagi untuk dicek.",
    teaH: "Untuk guru",
    tea: "Beri PR di aplikasi dan lihat sebelum les apa yang dilatih muridmu: harinya, yang dicentang, rekaman, dan pertanyaan. Lengkap dengan pembukuan les dan Google Kalender. Dibuat oleh guru yang memakainya di lesnya sendiri.",
    teaLink: "Practime untuk guru",
    schLink: "Practime untuk sekolah musik",
    insH: T("id", "Instrumenten"),
    open: "Buka aplikasi",
    lib: "Perpustakaan",
    privacy: "Privasi",
    libTitle: "Perpustakaan latihan – Practime",
    libH1: "Perpustakaan latihan",
    libDesc: "Latihan, rutinitas, dan teori yang dibagikan musisi dan guru di Practime: groove, rudimen, tangga nada, dan lainnya.",
    libLead: "Latihan, rutinitas, dan teori yang dibagikan musisi dan guru. Ambil yang membantumu: di aplikasi, itu menjadi latihanmu sendiri.",
    empty: "Masih kosong. Segera hadir!",
    add: "Tambahkan ke daftar latihanku",
    back: "← Perpustakaan",
    by: "Dibagikan oleh",
    proven: "Teruji",
    steps: "Langkah",
    min: "mnt",
    itemDesc: (t, k) => t + ": " + k + " di perpustakaan latihan Practime. Berlatih gratis dengan metronom dan tangga tempo." },
  uk: { title: "Practime – застосунок для занять на будь-якому інструменті, для учнів і викладачів",
    desc: "Безкоштовний застосунок для занять на ударних, гітарі, бас-гітарі, укулеле, фортепіано, органі, віолончелі та вокалу: метроном і темпові сходи, груви, рудименти, гами, розвиток слуху й завдання від викладача.",
    h1: "Practime: займайся за планом",
    lead: "Застосунок для занять на будь-якому інструменті, для учнів та їхнього викладача. Для учнів безкоштовно, нічого не треба встановлювати.",
    stuH: "Для учнів",
    stu: "Обери інструмент і займайся з метрономом та темповими сходами: груви й рудименти, гами й акорди, розвиток слуху й читання з аркуша. Ти бачиш свої дні занять, а те, що вже виходить, час від часу повертається на перевірку.",
    teaH: "Для викладачів",
    tea: "Задавай завдання в застосунку і ще до уроку бач, що вчили учні: дні, позначки, записи й запитання. З обліком уроків і Google Календарем. Створив викладач, який користується ним на власних уроках.",
    teaLink: "Practime для викладачів",
    schLink: "Practime для музичних шкіл",
    insH: T("uk", "Instrumenten"),
    open: "Відкрити застосунок",
    lib: "Бібліотека",
    privacy: "Конфіденційність",
    libTitle: "Бібліотека вправ – Practime",
    libH1: "Бібліотека вправ",
    libDesc: "Вправи, програми занять і теорія, якими діляться музиканти й викладачі в Practime: груви, рудименти, гами та інше.",
    libLead: "Вправи, програми занять і теорія, якими діляться музиканти й викладачі. Бери те, що допомагає: у застосунку це стане твоєю власною вправою.",
    empty: "Поки що порожньо. Незабаром!",
    add: "Додати до мого списку занять",
    back: "← Бібліотека",
    by: "Опублікував(ла)",
    proven: "Перевірені",
    steps: "Кроки",
    min: "хв",
    itemDesc: (t, k) => t + ": " + k + " у бібліотеці вправ Practime. Займайся безкоштовно з метрономом і темповими сходами." },
  ja: { title: "Practime – あらゆる楽器のための練習アプリ、生徒と先生に",
    desc: "ドラム、ギター、ベース、ウクレレ、ピアノ、オルガン、チェロ、ボーカルのための無料練習アプリ：メトロノームとテンポラダー、グルーヴ、ルーディメンツ、スケール、イヤートレーニング、先生からの宿題。",
    h1: "Practime：計画のある練習を",
    lead: "あらゆる楽器のための、生徒と先生の練習アプリ。生徒は無料、インストールも不要です。",
    stuH: "生徒向け",
    stu: "楽器を選び、メトロノームとテンポラダーで練習しましょう：グルーヴとルーディメンツ、スケールとコード、イヤートレーニングと初見。練習した日が見えて、できるようになったものはときどき確認のために戻ってきます。",
    teaH: "先生の方へ",
    tea: "アプリで宿題を出し、生徒が何を練習したかをレッスン前に確認できます：練習日、チェック、録音、質問。レッスンの帳簿とGoogleカレンダーにも対応。自分のレッスンで使っている現役の先生が作りました。",
    teaLink: "先生のためのPractime",
    schLink: "音楽教室のためのPractime",
    insH: T("ja", "Instrumenten"),
    open: "アプリを開く",
    lib: "ライブラリ",
    privacy: "プライバシー",
    libTitle: "練習ライブラリ – Practime",
    libH1: "練習ライブラリ",
    libDesc: "音楽をする人や先生がPractimeで共有する練習、ルーティン、理論：グルーヴ、ルーディメンツ、スケールなど。",
    libLead: "音楽をする人や先生が共有する練習、ルーティン、理論。役に立つものを選べば、アプリの中で自分の練習になります。",
    empty: "まだ空です。近日公開！",
    add: "練習リストに追加",
    back: "← ライブラリ",
    by: "共有した人：",
    proven: "実証済み",
    steps: "ステップ",
    min: "分",
    itemDesc: (t, k) => t + "：Practimeの練習ライブラリの" + k + "。メトロノームとテンポラダーで無料で練習できます。" },
  ko: { title: "Practime – 모든 악기를 위한 연습 앱, 학생과 선생님을 위해",
    desc: "드럼, 기타, 베이스, 우쿨렐레, 피아노, 오르간, 첼로, 보컬을 위한 무료 연습 앱: 메트로놈과 템포 사다리, 그루브, 루디먼트, 스케일, 청음, 선생님이 내는 숙제.",
    h1: "Practime: 계획 있는 연습",
    lead: "모든 악기를 위한, 학생과 선생님의 연습 앱. 학생은 무료이고 설치할 것이 없어요.",
    stuH: "학생용",
    stu: "악기를 고르고 메트로놈과 템포 사다리로 연습하세요: 그루브와 루디먼트, 스케일과 코드, 청음과 초견. 연습한 날이 보이고, 할 수 있게 된 것은 가끔 점검하러 돌아와요.",
    teaH: "선생님께",
    tea: "앱에서 숙제를 내고, 학생이 무엇을 연습했는지 레슨 전에 확인하세요: 연습한 날, 체크, 녹음, 질문. 레슨 장부와 Google 캘린더도 있어요. 자기 레슨에서 직접 쓰는 선생님이 만들었어요.",
    teaLink: "선생님을 위한 Practime",
    schLink: "음악 학원을 위한 Practime",
    insH: T("ko", "Instrumenten"),
    open: "앱 열기",
    lib: "라이브러리",
    privacy: "개인정보",
    libTitle: "연습 라이브러리 – Practime",
    libH1: "연습 라이브러리",
    libDesc: "음악인과 선생님이 Practime에서 공유하는 연습, 루틴, 이론: 그루브, 루디먼트, 스케일 등.",
    libLead: "음악인과 선생님이 공유하는 연습, 루틴, 이론. 도움이 되는 것을 가져가세요. 앱에서 나만의 연습이 돼요.",
    empty: "아직 비어 있어요. 곧 만나요!",
    add: "내 연습 목록에 추가",
    back: "← 라이브러리",
    by: "공유한 사람:",
    proven: "검증됨",
    steps: "단계",
    min: "분",
    itemDesc: (t, k) => t + ": Practime 연습 라이브러리의 " + k + ". 메트로놈과 템포 사다리로 무료로 연습하세요." },
  zh: { title: "Practime – 适合各种乐器的练习应用，为学生和老师而做",
    desc: "免费练习应用，适合架子鼓、吉他、贝斯、尤克里里、钢琴、管风琴、大提琴和声乐：节拍器和速度阶梯、律动、基本功、音阶、练耳，以及老师布置的作业。",
    h1: "Practime：有计划地练习",
    lead: "适合各种乐器的练习应用，为学生和他们的老师而做。学生免费，无需安装。",
    stuH: "学生版",
    stu: "选好乐器，用节拍器和速度阶梯练习：律动和基本功、音阶与和弦、练耳和视奏。你能看到自己的练习日，学会的内容也会不时回来让你检查。",
    teaH: "致老师",
    tea: "在应用里布置作业，课前就能看到学生练了什么：日期、勾选、录音和问题。还有课时账目和 Google 日历。由一位在自己课堂上使用它的老师制作。",
    teaLink: "Practime 教师版",
    schLink: "Practime 音乐学校版",
    insH: T("zh", "Instrumenten"),
    open: "打开应用",
    lib: "资料库",
    privacy: "隐私",
    libTitle: "练习资料库 – Practime",
    libH1: "练习资料库",
    libDesc: "音乐人和老师在 Practime 分享的练习、练习计划和乐理：律动、基本功、音阶等等。",
    libLead: "音乐人和老师分享的练习、练习计划和乐理。选对你有帮助的：放进应用，就成了你自己的练习。",
    empty: "暂时还是空的。敬请期待！",
    add: "加到我的练习列表",
    back: "← 资料库",
    by: "分享者",
    proven: "已验证",
    steps: "步骤",
    min: "分钟",
    itemDesc: (t, k) => t + "：Practime 练习资料库中的" + k + "。用节拍器和速度阶梯免费练习。" },
  sv: { title: "Practime – övningsapp för alla instrument, för elever och lärare",
    desc: "Gratis övningsapp för trummor, gitarr, bas, ukulele, piano, orgel, cello och sång: metronom och tempotrappa, grooves, rudiment, skalor, gehörsträning och läxor från din lärare.",
    h1: "Practime: öva med en plan",
    lead: "En övningsapp för alla instrument, för elever och deras lärare. Gratis för elever, inget att installera.",
    stuH: "För elever",
    stu: "Välj ditt instrument och öva med metronom och tempotrappa: grooves och rudiment, skalor och ackord, gehörsträning och a vista-spel. Du ser dina övningsdagar, och det du kan kommer tillbaka då och då för en koll.",
    teaH: "För lärare",
    tea: "Ge läxor i appen och se före lektionen vad eleverna har övat: dagarna, det avbockade, inspelningar och frågor. Med lektionsadministration och Google Kalender. Gjord av en lärare som använder den på sina egna lektioner.",
    teaLink: "Practime för lärare",
    schLink: "Practime för musikskolor",
    insH: T("sv", "Instrumenten"),
    open: "Öppna appen",
    lib: "Bibliotek",
    privacy: "Integritet",
    libTitle: "Övningsbibliotek – Practime",
    libH1: "Övningsbibliotek",
    libDesc: "Övningar, rutiner och teori som musiker och lärare delar i Practime: grooves, rudiment, skalor och mer.",
    libLead: "Övningar, rutiner och teori som musiker och lärare delar. Ta det som hjälper dig: i appen blir det din egen övning.",
    empty: "Tomt än så länge. Kommer snart!",
    add: "Lägg till på min övningslista",
    back: "← Bibliotek",
    by: "Delat av",
    proven: "Beprövat",
    steps: "Steg",
    min: "min",
    itemDesc: (t, k) => t + ": " + k + " i Practimes övningsbibliotek. Öva gratis med metronom och tempotrappa." },
  da: { title: "Practime – øveapp til alle instrumenter, for elever og lærere",
    desc: "Gratis øveapp til trommer, guitar, bas, ukulele, klaver, orgel, cello og sang: metronom og tempotrappe, grooves, rudiments, skalaer, hørelære og lektier fra din lærer.",
    h1: "Practime: øv med en plan",
    lead: "En øveapp til alle instrumenter, for elever og deres lærer. Gratis for elever, intet at installere.",
    stuH: "For elever",
    stu: "Vælg dit instrument, og øv med metronom og tempotrappe: grooves og rudiments, skalaer og akkorder, hørelære og spil fra bladet. Du ser dine øvedage, og det, du kan, kommer igen en gang imellem til et tjek.",
    teaH: "Til lærere",
    tea: "Giv lektier i appen, og se før timen, hvad eleverne har øvet: dagene, det, der er hakket af, optagelser og spørgsmål. Med undervisningsadministration og Google Kalender. Lavet af en lærer, der bruger den i sin egen undervisning.",
    teaLink: "Practime for lærere",
    schLink: "Practime for musikskoler",
    insH: T("da", "Instrumenten"),
    open: "Åbn appen",
    lib: "Bibliotek",
    privacy: "Privatliv",
    libTitle: "Øvelsesbibliotek – Practime",
    libH1: "Øvelsesbibliotek",
    libDesc: "Øvelser, rutiner og teori, som musikere og lærere deler i Practime: grooves, rudiments, skalaer og mere.",
    libLead: "Øvelser, rutiner og teori, som musikere og lærere deler. Tag det, der hjælper dig: i appen bliver det din egen øvelse.",
    empty: "Tomt lige nu. Kommer snart!",
    add: "Føj til min øveliste",
    back: "← Bibliotek",
    by: "Delt af",
    proven: "Afprøvet",
    steps: "Trin",
    min: "min",
    itemDesc: (t, k) => t + ": " + k + " i Practimes øvebibliotek. Øv gratis med metronom og tempotrappe." },
  no: { title: "Practime – øveapp for alle instrumenter, for elever og lærere",
    desc: "Gratis øveapp for trommer, gitar, bass, ukulele, piano, orgel, cello og sang: metronom og tempotrapp, groover, rudimenter, skalaer, gehørtrening og lekser fra læreren din.",
    h1: "Practime: øv med en plan",
    lead: "En øveapp for alle instrumenter, for elever og læreren deres. Gratis for elever, ingenting å installere.",
    stuH: "For elever",
    stu: "Velg instrumentet ditt og øv med metronom og tempotrapp: groover og rudimenter, skalaer og akkorder, gehørtrening og prima vista. Du ser øvedagene dine, og det du kan, kommer tilbake av og til for en sjekk.",
    teaH: "For lærere",
    tea: "Gi lekser i appen og se før timen hva elevene har øvd på: dagene, det som er haket av, opptak og spørsmål. Med timeadministrasjon og Google Kalender. Laget av en lærer som bruker den i sine egne timer.",
    teaLink: "Practime for lærere",
    schLink: "Practime for musikkskoler",
    insH: T("no", "Instrumenten"),
    open: "Åpne appen",
    lib: "Bibliotek",
    privacy: "Personvern",
    libTitle: "Øvelsesbibliotek – Practime",
    libH1: "Øvelsesbibliotek",
    libDesc: "Øvelser, rutiner og teori som musikere og lærere deler i Practime: groover, rudimenter, skalaer og mer.",
    libLead: "Øvelser, rutiner og teori som musikere og lærere deler. Ta det som hjelper deg: i appen blir det din egen øvelse.",
    empty: "Tomt foreløpig. Kommer snart!",
    add: "Legg til i øvelseslisten min",
    back: "← Bibliotek",
    by: "Delt av",
    proven: "Utprøvd",
    steps: "Steg",
    min: "min",
    itemDesc: (t, k) => t + ": " + k + " i øvebiblioteket til Practime. Øv gratis med metronom og tempotrapp." },
  fi: { title: "Practime – harjoittelusovellus kaikille soittimille, oppilaille ja opettajille",
    desc: "Ilmainen harjoittelusovellus rummuille, kitaralle, bassolle, ukulelelle, pianolle, uruille, sellolle ja laululle: metronomi ja tempoportaat, groovet, rudimentit, asteikot, säveltapailu ja läksyt opettajalta.",
    h1: "Practime: harjoittele suunnitelmallisesti",
    lead: "Harjoittelusovellus kaikille soittimille, oppilaille ja heidän opettajalleen. Oppilaille ilmainen, ei asennettavaa.",
    stuH: "Oppilaille",
    stu: "Valitse soittimesi ja harjoittele metronomin ja tempoportaiden kanssa: groovet ja rudimentit, asteikot ja soinnut, säveltapailu ja prima vista. Näet harjoittelupäiväsi, ja se, minkä osaat, palaa silloin tällöin tarkistettavaksi.",
    teaH: "Opettajille",
    tea: "Anna läksyjä sovelluksessa ja näe ennen tuntia, mitä oppilaasi ovat harjoitelleet: päivät, kuittaukset, äänitteet ja kysymykset. Mukana tuntien hallinta ja Google-kalenteri. Tekijänä opettaja, joka käyttää sitä omilla tunneillaan.",
    teaLink: "Practime opettajille",
    schLink: "Practime musiikkikouluille",
    insH: T("fi", "Instrumenten"),
    open: "Avaa sovellus",
    lib: "Kirjasto",
    privacy: "Tietosuoja",
    libTitle: "Harjoituskirjasto – Practime",
    libH1: "Harjoituskirjasto",
    libDesc: "Harjoituksia, rutiineja ja teoriaa, joita muusikot ja opettajat jakavat Practimessa: groovet, rudimentit, asteikot ja paljon muuta.",
    libLead: "Harjoituksia, rutiineja ja teoriaa, joita muusikot ja opettajat jakavat. Ota se, mistä on sinulle apua: sovelluksessa siitä tulee oma harjoituksesi.",
    empty: "Vielä tyhjä. Tulossa pian!",
    add: "Lisää omalle harjoituslistalle",
    back: "← Kirjasto",
    by: "Jakanut",
    proven: "Hyväksi todettu",
    steps: "Vaiheet",
    min: "min",
    itemDesc: (t, k) => t + ": " + k + " Practimen harjoituskirjastossa. Harjoittele ilmaiseksi metronomin ja tempoportaiden kanssa." },
  cs: { title: "Practime – aplikace na cvičení pro každý nástroj, pro žáky i učitele",
    desc: "Bezplatná aplikace na cvičení pro bicí, kytaru, baskytaru, ukulele, klavír, varhany, violoncello a zpěv: metronom a tempové schody, groovy, rudimenty, stupnice, sluchová výchova a úkoly od učitele.",
    h1: "Practime: cvič podle plánu",
    lead: "Aplikace na cvičení pro každý nástroj, pro žáky a jejich učitele. Pro žáky zdarma, nic se neinstaluje.",
    stuH: "Pro žáky",
    stu: "Vyber si nástroj a cvič s metronomem a tempovými schody: groovy a rudimenty, stupnice a akordy, sluchová výchova a hra z listu. Vidíš své dny cvičení a co už umíš, se občas vrátí ke kontrole.",
    teaH: "Pro učitele",
    tea: "Zadávej úkoly v aplikaci a ještě před hodinou uvidíš, co žáci cvičili: dny, odškrtnuté úkoly, nahrávky a otázky. S evidencí hodin a Kalendářem Google. Vytváří ji učitel, který ji používá ve vlastních hodinách.",
    teaLink: "Practime pro učitele",
    schLink: "Practime pro hudební školy",
    insH: T("cs", "Instrumenten"),
    open: "Otevřít aplikaci",
    lib: "Knihovna",
    privacy: "Ochrana osobních údajů",
    libTitle: "Knihovna cvičení – Practime",
    libH1: "Knihovna cvičení",
    libDesc: "Cvičení, rutiny a teorie, které v Practime sdílejí hudebníci a učitelé: groovy, rudimenty, stupnice a další.",
    libLead: "Cvičení, rutiny a teorie, které sdílejí hudebníci a učitelé. Vezmi si, co ti pomůže: v aplikaci se z toho stane tvé vlastní cvičení.",
    empty: "Zatím prázdné. Už brzy!",
    add: "Přidat do mého seznamu cvičení",
    back: "← Knihovna",
    by: "Sdílí",
    proven: "Ověřené",
    steps: "Kroky",
    min: "min",
    itemDesc: (t, k) => t + ": " + k + " v knihovně cvičení Practime. Cvič zdarma s metronomem a tempovými schody." },
  ro: { title: "Practime – aplicație de exersat pentru orice instrument, pentru elevi și profesori",
    desc: "Aplicație gratuită de exersat pentru tobe, chitară, bas, ukulele, pian, orgă, violoncel și canto: metronom și scară de tempo, groove-uri, rudimente, game, educarea auzului și teme de la profesor.",
    h1: "Practime: exersează cu un plan",
    lead: "O aplicație de exersat pentru orice instrument, pentru elevi și profesorul lor. Gratuită pentru elevi, nimic de instalat.",
    stuH: "Pentru elevi",
    stu: "Alege instrumentul și exersează cu metronomul și scara de tempo: groove-uri și rudimente, game și acorduri, educarea auzului și citit la prima vedere. Îți vezi zilele de exercițiu, iar ce știi deja revine din când în când pentru o verificare.",
    teaH: "Pentru profesori",
    tea: "Dă teme în aplicație și vezi înainte de lecție ce au exersat elevii: zilele, ce e bifat, înregistrările și întrebările. Cu evidența lecțiilor și Google Calendar. Făcută de un profesor care o folosește la propriile lecții.",
    teaLink: "Practime pentru profesori",
    schLink: "Practime pentru școli de muzică",
    insH: T("ro", "Instrumenten"),
    open: "Deschide aplicația",
    lib: "Bibliotecă",
    privacy: "Confidențialitate",
    libTitle: "Biblioteca de exerciții – Practime",
    libH1: "Biblioteca de exerciții",
    libDesc: "Exerciții, rutine și teorie distribuite de muzicieni și profesori în Practime: groove-uri, rudimente, game și altele.",
    libLead: "Exerciții, rutine și teorie distribuite de muzicieni și profesori. Ia ce te ajută: în aplicație devine exercițiul tău.",
    empty: "Deocamdată gol. În curând!",
    add: "Adaugă în lista mea de exersat",
    back: "← Bibliotecă",
    by: "Partajat de",
    proven: "Verificate",
    steps: "Pași",
    min: "min",
    itemDesc: (t, k) => t + ": " + k + " în biblioteca de exerciții Practime. Exersează gratuit cu metronomul și scara de tempo." },
  hu: { title: "Practime – gyakorlóapp minden hangszerhez, tanulóknak és tanároknak",
    desc: "Ingyenes gyakorlóapp dobra, gitárra, basszusgitárra, ukulelére, zongorára, orgonára, csellóra és énekre: metronóm és tempólépcső, groove-ok, rudimentek, skálák, hallásfejlesztés és házi feladat a tanárodtól.",
    h1: "Practime: gyakorolj terv szerint",
    lead: "Gyakorlóapp minden hangszerhez, tanulóknak és a tanáruknak. Tanulóknak ingyenes, nincs mit telepíteni.",
    stuH: "Tanulóknak",
    stu: "Válaszd ki a hangszered, és gyakorolj metronómmal és tempólépcsővel: groove-ok és rudimentek, skálák és akkordok, hallásfejlesztés és lapról olvasás. Látod a gyakorlónapjaidat, és ami már megy, időnként visszatér egy ellenőrzésre.",
    teaH: "Tanároknak",
    tea: "Adj házi feladatot az appban, és már az óra előtt látod, mit gyakoroltak a tanulóid: a napokat, a pipákat, a felvételeket és a kérdéseket. Órakönyveléssel és Google Naptárral. Egy tanár készítette, aki a saját óráin is használja.",
    teaLink: "Practime tanároknak",
    schLink: "Practime zeneiskoláknak",
    insH: T("hu", "Instrumenten"),
    open: "App megnyitása",
    lib: "Könyvtár",
    privacy: "Adatvédelem",
    libTitle: "Gyakorlattár – Practime",
    libH1: "Gyakorlattár",
    libDesc: "Gyakorlatok, rutinok és elmélet, amelyeket zenészek és tanárok osztanak meg a Practime-ban: groove-ok, rudimentek, skálák és más.",
    libLead: "Gyakorlatok, rutinok és elmélet, amelyeket zenészek és tanárok osztanak meg. Vidd, ami segít: az appban a saját gyakorlatod lesz belőle.",
    empty: "Egyelőre üres. Hamarosan!",
    add: "A gyakorlólistámra",
    back: "← Könyvtár",
    by: "Megosztotta:",
    proven: "Bevált",
    steps: "Lépések",
    min: "perc",
    itemDesc: (t, k) => t + ": " + k + " a Practime gyakorlattárában. Gyakorolj ingyen metronómmal és tempólépcsővel." },
  el: { title: "Practime – εφαρμογή μελέτης για κάθε όργανο, για μαθητές και δασκάλους",
    desc: "Δωρεάν εφαρμογή μελέτης για ντραμς, κιθάρα, μπάσο, γιουκαλίλι, πιάνο, εκκλησιαστικό όργανο, τσέλο και φωνή: μετρονόμος και κλίμακα τέμπο, groove, rudiments, κλίμακες, ακουστική εξάσκηση και δουλειά από τον δάσκαλό σου.",
    h1: "Practime: μελέτη με σχέδιο",
    lead: "Εφαρμογή μελέτης για κάθε όργανο, για μαθητές και τον δάσκαλό τους. Δωρεάν για μαθητές, τίποτα για εγκατάσταση.",
    stuH: "Για μαθητές",
    stu: "Διάλεξε το όργανό σου και μελέτησε με μετρονόμο και κλίμακα τέμπο: groove και rudiments, κλίμακες και συγχορδίες, ακουστική εξάσκηση και prima vista. Βλέπεις τις μέρες μελέτης σου, και ό,τι ξέρεις γυρίζει πού και πού για έλεγχο.",
    teaH: "Για δασκάλους",
    tea: "Δώσε δουλειά στην εφαρμογή και δες πριν από το μάθημα τι μελέτησαν οι μαθητές σου: τις μέρες, τα τσεκαρίσματα, τις ηχογραφήσεις και τις ερωτήσεις. Με λογιστικά μαθημάτων και Ημερολόγιο Google. Φτιαγμένη από δάσκαλο που τη χρησιμοποιεί στα δικά του μαθήματα.",
    teaLink: "Practime για δασκάλους",
    schLink: "Practime για μουσικές σχολές",
    insH: T("el", "Instrumenten"),
    open: "Άνοιγμα της εφαρμογής",
    lib: "Βιβλιοθήκη",
    privacy: "Απόρρητο",
    libTitle: "Βιβλιοθήκη ασκήσεων – Practime",
    libH1: "Βιβλιοθήκη ασκήσεων",
    libDesc: "Ασκήσεις, ρουτίνες και θεωρία που κοινοποιούν μουσικοί και δάσκαλοι στο Practime: groove, rudiments, κλίμακες και άλλα.",
    libLead: "Ασκήσεις, ρουτίνες και θεωρία που κοινοποιούν μουσικοί και δάσκαλοι. Πάρε ό,τι σε βοηθά: στην εφαρμογή γίνεται δική σου άσκηση.",
    empty: "Άδεια προς το παρόν. Έρχεται σύντομα!",
    add: "Προσθήκη στη λίστα μελέτης μου",
    back: "← Βιβλιοθήκη",
    by: "Κοινοποίηση από",
    proven: "Δοκιμασμένα",
    steps: "Βήματα",
    min: "λ.",
    itemDesc: (t, k) => t + ": " + k + " στη βιβλιοθήκη ασκήσεων του Practime. Μελέτησε δωρεάν με μετρονόμο και κλίμακα τέμπο." }
};
// a drum groove's page: what people search for
const form = (l, n, one, few, many) => ({ one, few }[new Intl.PluralRules(l).select(n)] || many);
const bars = l => n => T(l, n + (n === 1 ? " maat" : " maten"));   // as the app says it
const GROOVE_TXT = {
  nl: { beat: "drumbeat met bladmuziek", fill: "drumfill met bladmuziek", Beat: "Drumbeat", Fill: "Drumfill", bar: n => n + (n === 1 ? " maat" : " maten"),
    more: "Bekijk de bladmuziek, luister en oefen hem gratis met metronoom en tempo-ladder.", sheet: "Bladmuziek", ds: "Open in Drumsheet (bewerken en printen)" },
  en: { beat: "drum beat with sheet music", fill: "drum fill with sheet music", Beat: "Drum beat", Fill: "Drum fill", bar: n => n + (n === 1 ? " bar" : " bars"),
    more: "See the sheet music, listen, and practise it free with a metronome and tempo ladder.", sheet: "Sheet music", ds: "Open in Drumsheet (edit and print)" },
  fr: { beat: "rythme de batterie avec partition", fill: "fill de batterie avec partition", Beat: "Rythme de batterie", Fill: "Fill de batterie", bar: n => n + (n === 1 ? " mesure" : " mesures"),
    more: "Vois la partition, écoute et entraîne-toi gratuitement avec métronome et échelle de tempo.", sheet: "Partition", ds: "Ouvrir dans Drumsheet (modifier et imprimer)" },
  es: { beat: "ritmo de batería con partitura", fill: "fill de batería con partitura", Beat: "Ritmo de batería", Fill: "Fill de batería", bar: n => n + (n === 1 ? " compás" : " compases"),
    more: "Mira la partitura, escucha y practícalo gratis con metrónomo y escalera de tempo.", sheet: "Partitura", ds: "Abrir en Drumsheet (editar e imprimir)" },
  de: { beat: "Schlagzeug-Groove mit Noten", fill: "Schlagzeug-Fill mit Noten", Beat: "Schlagzeug-Groove", Fill: "Schlagzeug-Fill", bar: n => n + (n === 1 ? " Takt" : " Takte"),
    more: "Sieh dir die Noten an, hör rein und übe kostenlos mit Metronom und Tempoleiter.", sheet: "Noten", ds: "In Drumsheet öffnen (bearbeiten und drucken)" },
  pt: { beat: "levada de bateria com partitura", fill: "virada de bateria com partitura", Beat: "Levada de bateria", Fill: "Virada de bateria", bar: n => n + (n === 1 ? " compasso" : " compassos"),
    more: "Veja a partitura, ouça e pratique grátis com metrônomo e andamento gradual.", sheet: "Partitura", ds: "Abrir no Drumsheet (editar e imprimir)" },
  it: { beat: "ritmo di batteria con spartito", fill: "fill di batteria con spartito", Beat: "Ritmo di batteria", Fill: "Fill di batteria", bar: n => n + (n === 1 ? " battuta" : " battute"),
    more: "Guarda lo spartito, ascolta ed esercitati gratis con il metronomo e il tempo graduale.", sheet: "Spartito", ds: "Apri in Drumsheet (modifica e stampa)" },
  pl: { beat: "rytm perkusyjny z nutami", fill: "przejście perkusyjne z nutami", Beat: "Rytm perkusyjny", Fill: "Przejście perkusyjne", bar: n => n + " " + form("pl", n, "takt", "takty", "taktów"),
    more: "Zobacz nuty, posłuchaj i ćwicz za darmo z metronomem i drabinką tempa.", sheet: "Nuty", ds: "Otwórz w Drumsheet (edycja i druk)" },
  ru: { beat: "барабанный ритм с нотами", fill: "барабанная сбивка с нотами", Beat: "Барабанный ритм", Fill: "Барабанная сбивка", bar: n => n + " " + form("ru", n, "такт", "такта", "тактов"),
    more: "Смотри ноты, слушай и занимайся бесплатно с метрономом и лесенкой темпа.", sheet: "Ноты", ds: "Открыть в Drumsheet (правка и печать)" },
  ar: { beat: "إيقاع درامز مع النوتة", fill: "فِل درامز مع النوتة", Beat: "إيقاع درامز", Fill: "فِل درامز", bar: n => n === 1 ? "مازورة واحدة" : n === 2 ? "مازورتان" : n + (n % 100 >= 3 && n % 100 <= 10 ? " مازورات" : " مازورة"),
    more: "شاهد النوتة واستمع وتمرّن مجانًا مع المترونوم وتدرّج السرعة.", sheet: "النوتة", ds: "افتح في Drumsheet (تعديل وطباعة)" },
  tr: { beat: "notalı davul ritmi", fill: "notalı davul atağı", Beat: "Davul ritmi", Fill: "Davul atağı", bar: bars("tr"),
    more: "Notaya bak, dinle, metronom ve tempo merdiveniyle ücretsiz çalış.", sheet: "Nota", ds: "Drumsheet’te aç (düzenle ve yazdır)" },
  id: { beat: "ketukan drum dengan partitur", fill: "fill drum dengan partitur", Beat: "Ketukan drum", Fill: "Fill drum", bar: bars("id"),
    more: "Lihat partiturnya, dengarkan, dan berlatihlah gratis dengan metronom dan tangga tempo.", sheet: "Partitur", ds: "Buka di Drumsheet (ubah dan cetak)" },
  uk: { beat: "барабанний ритм із нотами", fill: "барабанний філ із нотами", Beat: "Барабанний ритм", Fill: "Барабанний філ", bar: bars("uk"),
    more: "Переглянь ноти, послухай і займайся безкоштовно з метрономом і темповими сходами.", sheet: "Ноти", ds: "Відкрити в Drumsheet (редагувати й друкувати)" },
  ja: { beat: "楽譜付きドラムビート", fill: "楽譜付きドラムフィル", Beat: "ドラムビート", Fill: "ドラムフィル", bar: bars("ja"),
    more: "楽譜を見て、聴いて、メトロノームとテンポラダーで無料で練習できます。", sheet: "楽譜", ds: "Drumsheetで開く（編集と印刷）" },
  ko: { beat: "악보가 있는 드럼 비트", fill: "악보가 있는 드럼 필인", Beat: "드럼 비트", Fill: "드럼 필인", bar: bars("ko"),
    more: "악보를 보고, 듣고, 메트로놈과 템포 사다리로 무료로 연습하세요.", sheet: "악보", ds: "Drumsheet에서 열기(편집과 인쇄)" },
  zh: { beat: "带乐谱的鼓点", fill: "带乐谱的鼓加花", Beat: "鼓点", Fill: "鼓加花", bar: bars("zh"),
    more: "查看乐谱、试听，并用节拍器和速度阶梯免费练习。", sheet: "乐谱", ds: "在 Drumsheet 中打开（编辑和打印）" },
  sv: { beat: "trumbeat med noter", fill: "trumfill med noter", Beat: "Trumbeat", Fill: "Trumfill", bar: bars("sv"),
    more: "Se noterna, lyssna och öva gratis med metronom och tempotrappa.", sheet: "Noter", ds: "Öppna i Drumsheet (redigera och skriv ut)" },
  da: { beat: "trommebeat med noder", fill: "trommefill med noder", Beat: "Trommebeat", Fill: "Trommefill", bar: bars("da"),
    more: "Se noderne, lyt, og øv gratis med metronom og tempotrappe.", sheet: "Noder", ds: "Åbn i Drumsheet (rediger og print)" },
  no: { beat: "trommebeat med noter", fill: "trommefill med noter", Beat: "Trommebeat", Fill: "Trommefill", bar: bars("no"),
    more: "Se notene, lytt og øv gratis med metronom og tempotrapp.", sheet: "Noter", ds: "Åpne i Drumsheet (rediger og skriv ut)" },
  fi: { beat: "rumpukomppi nuotteineen", fill: "rumpufilli nuotteineen", Beat: "Rumpukomppi", Fill: "Rumpufilli", bar: bars("fi"),
    more: "Katso nuotit, kuuntele ja harjoittele ilmaiseksi metronomin ja tempoportaiden kanssa.", sheet: "Nuotit", ds: "Avaa Drumsheetissä (muokkaa ja tulosta)" },
  cs: { beat: "bicí rytmus s notami", fill: "bicí fill s notami", Beat: "Bicí rytmus", Fill: "Bicí fill", bar: bars("cs"),
    more: "Prohlédni si noty, poslechni si je a cvič zdarma s metronomem a tempovými schody.", sheet: "Noty", ds: "Otevřít v Drumsheetu (úpravy a tisk)" },
  ro: { beat: "ritm de tobe cu partitură", fill: "fill de tobe cu partitură", Beat: "Ritm de tobe", Fill: "Fill de tobe", bar: bars("ro"),
    more: "Vezi partitura, ascultă și exersează gratuit cu metronomul și scara de tempo.", sheet: "Partitură", ds: "Deschide în Drumsheet (editare și tipărire)" },
  hu: { beat: "dobritmus kottával", fill: "dobfill kottával", Beat: "Dobritmus", Fill: "Dobfill", bar: bars("hu"),
    more: "Nézd meg a kottát, hallgasd meg, és gyakorold ingyen metronómmal és tempólépcsővel.", sheet: "Kotta", ds: "Megnyitás a Drumsheetben (szerkesztés és nyomtatás)" },
  el: { beat: "ρυθμός ντραμς με παρτιτούρα", fill: "φιλ ντραμς με παρτιτούρα", Beat: "Ρυθμός ντραμς", Fill: "Φιλ ντραμς", bar: bars("el"),
    more: "Δες την παρτιτούρα, άκουσε και μελέτησε δωρεάν με μετρονόμο και κλίμακα τέμπο.", sheet: "Παρτιτούρα", ds: "Άνοιγμα στο Drumsheet (επεξεργασία και εκτύπωση)" }
};
// "4/4 · 2 bars · 90 bpm"
const grooveFacts = (l, q, bpm) => [grooveParam(q, "TimeSig") || "4/4", GROOVE_TXT[l].bar(+grooveParam(q, "Measures") || 1), (bpm || +grooveParam(q, "Tempo") || 80) + " bpm"].join(" · ");
// instruments in the order of the app's picker (Dutch names, translated by the app's dictionaries)
const INSTR = [["drums", "Drums"], ["guitar", "Gitaar"], ["bass", "Bas"], ["ukulele", "Ukulele"], ["piano", "Piano"], ["organ", "Orgel"], ["cello", "Cello"], ["voice", "Zang"]];
// a library item's kind, as the app's kicker says it (modules/*.js kicker; screens/library.js kindLabel)
const KIND = { groove: "Groove · drums", rudiment: "Rudiment · drums", polyritme: "Polyritme · drums", onafhankelijkheid: "Onafhankelijkheid · drums",
  lezen: "Lezen · drums", toonladder: "Toonladder", akkoorden: "Akkoorden", noten: "Noten op de hals" };
const LEVEL = { easy: "Makkelijk", medium: "Gemiddeld", hard: "Moeilijk" };
const kindOf = (l, x) => T(l, x.type === "routine" ? "Routine" : x.type === "theory" ? "Theorie" : KIND[x.kind] || x.kind || "");
const instrName = (l, k) => T(l, (INSTR.find(i => i[0] === k) || [k, k])[1]);

// ---- <head>: title, description, canonical, languages, link previews ----
function head(html, { lang, title, desc, path, alts, base }) {
  const url = ORIGIN + path;
  html = html.replace(/<html lang="[^"]*"/, '<html lang="' + lang + '"' + (RTL.includes(lang) ? ' dir="rtl"' : ""));
  html = html.replace(/<title>[^<]*<\/title>/, "<title>" + esc(title) + "</title>");
  // drop what this page sets itself, then add it again
  html = html.replace(/\s*<link rel="canonical"[^>]*>/g, "").replace(/\s*<link rel="alternate" hreflang[^>]*>/g, "")
    .replace(/\s*<meta name="description"[^>]*>/g, "").replace(/\s*<meta property="og:(title|description|url|locale|type|site_name|image|image:width|image:height|image:alt)"[^>]*>/g, "")
    .replace(/\s*<meta name="twitter:card"[^>]*>/g, "");
  if (base != null) html = /<base href=/.test(html) ? html.replace(/<base href="[^"]*">/, '<base href="' + base + '">') : html.replace(/<head>/, '<head>\n<base href="' + base + '">');
  const tags = [
    '<link rel="canonical" href="' + url + '">',
    ...alts.map(([l, p]) => '<link rel="alternate" hreflang="' + l + '" href="' + ORIGIN + p + '">'),
    alts.length > 1 ? '<link rel="alternate" hreflang="x-default" href="' + ORIGIN + alts[0][1] + '">' : "",
    '<meta name="description" content="' + esc(desc) + '">',
    '<meta property="og:type" content="website">', '<meta property="og:site_name" content="Practime">',
    '<meta property="og:title" content="' + esc(title) + '">', '<meta property="og:description" content="' + esc(desc) + '">',
    '<meta property="og:url" content="' + url + '">', '<meta property="og:locale" content="' + OG_LOCALE[lang] + '">',
    '<meta property="og:image" content="' + ORIGIN + '/img/og-image.jpg">', '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">',
    '<meta property="og:image:alt" content="Practime">', '<meta name="twitter:card" content="summary_large_image">',
    // the static text is for search engines and browsers without scripts: hidden as soon as scripts run
    '<style>html.js .prerender{display:none}</style><script>document.documentElement.classList.add("js")</script>',
    // a language page: the app in that language, unless the visitor chose one before
    lang !== "nl" ? '<script>try{var p=JSON.parse(localStorage.getItem("gitaar-prefs")||"{}");if(!p.lang){p.lang="' + lang + '";localStorage.setItem("gitaar-prefs",JSON.stringify(p))}}catch(e){}</script>' : ""
  ].filter(Boolean).join("\n");
  return html.replace(/<\/title>/, "</title>\n" + tags);
}
// fills <main id="app">…</main> with the static text (and the spinner the app shows while it starts)
const SPIN = '<p class="sub loading"><span class="spinner" aria-hidden="true"></span>…</p>';
const fillMain = (html, inner, start = SPIN) => html.replace(/<main id="app">[\s\S]*?<\/main>/,
  '<main id="app">' + start + '\n<div class="prerender">\n' + inner + "\n</div></main>");
const langNav = (l, pathOf, langs = LANGS) => '<p class="links prerender-langs">' + langs.map(x => x === l ? "<b>" + x.toUpperCase() + "</b>" : '<a href="' + pathOf(x) + '" hreflang="' + x + '">' + x.toUpperCase() + "</a>").join(" · ") + "</p>";

// ---- the start page per language ----
function homePages() {
  const src = read("index.html");
  const alts = LANGS.map(l => [l, pre(l)]);
  for (const l of LANGS) {
    const t = TXT[l];
    const instruments = INSTR.map(([k, nl]) => "<li>" + esc(T(l, nl)) + (BETA[k] ? ' <span class="beta-tag">' + esc(T(l, "beta")) + "</span>" : "") + "</li>").join("");
    const inner = [
      "<h1>" + esc(t.h1) + "</h1>", "<p>" + esc(t.lead) + "</p>",
      "<h2>" + esc(t.stuH) + "</h2>", "<p>" + esc(t.stu) + "</p>",
      "<h2>" + esc(t.teaH) + "</h2>", "<p>" + esc(t.tea) + ' <a href="' + pre(l) + 'leraren/">' + esc(t.teaLink) + "</a></p>",
      "<h2>" + esc(t.insH) + "</h2>", "<ul>" + instruments + "</ul>",
      '<p class="links"><a href="' + pre(l) + 'leraren/">' + esc(t.teaLink) + '</a> · <a href="' + pre(l) + 'scholen/">' + esc(t.schLink) + '</a> · <a href="' + pre(l) + 'library/">' + esc(t.lib) + '</a> · <a href="/privacy/#' + l + '">' + esc(t.privacy) + "</a></p>",
      langNav(l, pre)].join("\n");
    let html = head(src, { lang: l, title: t.title, desc: t.desc, path: pre(l), alts, base: l === "nl" ? null : "../" });
    // the opening screen of index.html (the logo) stays
    const boot = (src.match(/<div class="boot">[\s\S]*?<\/div>/) || [SPIN])[0].replace("Laden…", "…");
    html = html.replace(/<main id="app">[\s\S]*?<\/main>/, '<main id="app">' + boot + '</main>\n<section class="about intro" lang="' + l + '" data-notr>\n' + inner + "\n</section>");
    write(l === "nl" ? "index.html" : l + "/index.html", html);
  }
  pages.push({ alts });
}

// ---- the teacher and school pages per language (app/leraren/ and app/scholen/ have them all; each page keeps one) ----
const LERAREN_META = {
  nl: ["Practime voor leraren – huiswerk dat je leerlingen echt openen", "Zie vóór de les wat je leerlingen oefenden: dagen, afgevinkt huiswerk, opnames en vragen. Lesadministratie en Google Agenda erbij. Gratis tijdens de bèta."],
  en: ["Practime for teachers – homework your students actually open", "See before the lesson what your students practised: days, ticked-off homework, recordings and questions. Lesson bookkeeping and Google Calendar built in. Free during the beta."],
  fr: ["Practime pour les profs – des devoirs que tes élèves ouvrent vraiment", "Vois avant le cours ce que tes élèves ont travaillé : jours, devoirs cochés, enregistrements et questions. Gestion des cours et Google Agenda intégrés. Gratuit pendant la bêta."],
  es: ["Practime para profes – deberes que tus alumnos de verdad abren", "Mira antes de la clase qué practicaron tus alumnos: días, deberes marcados, grabaciones y preguntas. Administración de clases y Google Calendar incluidos. Gratis durante la beta."],
  de: ["Practime für Lehrkräfte – Hausaufgaben, die deine Schüler wirklich öffnen", "Sieh vor der Stunde, was deine Schüler geübt haben: Tage, abgehakte Hausaufgaben, Aufnahmen und Fragen. Unterrichtsverwaltung und Google Kalender inklusive. Kostenlos während der Beta."],
  pt: ["Practime para professores – lição de casa que seus alunos abrem de verdade", "Veja antes da aula o que seus alunos praticaram: dias, lição marcada, gravações e perguntas. Com administração de aulas e Google Agenda. Grátis durante o beta."],
  it: ["Practime per insegnanti – compiti che i tuoi allievi aprono davvero", "Vedi prima della lezione che cosa hanno studiato i tuoi allievi: giorni, compiti spuntati, registrazioni e domande. Con gestione delle lezioni e Google Calendar. Gratis durante la beta."],
  pl: ["Practime dla nauczycieli – zadania, które uczniowie naprawdę otwierają", "Jeszcze przed lekcją zobacz, co ćwiczyli uczniowie: dni, odhaczone zadania, nagrania i pytania. Z rozliczaniem lekcji i Kalendarzem Google. Za darmo w okresie beta."],
  ru: ["Practime для преподавателей – задания, которые ученики действительно открывают", "Ещё до урока видно, чем занимались ученики: дни, отметки, записи и вопросы. С учётом уроков и Google Календарём. Бесплатно на время беты."],
  ar: ["Practime للمعلّمين – واجبات يفتحها طلابك فعلًا", "اعرف قبل الدرس ما الذي تمرّن عليه طلابك: الأيام والواجبات المنجزة والتسجيلات والأسئلة. مع إدارة الدروس وتقويم Google. مجاني خلال المرحلة التجريبية."],
  tr: ["Öğretmenler için Practime – öğrencilerin gerçekten açtığı ödevler", "Öğrencilerinin ne çalıştığını dersten önce gör: günler, işaretlenen ödevler, kayıtlar ve sorular. Ders kayıtları ve Google Takvim ile. Beta süresince ücretsiz."],
  id: ["Practime untuk guru – PR yang benar-benar dibuka murid", "Lihat sebelum les apa yang dilatih muridmu: hari, PR yang dicentang, rekaman, dan pertanyaan. Dengan pembukuan les dan Google Kalender. Gratis selama beta."],
  uk: ["Practime для викладачів – завдання, які учні справді відкривають", "Ще до уроку видно, що вчили учні: дні, позначені завдання, записи й запитання. З обліком уроків і Google Календарем. Безкоштовно під час бета-версії."],
  ja: ["先生のためのPractime – 生徒が本当に開く宿題", "生徒が何を練習したかをレッスン前に確認：練習日、チェック済みの宿題、録音、質問。レッスンの帳簿とGoogleカレンダーにも対応。ベータ期間中は無料。"],
  ko: ["선생님을 위한 Practime – 학생이 정말로 여는 숙제", "학생이 무엇을 연습했는지 레슨 전에 확인하세요: 연습한 날, 체크한 숙제, 녹음, 질문. 레슨 장부와 Google 캘린더 포함. 베타 기간 무료."],
  zh: ["Practime 教师版 – 学生真正会打开的作业", "课前就能看到学生练了什么：日期、勾选的作业、录音和问题。附课时账目和 Google 日历。测试期间免费。"],
  sv: ["Practime för lärare – läxor som eleverna faktiskt öppnar", "Se före lektionen vad eleverna har övat: dagar, avbockade läxor, inspelningar och frågor. Med lektionsadministration och Google Kalender. Gratis under betan."],
  da: ["Practime for lærere – lektier, som eleverne faktisk åbner", "Se før timen, hvad eleverne har øvet: dage, afhakkede lektier, optagelser og spørgsmål. Med undervisningsadministration og Google Kalender. Gratis under betaen."],
  no: ["Practime for lærere – lekser som elevene faktisk åpner", "Se før timen hva elevene har øvd på: dager, avhakede lekser, opptak og spørsmål. Med timeadministrasjon og Google Kalender. Gratis i betaperioden."],
  fi: ["Practime opettajille – läksyjä, jotka oppilaat oikeasti avaavat", "Näe ennen tuntia, mitä oppilaasi ovat harjoitelleet: päivät, kuitatut läksyt, äänitteet ja kysymykset. Mukana tuntien hallinta ja Google-kalenteri. Ilmainen betavaiheen ajan."],
  cs: ["Practime pro učitele – úkoly, které si žáci opravdu otevřou", "Ještě před hodinou vidíš, co žáci cvičili: dny, odškrtnuté úkoly, nahrávky a otázky. S evidencí hodin a Kalendářem Google. Během betaverze zdarma."],
  ro: ["Practime pentru profesori – teme pe care elevii chiar le deschid", "Vezi înainte de lecție ce au exersat elevii: zile, teme bifate, înregistrări și întrebări. Cu evidența lecțiilor și Google Calendar. Gratuit în perioada beta."],
  hu: ["Practime tanároknak – házi feladat, amelyet a tanulók tényleg megnyitnak", "Már az óra előtt látod, mit gyakoroltak a tanulóid: napok, kipipált feladatok, felvételek és kérdések. Órakönyveléssel és Google Naptárral. A béta alatt ingyenes."],
  el: ["Practime για δασκάλους – δουλειά που οι μαθητές ανοίγουν πραγματικά", "Δες πριν από το μάθημα τι μελέτησαν οι μαθητές σου: μέρες, τσεκαρισμένη δουλειά, ηχογραφήσεις και ερωτήσεις. Με λογιστικά μαθημάτων και Ημερολόγιο Google. Δωρεάν στη διάρκεια της beta."]
};
const SCHOLEN_META = {
  nl: ["Practime voor muziekscholen – één oefenapp voor al je leraren en leerlingen", "Huiswerk in de app, oefenen met metronoom en tempo-ladder, en leraren zien vóór de les wat er geoefend werd. Gratis voor leerlingen, gratis tijdens de bèta."],
  en: ["Practime for music schools – one practice app for all your teachers and students", "Homework in the app, practice with the metronome and tempo ladder, and teachers see what was practised before the lesson. Free for students, free during the beta."],
  fr: ["Practime pour les écoles de musique – une app d'entraînement pour tous vos profs et élèves", "Les devoirs dans l'app, l'entraînement avec métronome et échelle de tempo, et les profs voient avant le cours ce qui a été travaillé. Gratuit pour les élèves, gratuit pendant la bêta."],
  es: ["Practime para escuelas de música – una app de práctica para todos vuestros profes y alumnos", "Deberes en la app, práctica con metrónomo y escalera de tempo, y los profes ven antes de la clase qué se practicó. Gratis para alumnos, gratis durante la beta."],
  de: ["Practime für Musikschulen – eine Übe-App für alle Ihre Lehrkräfte und Schüler", "Hausaufgaben in der App, Üben mit Metronom und Tempoleiter, und Lehrkräfte sehen vor der Stunde, was geübt wurde. Kostenlos für Schüler, kostenlos während der Beta."],
  pt: ["Practime para escolas de música – um só app de prática para todos os seus professores e alunos", "Lição de casa no app, prática com metrônomo e andamento gradual, e os professores veem antes da aula o que foi praticado. Grátis para alunos, grátis durante o beta."],
  it: ["Practime per le scuole di musica – un'unica app per tutti i vostri insegnanti e allievi", "Compiti nell'app, studio con metronomo e tempo graduale, e gli insegnanti vedono prima della lezione che cosa è stato studiato. Gratis per gli allievi, gratis durante la beta."],
  pl: ["Practime dla szkół muzycznych – jedna aplikacja dla wszystkich nauczycieli i uczniów", "Zadania w aplikacji, ćwiczenie z metronomem i drabinką tempa, a nauczyciel przed lekcją widzi, co było ćwiczone. Za darmo dla uczniów i w okresie beta."],
  ru: ["Practime для музыкальных школ – одно приложение для всех преподавателей и учеников", "Задания в приложении, занятия с метрономом и лесенкой темпа, а преподаватель до урока видит, что сделано. Для учеников бесплатно, на время беты бесплатно для всех."],
  ar: ["Practime لمدارس الموسيقى – تطبيق واحد لجميع معلّميكم وطلابكم", "الواجبات في التطبيق، والتمرّن مع المترونوم وتدرّج السرعة، والمعلّم يرى قبل الدرس ما الذي جرى التمرّن عليه. مجاني للطلاب ومجاني خلال المرحلة التجريبية."],
  tr: ["Müzik okulları için Practime – tüm öğretmen ve öğrenciler için tek uygulama", "Ödev uygulamada, çalışma metronom ve tempo merdiveniyle; öğretmen neyin çalışıldığını dersten önce görür. Öğrencilere ücretsiz, beta süresince herkese ücretsiz."],
  id: ["Practime untuk sekolah musik – satu aplikasi untuk semua guru dan murid", "PR di aplikasi, latihan dengan metronom dan tangga tempo, dan guru melihat apa yang dilatih sebelum les. Gratis untuk murid, gratis selama beta."],
  uk: ["Practime для музичних шкіл – один застосунок для всіх викладачів та учнів", "Завдання в застосунку, заняття з метрономом і темповими сходами, а викладач ще до уроку бачить, що зроблено. Для учнів безкоштовно, під час бета-версії — для всіх."],
  ja: ["音楽教室のためのPractime – すべての先生と生徒に一つの練習アプリ", "宿題はアプリの中に。メトロノームとテンポラダーで練習し、先生はレッスン前に内容を確認できます。生徒は無料、ベータ期間中は全員無料。"],
  ko: ["음악 학원을 위한 Practime – 모든 선생님과 학생을 위한 하나의 연습 앱", "숙제는 앱에, 연습은 메트로놈과 템포 사다리로. 선생님은 레슨 전에 무엇을 연습했는지 봅니다. 학생은 무료, 베타 기간에는 모두 무료."],
  zh: ["Practime 音乐学校版 – 全校师生共用一个练习应用", "作业在应用里，用节拍器和速度阶梯练习，老师课前就能看到练了什么。学生免费，测试期间全部免费。"],
  sv: ["Practime för musikskolor – en övningsapp för alla lärare och elever", "Läxor i appen, övning med metronom och tempotrappa, och läraren ser före lektionen vad som har övats. Gratis för elever, gratis under betan."],
  da: ["Practime for musikskoler – én øveapp til alle lærere og elever", "Lektier i appen, øvning med metronom og tempotrappe, og læreren ser før timen, hvad der er øvet. Gratis for elever, gratis under betaen."],
  no: ["Practime for musikkskoler – én øveapp for alle lærere og elever", "Lekser i appen, øving med metronom og tempotrapp, og læreren ser før timen hva som er øvd på. Gratis for elever, gratis i betaperioden."],
  fi: ["Practime musiikkikouluille – yksi harjoittelusovellus kaikille opettajille ja oppilaille", "Läksyt sovelluksessa, harjoittelua metronomin ja tempoportaiden kanssa, ja opettaja näkee ennen tuntia, mitä on harjoiteltu. Ilmainen oppilaille, ilmainen betavaiheen ajan."],
  cs: ["Practime pro hudební školy – jedna aplikace pro všechny učitele a žáky", "Úkoly v aplikaci, cvičení s metronomem a tempovými schody a učitel před hodinou vidí, co se cvičilo. Pro žáky zdarma, během betaverze zdarma pro všechny."],
  ro: ["Practime pentru școli de muzică – o singură aplicație pentru toți profesorii și elevii", "Teme în aplicație, exersat cu metronomul și scara de tempo, iar profesorul vede înainte de lecție ce s-a exersat. Gratuit pentru elevi, gratuit în perioada beta."],
  hu: ["Practime zeneiskoláknak – egy gyakorlóapp minden tanárnak és tanulónak", "Házi feladat az appban, gyakorlás metronómmal és tempólépcsővel, a tanár pedig már az óra előtt látja, mit gyakoroltak. Tanulóknak ingyenes, a béta alatt mindenkinek."],
  el: ["Practime για μουσικές σχολές – μία εφαρμογή για όλους τους δασκάλους και μαθητές", "Δουλειά για το σπίτι στην εφαρμογή, μελέτη με μετρονόμο και κλίμακα τέμπο, και ο δάσκαλος βλέπει πριν από το μάθημα τι μελετήθηκε. Δωρεάν για μαθητές, δωρεάν στη διάρκεια της beta."]
};
// one page per language from a page with all languages (app/leraren/, app/scholen/): dir is its folder, META its titles
function langPages(dir, META) {
  const src = read(dir + "/index.html");
  const alts = LANGS.map(l => [l, pre(l) + dir + "/"]);
  for (const l of LANGS) {
    let html = head(src, { lang: l, title: META[l][0], desc: META[l][1], path: pre(l) + dir + "/", alts, base: l === "nl" ? "../" : "../../" });
    // only this language's section
    html = html.replace(/<!-- =+ [^=]+ =+ -->\n?/g, "").replace(/<section data-l="(\w+)"[\s\S]*?<\/section>\n?/g, (m, x) => x === l ? m : "");
    html = html.replace(/<html lang="(\w+)"/, '<html lang="$1" data-lang="' + l + '"').replace('href="./">← Practime', () => 'href="' + pre(l) + '">← Practime');
    // the language buttons become links to the other pages; the app's start page and sign-up in this language
    html = html.replace(/<button type="button" data-set="(\w+)">([^<]*)<\/button>/g, (m, x, name) =>
      '<a class="btn' + (x === l ? " on" : "") + '" href="' + pre(x) + dir + '/" hreflang="' + x + '">' + name + "</a>");
    html = html.replace(/<span class="now">[^<]*<\/span>/, '<span class="now">' + APP_LANGS[l] + "</span>");
    html = html.replace(/href="\.\/\?rol=leraar"/g, 'href="' + pre(l) + '?rol=leraar"').replace(/href="\.\/"/g, 'href="' + pre(l) + '"');
    // links between the teacher and the school page (leraren/#en, scholen/#en): to that page in this language
    html = html.replace(/href="(leraren|scholen)\/(#\w+)?"/g, (m, p) => 'href="' + pre(l) + p + '/"');
    // beta labels on the instruments (<span data-ins="bass">…</span> in the source)
    html = html.replace(/<span data-ins="(\w+)">([^<]*)<\/span>/g, (m, k, name) => name + (BETA[k] ? ' <span class="beta-tag">' + esc(T(l, "beta")) + "</span>" : ""));
    // the page's own script switched languages with #nl/#en…: here, an old link /leraren/#en goes to /en/leraren/
    html = html.replace(/<script>\n\(function \(\) \{\n  var L =[\s\S]*?<\/script>/, l === "nl"
      ? '<script>(function(){var h=(location.hash||"").slice(1);if(/^(' + LANGS.slice(1).join("|") + ')$/.test(h))location.replace("/"+h+"/' + dir + '/");})();</script>' : "");
    html = html.replace(/\.langs button\.on/g, ".langs .btn.on");
    write(l === "nl" ? dir + "/index.html" : l + "/" + dir + "/index.html", html);
  }
  pages.push({ alts });
}

// ---- the public library ----
function fromFs(v) {   // Firestore REST values → plain values
  if (!v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return +v.integerValue;
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return Date.parse(v.timestampValue);
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(fromFs);
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromFs(x)]));
  return null;
}
async function libraryItems() {
  const cfg = read("firebase-config.js"), key = (cfg.match(/apiKey: "([^"]+)"/) || [])[1], project = (cfg.match(/projectId: "([^"]+)"/) || [])[1];
  const base = "https://firestore.googleapis.com/v1/projects/" + project + "/databases/(default)/documents";
  const open = await fetch(base + "/libraryConfig/main?key=" + key, { signal: AbortSignal.timeout(20000) }).then(r => r.ok ? r.json() : null);
  if (!open || !fromFs((open.fields || {}).open)) { console.log("library: not open, no item pages"); return []; }
  const r = await fetch(base + ":runQuery?key=" + key, { signal: AbortSignal.timeout(20000), method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "library" }], where: { fieldFilter: { field: { fieldPath: "hidden" }, op: "EQUAL", value: { booleanValue: false } } } } }) });
  if (!r.ok) throw new Error("library query: " + r.status);
  return (await r.json()).filter(x => x.document).map(x => Object.assign({ id: x.document.name.split("/").pop() }, fromFs({ mapValue: x.document })))
    .filter(x => /^[\w-]+$/.test(x.id) && x.kind !== "riff");   // riffs: only in the app, and only for the owner for now
}
// an item's words in a language: its translation (i18n.<lang>, see screens/library.js), else as written
const words = (x, l) => Object.assign({ title: x.title, desc: x.desc || "" }, ((x.i18n || {})[l]) || {});
const score = x => (x.helped || 0) - (x.down || 0);
const sortBest = (a, b) => (b.shelf === "proven") - (a.shelf === "proven") || score(b) - score(a) || (b.created || 0) - (a.created || 0);

function libraryPages(items) {
  const src = read("library/index.html");
  const alts = LANGS.map(l => [l, pre(l) + "library/"]);
  for (const l of LANGS) {
    const t = TXT[l];
    const list = items.slice().sort(sortBest).map(x => { const w = words(x, l);
      return '<li><a href="' + pre(hasPage(x, l) ? l : "nl") + "library/" + x.id + '/">' + esc(w.title) + "</a> · " + esc(kindOf(l, x)) + (x.type === "item" ? "" : " · " + esc(instrName(l, x.instrument))) +
        " · " + esc(T(l, LEVEL[x.level] || "Gemiddeld")) + (x.shelf === "proven" ? " · <b>" + esc(t.proven) + "</b>" : "") + (w.desc ? "<br>" + esc(w.desc) : "") + "</li>"; }).join("\n");
    const inner = ["<h1>" + esc(t.libH1) + "</h1>", "<p>" + esc(t.libLead) + "</p>", list ? "<ul>" + list + "</ul>" : "<p>" + esc(t.empty) + "</p>",
      '<p class="links"><a href="' + pre(l) + '">' + esc(t.open) + '</a> · <a href="' + pre(l) + 'leraren/">' + esc(t.teaLink) + "</a></p>", langNav(l, x => pre(x) + "library/")].join("\n");
    let html = head(src, { lang: l, title: t.libTitle, desc: t.libDesc, path: pre(l) + "library/", alts, base: l === "nl" ? "../" : "../../" });
    write(l === "nl" ? "library/index.html" : l + "/library/index.html", fillMain(html, inner));
  }
  pages.push({ alts });
  let drawn = 0, itemPages = 0;
  for (const x of items) {
    const langs = LANGS.filter(l => hasPage(x, l));
    // (not translated: we don't know in which language it was written, so the page doesn't claim one)
    const ialts = langs.map(l => [langs.length > 1 ? l : "x-default", pre(l) + "library/" + x.id + "/"]);
    const q = x.type === "item" && x.item && x.item.groove ? String(x.item.groove).replace(/^\?/, "") : null;
    const pic = q && drawGroove ? drawGroove(q) : null;
    if (pic) { write("library/" + x.id + "/groove.svg", pic.svg); drawn++; }
    for (const l of langs) {
      const t = TXT[l], w = words(x, l), kind = kindOf(l, x), g = GROOVE_TXT[l];
      const level = T(l, LEVEL[x.level] || "Gemiddeld");
      const facts = q ? grooveFacts(l, q, x.item.bpm) : "";
      const steps = x.type === "routine" && x.routine && (x.routine.steps || []).length ? "<h2>" + esc(t.steps) + "</h2><ol>" + x.routine.steps.map(s =>
        "<li>" + esc(s.label || (s.item && (KIND[s.item.kind] ? T(l, KIND[s.item.kind]) : s.item.kind)) || "") + " · " + (s.min || 0) + " " + esc(t.min) + "</li>").join("") + "</ol>" : "";
      const theory = x.type === "theory" && x.theory && x.theory.text ? x.theory.text.split(/\n\n+/).map(p => "<p>" + esc(p) + "</p>").join("\n") : "";
      const inner = [
        '<p><a href="' + pre(l) + 'library/">' + esc(t.back) + "</a></p>",
        '<p class="kicker">' + esc(kind) + (x.type === "item" ? "" : " · " + esc(instrName(l, x.instrument))) + "</p>",
        "<h1>" + esc(w.title) + "</h1>",
        "<p>" + esc(T(l, LEVEL[x.level] || "Gemiddeld")) + (x.shelf === "proven" ? " · <b>" + esc(t.proven) + "</b>" : "") + (x.author ? " · " + esc(t.by) + " " + esc(x.author) : "") + "</p>",
        q ? "<p>" + esc(facts) + "</p>" : "",
        pic ? '<figure><img src="/library/' + x.id + '/groove.svg" width="' + pic.w + '" height="' + pic.h + '" style="max-width:100%;height:auto" alt="' +
          esc(g.sheet + ": " + w.title + " (" + facts + ")") + '"><figcaption>' + esc(g.sheet + ": " + w.title) + "</figcaption></figure>" : "",
        w.desc ? "<p>" + esc(w.desc) + "</p>" : "", theory, steps,
        (x.tags || []).length ? "<p>" + x.tags.map(g => "#" + esc(g)).join(" ") + "</p>" : "",
        '<p><a class="btn primary" href="' + pre(l) + "#/bibliotheek/" + encodeURIComponent(x.id) + '">' + esc(t.add) + "</a>" +
          (q ? ' · <a href="https://drumsheet.app/?' + esc(q) + '">' + esc(g.ds) + "</a>" : "") + "</p>",
        langs.length > 1 ? langNav(l, y => pre(y) + "library/" + x.id + "/", langs) : ""].filter(Boolean).join("\n");
      // a groove: "Rock beat – drum beat with sheet music | Practime", "Drum beat in 4/4 · 2 bars · 90 bpm, easy. See the …"
      const title = q ? w.title + " – " + (isFill(x) ? g.fill : g.beat) + " | Practime" : w.title + " – Practime";
      const desc = q ? (isFill(x) ? g.Fill : g.Beat) + ": " + facts + " · " + level + ". " + g.more + (w.desc ? " " + w.desc : "") : t.itemDesc(w.title, kind);
      let html = head(src, { lang: l, title, desc: desc.length > 300 ? desc.slice(0, 297) + "…" : desc, path: pre(l) + "library/" + x.id + "/", alts: ialts, base: l === "nl" ? "../../" : "../../../" });
      write((l === "nl" ? "" : l + "/") + "library/" + x.id + "/index.html", fillMain(html, inner));
    }
    pages.push({ alts: ialts });
    itemPages += langs.length;
  }
  if (items.length) console.log("notation: " + drawn + " grooves drawn");
  return itemPages;
}

// ---- sitemap.xml (each page with its languages) ----
function sitemap() {
  pages.push({ alts: [["nl", "/privacy/"]] });
  const urls = pages.flatMap(({ alts }) => alts.map(([, p]) => "  <url><loc>" + ORIGIN + p + "</loc>" +
    (alts.length > 1 ? alts.map(([l, q]) => '<xhtml:link rel="alternate" hreflang="' + l + '" href="' + ORIGIN + q + '"/>').join("") +
      '<xhtml:link rel="alternate" hreflang="x-default" href="' + ORIGIN + alts[0][1] + '"/>' : "") + "</url>"));
  write("sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' + urls.join("\n") + "\n</urlset>\n");
  return urls.length;
}

homePages();
langPages("leraren", LERAREN_META);
langPages("scholen", SCHOLEN_META);
let items = [];
try { items = await libraryItems(); } catch (e) { console.warn("library items not read (" + e.message + "): no item pages this time"); }
const itemPages = libraryPages(items);
console.log("pages: " + LANGS.length + " start pages, " + LANGS.length + " teacher pages, " + LANGS.length + " school pages, " + LANGS.length + " library pages, " + itemPages + " pages for " + items.length + " items; sitemap: " + sitemap() + " addresses");
// the app code borrowed above leaves timers behind that would keep Node running (and the deploy waiting) forever
process.exit(0);
