// Static pages for search engines and link previews, written at build time (.github/workflows/pages.yml) into the
// site folder after app/ is copied there. Without JavaScript every page of the app shows only "Laden…"; these pages
// carry the real text, per language, with their own <title>, description, og: tags and hreflang links:
//   /            /en/            /fr/  /es/  /de/  /pt/  /it/  /pl/  /ru/  /ar/   the app's start page + what Practime is
//   /leraren/    /en/leraren/    …                                                for teachers (from app/leraren/index.html)
//   /scholen/    /en/scholen/    …                                                for music schools (from app/scholen/index.html)
//   /library/    /en/library/    …                                                the public exercise library
//   /library/<id>/  /en/library/<id>/  …                                          each public library item
//   /sitemap.xml                                                                  all of the above, with their languages
// Every page is still the app (or the public library): the script starts as always and replaces the static text, which
// is hidden as soon as scripts run (html.js .prerender), so a visitor sees the app and a search engine sees the text.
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

const SITE = process.argv[2] || "_site";
const ORIGIN = "https://practime.app";
const LANGS = ["nl", "en", "fr", "es", "de", "pt", "it", "pl", "ru", "ar"];
const RTL = ["ar"];
const pre = l => l === "nl" ? "/" : "/" + l + "/";           // a language's root path
const OG_LOCALE = { nl: "nl_BE", en: "en_GB", fr: "fr_BE", es: "es_ES", de: "de_DE", pt: "pt_BR", it: "it_IT", pl: "pl_PL", ru: "ru_RU", ar: "ar_AR" };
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
const { tr, loadLang } = await import(APP + "core/i18n.js");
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
    itemDesc: (t, k) => t + ": " + k + " في مكتبة تمارين Practime. تمرّن مجانًا مع المترونوم وتدرّج السرعة." }
};
// a drum groove's page: what people search for
const form = (l, n, one, few, many) => ({ one, few }[new Intl.PluralRules(l).select(n)] || many);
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
    more: "شاهد النوتة واستمع وتمرّن مجانًا مع المترونوم وتدرّج السرعة.", sheet: "النوتة", ds: "افتح في Drumsheet (تعديل وطباعة)" }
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
const langNav = (l, pathOf) => '<p class="links prerender-langs">' + LANGS.map(x => x === l ? "<b>" + x.toUpperCase() + "</b>" : '<a href="' + pathOf(x) + '" hreflang="' + x + '">' + x.toUpperCase() + "</a>").join(" · ") + "</p>";

// ---- the start page per language ----
function homePages() {
  const src = read("index.html");
  const alts = LANGS.map(l => [l, pre(l)]);
  for (const l of LANGS) {
    const t = TXT[l];
    const instruments = INSTR.map(([k, nl]) => "<li>" + esc(T(l, nl)) + (BETA[k] ? ' <span class="beta-tag">' + esc(T(l, "beta")) + "</span>" : "") + "</li>").join("");
    const inner = [
      "<h1>" + esc(t.h1) + "</h1>", "<p>" + esc(t.lead) + "</p>",
      '<p><a class="btn primary" href="' + pre(l) + '">' + esc(t.open) + "</a></p>",
      "<h2>" + esc(t.stuH) + "</h2>", "<p>" + esc(t.stu) + "</p>",
      "<h2>" + esc(t.teaH) + "</h2>", "<p>" + esc(t.tea) + ' <a href="' + pre(l) + 'leraren/">' + esc(t.teaLink) + "</a></p>",
      "<h2>" + esc(t.insH) + "</h2>", "<ul>" + instruments + "</ul>",
      '<p class="links"><a href="' + pre(l) + 'leraren/">' + esc(t.teaLink) + '</a> · <a href="' + pre(l) + 'scholen/">' + esc(t.schLink) + '</a> · <a href="' + pre(l) + 'library/">' + esc(t.lib) + '</a> · <a href="/privacy/#' + l + '">' + esc(t.privacy) + "</a></p>",
      langNav(l, pre)].join("\n");
    let html = head(src, { lang: l, title: t.title, desc: t.desc, path: pre(l), alts, base: l === "nl" ? null : "../" });
    // the opening screen of index.html (the logo) stays
    const boot = (src.match(/<div class="boot">[\s\S]*?<\/div>/) || [SPIN])[0].replace("Laden…", "…");
    html = fillMain(html.replace(/<noscript>[\s\S]*?<\/noscript>/, ""), inner, boot);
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
  ar: ["Practime للمعلّمين – واجبات يفتحها طلابك فعلًا", "اعرف قبل الدرس ما الذي تمرّن عليه طلابك: الأيام والواجبات المنجزة والتسجيلات والأسئلة. مع إدارة الدروس وتقويم Google. مجاني خلال المرحلة التجريبية."]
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
  ar: ["Practime لمدارس الموسيقى – تطبيق واحد لجميع معلّميكم وطلابكم", "الواجبات في التطبيق، والتمرّن مع المترونوم وتدرّج السرعة، والمعلّم يرى قبل الدرس ما الذي جرى التمرّن عليه. مجاني للطلاب ومجاني خلال المرحلة التجريبية."]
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
    .filter(x => /^[\w-]+$/.test(x.id));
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
      return '<li><a href="' + pre(l) + "library/" + x.id + '/">' + esc(w.title) + "</a> · " + esc(kindOf(l, x)) + (x.type === "item" ? "" : " · " + esc(instrName(l, x.instrument))) +
        " · " + esc(T(l, LEVEL[x.level] || "Gemiddeld")) + (x.shelf === "proven" ? " · <b>" + esc(t.proven) + "</b>" : "") + (w.desc ? "<br>" + esc(w.desc) : "") + "</li>"; }).join("\n");
    const inner = ["<h1>" + esc(t.libH1) + "</h1>", "<p>" + esc(t.libLead) + "</p>", list ? "<ul>" + list + "</ul>" : "<p>" + esc(t.empty) + "</p>",
      '<p class="links"><a href="' + pre(l) + '">' + esc(t.open) + '</a> · <a href="' + pre(l) + 'leraren/">' + esc(t.teaLink) + "</a></p>", langNav(l, x => pre(x) + "library/")].join("\n");
    let html = head(src, { lang: l, title: t.libTitle, desc: t.libDesc, path: pre(l) + "library/", alts, base: l === "nl" ? "../" : "../../" });
    write(l === "nl" ? "library/index.html" : l + "/library/index.html", fillMain(html, inner));
  }
  pages.push({ alts });
  let drawn = 0;
  for (const x of items) {
    const ialts = LANGS.map(l => [l, pre(l) + "library/" + x.id + "/"]);
    const q = x.type === "item" && x.item && x.item.groove ? String(x.item.groove).replace(/^\?/, "") : null;
    const pic = q && drawGroove ? drawGroove(q) : null;
    if (pic) { write("library/" + x.id + "/groove.svg", pic.svg); drawn++; }
    for (const l of LANGS) {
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
        langNav(l, y => pre(y) + "library/" + x.id + "/")].filter(Boolean).join("\n");
      // a groove: "Rock beat – drum beat with sheet music | Practime", "Drum beat in 4/4 · 2 bars · 90 bpm, easy. See the …"
      const title = q ? w.title + " – " + (isFill(x) ? g.fill : g.beat) + " | Practime" : w.title + " – Practime";
      const desc = q ? (isFill(x) ? g.Fill : g.Beat) + ": " + facts + " · " + level + ". " + g.more + (w.desc ? " " + w.desc : "") : t.itemDesc(w.title, kind);
      let html = head(src, { lang: l, title, desc: desc.length > 300 ? desc.slice(0, 297) + "…" : desc, path: pre(l) + "library/" + x.id + "/", alts: ialts, base: l === "nl" ? "../../" : "../../../" });
      write((l === "nl" ? "" : l + "/") + "library/" + x.id + "/index.html", fillMain(html, inner));
    }
    pages.push({ alts: ialts });
  }
  if (items.length) console.log("notation: " + drawn + " grooves drawn");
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
libraryPages(items);
console.log("pages: " + LANGS.length + " start pages, " + LANGS.length + " teacher pages, " + LANGS.length + " school pages, " + LANGS.length + " library pages, " + items.length * LANGS.length + " item pages; sitemap: " + sitemap() + " addresses");
// the app code borrowed above leaves timers behind that would keep Node running (and the deploy waiting) forever
process.exit(0);
