import { store } from "./store.js";

// ================= bookkeeping: lessons and payments per student (teacher only) =================
// Like the old Drumhof teacher page. Only the teacher can read or write it (firestore.rules); the student never sees it.
//   students/<sid>/teacher/info   {price, duration, opening}   rate per lesson, lesson length, opening balance
//   students/<sid>/ledger/<id>    {date, duration, price, paid, method, note, hw}   a lesson (price > 0) and/or a payment;
//                                 id "hw-<homework id>" when it was logged with that homework
// Balance = opening + everything paid − every lesson price. Positive = credit (tegoed), negative = they owe you.
const DURATIONS = [30, 45, 60, 90, 120];
const METHODS = ["Cash", "Overschrijving", "Payconiq", "Andere"];
const num = v => { const n = parseFloat(String(v ?? "").replace(",", ".")); return isFinite(n) ? n : 0; };
const eur = n => "€" + (Math.round(n * 100) / 100).toLocaleString("nl-BE", { minimumFractionDigits: Number.isInteger(Math.round(n * 100) / 100) ? 0 : 2, maximumFractionDigits: 2 });
const balance = e => num((e.money || {}).opening) + (e.ledger || []).reduce((t, x) => t + num(x.paid) - num(x.price), 0);
const balanceText = b => Math.abs(b) < 0.005 ? "€0" : b > 0 ? "+" + eur(b) : "−" + eur(-b);

const ref = (...p) => store.F.doc(store.db, ...p);
const col = (...p) => store.F.collection(store.db, ...p);
// e.money = {price, duration, opening} (or null when the rules don't allow it yet), e.ledger = entries, newest first
async function loadMoney(e) {
  try {
    const [info, q] = await Promise.all([store.F.getDoc(ref("students", e.id, "teacher", "info")), store.F.getDocs(col("students", e.id, "ledger"))]);
    e.money = info.exists() ? info.data() : {};
    e.ledger = q.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.id.localeCompare(a.id));
  } catch (err) { e.money = null; e.ledger = []; if (err.code !== "permission-denied") console.warn("boekhouding:", err); }
  return e;
}
async function saveRate(e, money) {
  await store.F.setDoc(ref("students", e.id, "teacher", "info"), money, { merge: true });
  e.money = Object.assign({}, e.money, money);
}
async function saveEntry(e, id, data) {
  const clean = Object.fromEntries(Object.entries(Object.assign({}, data, { updated: Date.now() })).filter(([, v]) => v !== undefined));
  if (id) await store.F.setDoc(ref("students", e.id, "ledger", id), clean);
  else id = (await store.F.addDoc(col("students", e.id, "ledger"), clean)).id;
  return id;
}
async function deleteEntry(e, id) { await store.F.deleteDoc(ref("students", e.id, "ledger", id)); }
async function deleteMoney(e) {
  await Promise.all((e.ledger || []).map(x => store.F.deleteDoc(ref("students", e.id, "ledger", x.id))).concat(
    store.F.deleteDoc(ref("students", e.id, "teacher", "info")).catch(() => {})));
}

// all students together: what is still owed, credit, received this month / this school year (from 1 September)
function totals(list) {
  const now = new Date(), ym = now.toISOString().slice(0, 7);
  const sy = (now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1) + "-09-01";
  const t = { owed: 0, nOwe: 0, credit: 0, paidMonth: 0, lessonsMonth: 0, paidYear: 0 };
  list.forEach(e => {
    if (!e.money) return;
    const b = balance(e);
    if (b < -0.005) { t.owed -= b; t.nOwe++; } else if (b > 0.005) t.credit += b;
    (e.ledger || []).forEach(x => {
      if ((x.date || "").startsWith(ym)) { t.paidMonth += num(x.paid); if (num(x.price) > 0) t.lessonsMonth++; }
      if ((x.date || "") >= sy) t.paidYear += num(x.paid);
    });
  });
  return t;
}
// a CSV for your accountant (semicolons, Excel in Belgium opens it as columns)
function csv(list) {
  const q = v => { const s = String(v ?? ""); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const dec = n => num(n) ? String(num(n)).replace(".", ",") : "";
  const rows = [];
  list.forEach(e => (e.ledger || []).forEach(x => rows.push([x.date, e.name, x.duration || "", dec(x.price), dec(x.paid), x.method || "", x.note || ""])));
  rows.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return "﻿" + [["Datum", "Leerling", "Duur (min)", "Lesprijs", "Betaald", "Methode", "Notitie"]].concat(rows).map(r => r.map(q).join(";")).join("\r\n");
}

export { DURATIONS, METHODS, balance, balanceText, csv, deleteEntry, deleteMoney, eur, loadMoney, num, saveEntry, saveRate, totals };
