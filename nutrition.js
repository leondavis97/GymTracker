/* Ernährung: Tageslog mit Kcal und Makros, Barcode-Scan (Open Food Facts), eigene Lebensmittel, Kcal-Rechner.
   Läuft nach app.js und nutzt dessen Helfer (S, ui, ACT, VIEWS, esc, fmt, num, uid, …). */

const MEALS = ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'];
const NUT = [['k', 'Kalorien', 'kcal'], ['p', 'Eiweiß', 'g'], ['c', 'Kohlenhydrate', 'g'], ['su', 'davon Zucker', 'g'], ['f', 'Fett', 'g'], ['fi', 'Ballaststoffe', 'g'], ['sa', 'Salz', 'g']];
const MACROS = [['p', 'Eiweiß'], ['c', 'Kohlenhydrate'], ['f', 'Fett']];
const ACTS = [[1.2, 'Kaum aktiv', 'Büro, wenig Bewegung'], [1.375, 'Leicht aktiv', '1–2× Training pro Woche'], [1.55, 'Mäßig aktiv', '3–4× Training pro Woche'],
  [1.725, 'Sehr aktiv', '5–6× Training pro Woche'], [1.9, 'Extrem aktiv', 'Körperliche Arbeit + Training']];
const ACTS_DAILY = [[1.2, 'Sitzend', 'Büro, Auto, wenig Gehen'], [1.375, 'Leicht aktiv', 'Viel auf den Beinen'], [1.55, 'Aktiv', 'Körperliche Arbeit'], [1.725, 'Sehr aktiv', 'Schwere körperliche Arbeit']];
const GOALS = [['cut', 'Diät', -0.15, 2.0], ['keep', 'Halten', 0, 1.8], ['bulk', 'Aufbau', 0.1, 1.8]];
const PCTS = { cut: [-0.1, -0.15, -0.2, -0.25], bulk: [0.05, 0.1, 0.15, 0.2] };
const goalPct = n => { const g = GOALS.find(x => x[0] === n.goal) || GOALS[1]; return g[0] === 'keep' ? 0 : n.pct != null && PCTS[g[0]].includes(+n.pct) ? +n.pct : g[2]; };
const OFF_FIELDS = 'code,product_name,product_name_de,generic_name,brands,quantity,serving_quantity,serving_size,nutriments';

const defMeal = () => { const h = new Date().getHours(); return h < 11 ? 0 : h < 16 ? 1 : h < 21 ? 2 : 3; };
const dayKey = ts => dateVal(ts);
const shiftDay = (key, n) => { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + n, 12).getTime()); };
const dayTs = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12).getTime(); };
const inVal = x => String(Math.round(x * 100) / 100).replace('.', ',');
const nOr = v => v === null || v === undefined || v === '' ? null : num(v);
const per = (v, g) => { const o = {}; NUT.forEach(([k]) => { o[k] = v && v[k] != null ? v[k] * g / 100 : null; }); return o; };
function sumOf(entries) {
  const t = { n: entries.length }; NUT.forEach(([k]) => { t[k] = 0; t[k + 'n'] = 0; });
  entries.forEach(e => { const x = per(e.v, e.g); NUT.forEach(([k]) => { if (x[k] != null) { t[k] += x[k]; t[k + 'n']++; } }); });
  return t;
}
const dayEntries = key => (S.meals || []).filter(e => e.day === key);
const target = () => S.nutri && S.nutri.target;
const unitOf = f => f && f.unit === 'ml' ? 'ml' : 'g';
// Kalorien aus Makros, falls ein Produkt keine Kcal-Angabe hat
const kcalFrom = v => v.k != null ? v.k : (v.p != null || v.c != null || v.f != null) ? (v.p || 0) * 4 + (v.c || 0) * 4 + (v.f || 0) * 9 : null;
const lastBodyKg = () => { const b = [...(S.body || [])].sort((a, b) => a.date - b.date).pop(); return b ? b.kg : ''; };

/* ---------- Kcal-Rechner (Mifflin-St Jeor) ---------- */
function calcNeed(n) {
  const w = num(n.weight), h = num(n.height), a = num(n.age);
  if (!w || !h || !a) return null;
  const bmr = 10 * w + 6.25 * h - 5 * a + (n.sex === 'f' ? -161 : 5);
  const tdee = bmr * (+n.act || 1.55);
  const g = GOALS.find(x => x[0] === n.goal) || GOALS[1];
  const k = Math.round(tdee * (1 + goalPct(n)) / 10) * 10;
  const p = Math.round(w * g[3]), f = Math.round(k * 0.25 / 9), c = Math.max(0, Math.round((k - p * 4 - f * 9) / 4));
  return { bmr: Math.round(bmr), tdee: Math.round(tdee), k, p, c, f };
}

/* ---------- Bewegung: verbrannte kcal schätzen ---------- */
// Netto-kcal = (MET − 1) × kg × Stunden, damit der Grundumsatz nicht doppelt zählt
/* MET-Werte aus dem 2024 Adult Compendium of Physical Activities (Herrmann et al., pacompendium.com), Code in Klammern.
   Netto-kcal = (MET − 1) × kg × Stunden, damit der Grundumsatz (1 MET) nicht doppelt zählt.
   Stufen: [Schlüssel, Name, Zusatz, MET, Code, km/h (nur Gehen, für Schritte)] */
const WALK_LV = [['slow', 'Gemütlich', 'ca. 3,5 km/h', 2.8, '17152', 3.5], ['normal', 'Normal', 'ca. 5 km/h', 3.8, '17190', 5],
  ['brisk', 'Zügig', 'ca. 6 km/h', 4.8, '17200', 6], ['fast', 'Sehr zügig', 'ca. 6,7 km/h', 5.5, '17220', 6.7]];
const ACT_TYPES = [
  ['run', 'Laufen', '🏃', [['8', '8 km/h', '7:30 min/km', 8.5, '12030'], ['10', '9,7 km/h', '6:10 min/km', 9.3, '12050'], ['11', '11,3 km/h', '5:20 min/km', 11, '12070'],
    ['13', '12,9 km/h', '4:40 min/km', 12, '12090'], ['14', '14,5 km/h', '4:10 min/km', 13, '12110']], 1],
  ['bike', 'Radfahren', '🚴', [['slow', 'Gemütlich', 'unter 16 km/h', 4, '01010'], ['light', 'Locker', '16–19 km/h', 6.8, '01020'], ['mod', 'Zügig', '19–22 km/h', 8, '01030'],
    ['fast', 'Schnell', '22–26 km/h', 10, '01040'], ['spin', 'Spinning-Kurs', '', 9, '01270']], 1],
  ['walk', 'Gehen', '🚶', WALK_LV, 1],
  ['steps', 'Schritte', '👣', WALK_LV, 1],
  ['swim', 'Schwimmen', '🏊', [['leisure', 'Plantschen', 'keine Bahnen', 6, '18310'], ['breast', 'Brust', 'gemütlich', 5.3, '18265'], ['crawl', 'Kraul', 'langsam', 5.8, '18240'],
    ['crawl2', 'Kraul', 'zügig', 8, '18290']], 1],
  ['ball', 'Ballsport', '⚽', [['soccer', 'Fußball', 'Freizeit', 7, '15610'], ['basket', 'Basketball', '', 7.5, '15055'], ['tennis', 'Tennis', '', 6.8, '15675'],
    ['volley', 'Volleyball', 'Freizeit', 4, '15710'], ['badminton', 'Badminton', 'Freizeit', 5.5, '15030'], ['tt', 'Tischtennis', '', 4, '15660']], 0],
  ['hike', 'Wandern', '🥾', [['slow', 'Langsam', '', 3.8, '17081'], ['normal', 'Normal', '', 5.3, '17082'], ['cross', 'Querfeldein', '', 6, '17080']], 1],
  ['cross', 'Crosstrainer', '🌀', [['mod', 'Moderat', '', 5, '02048'], ['vig', 'Intensiv', '', 9, '02049']], 0],
  ['row', 'Rudergerät', '🚣', [['mod', 'Moderat', 'unter 100 W', 5, '02071'], ['100', 'Kräftig', '100–149 W', 7.5, '02072'], ['150', 'Hart', '150–199 W', 11, '02073']], 0],
  ['yoga', 'Yoga / Pilates', '🧘', [['yoga', 'Yoga', '', 2.3, '02175'], ['power', 'Power Yoga', '', 4, '02160'], ['pilates', 'Pilates', '', 2.8, '02105']], 0],
  ['dance', 'Tanzen', '💃', [['slow', 'Langsam', 'Walzer, Foxtrott', 3, '03040'], ['jazz', 'Modern / Jazz', '', 5, '03010'], ['party', 'Intensiv', 'Disco, Linedance', 9.8, '03031']], 1],
  ['other', 'Sonstiges', '✨', [], 0]];
// Training im Tracker: Kraft = „Resistance training, multiple exercises, 8–15 reps“ (02054), Cardio-Geräte nach Name
const CARDIO_MET = [[/laufband|laufen|jogg/i, 7.5], [/spinning/i, 9], [/rad|bike|ergometer/i, 6.8], [/cross/i, 5], [/ruder/i, 5], [/stepper|treppe/i, 9.3]];
const STRENGTH_MET = 3.5;
const bodyKg = () => num(lastBodyKg()) || num(S.nutri && S.nutri.weight) || 75;
const sportOn = () => !!(S.nutri && S.nutri.sport);
const actType = t => ACT_TYPES.find(a => a[0] === t) || ACT_TYPES[ACT_TYPES.length - 1];
const actLv = (t, lv) => { const a = actType(t); return a[3].find(x => x[0] === lv) || a[3][a[4]]; };
// Schrittlänge ≈ 41,5 % der Körpergröße (gängige Faustregel), ohne Größe 175 cm
const stepLen = () => (num(S.nutri && S.nutri.height) || 175) * 0.415 / 100;
const stepsKm = (steps, km) => num(km) || num(steps) * stepLen() / 1000;
function actKcal(type, min, steps, lv, km) {
  const L = actLv(type, lv); if (!L) return 0;
  const h = type === 'steps' ? stepsKm(steps, km) / L[5] : num(min) / 60;
  return Math.round((L[3] - 1) * bodyKg() * h / 10) * 10;
}
function workoutKcal(w) {
  if (!w.end) return 0;
  const kg = bodyKg(), hours = Math.min(w.end - w.start, 3 * 3600e3) / 36e5; let cardioH = 0, k = 0;
  (w.items || []).forEach(it => {
    if (!isCardio(it.exId)) return;
    const h = it.sets.reduce((a, x) => a + num(x.r), 0) / 60, met = (CARDIO_MET.find(([rx]) => rx.test(exById(it.exId).name)) || [0, 6])[1];
    cardioH += h; k += (met - 1) * kg * h;
  });
  k += Math.max(0, hours - cardioH) * (STRENGTH_MET - 1) * kg;
  return Math.round(k / 10) * 10;
}
// Geplantes Training: Schätzung = Mittel der letzten 5 Trainings, sonst 60 min Kraft
const planned = key => !!(S.nutri && S.nutri.plan && S.nutri.plan[key]);
const doneOn = key => S.workouts.some(w => w.end && dayKey(w.start) === key);
function planKcal() {
  const ks = S.workouts.filter(w => w.end).sort((a, b) => b.start - a.start).slice(0, 5).map(workoutKcal).filter(k => k > 0);
  return ks.length ? Math.round(ks.reduce((a, b) => a + b, 0) / ks.length / 10) * 10 : Math.round((STRENGTH_MET - 1) * bodyKg() / 10) * 10;
}
function dayBurn(key) {
  const ws = S.workouts.filter(w => dayKey(w.start) === key && (w.end || !planned(key))).map(w => ({ icon: '🏋️', label: w.plan || 'Training', sub: fmtDur(w.end - w.start), kcal: workoutKcal(w) }));
  if (planned(key) && !doneOn(key)) ws.push({ icon: '🗓', label: 'Gym geplant', sub: 'Schätzung aus deinen letzten Trainings', kcal: planKcal(), plan: true });
  const as = (S.acts || []).filter(a => a.day === key).map(a => { const t = actType(a.type);
    const L = actLv(a.type, a.lvl), lvl = a.lvl && L ? ` · ${L[1]}` : '';
    return { icon: t[2], label: a.type === 'other' && a.name ? a.name : t[1], sub: (a.type === 'steps' ? `${fmt(a.steps, 0)} Schritte${a.km ? ` · ${fmt(a.km, 1)} km` : ''}` : `${fmt(a.min, 0)} min`) + lvl, kcal: a.kcal, id: a.id }; });
  return [...ws, ...as];
}
// Tagesziel inkl. Bewegung (Zusatz-kcal gehen in die Kohlenhydrate)
function targetFor(key) {
  const tg = target(); if (!tg || !sportOn()) return tg;
  const b = dayBurn(key).reduce((a, x) => a + x.kcal, 0);
  return b ? { ...tg, k: tg.k + b, c: tg.c + Math.round(b / 4), burn: b } : tg;
}

/* ---------- Durchschnitt (ohne unvollständige Tage) ---------- */
const skipped = key => !!(S.nutri && S.nutri.skip && S.nutri.skip[key]);
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
function nutriAvgCard(end) {
  const today = dayKey(Date.now()); end = end || today;
  const n = ui.nAvg || 7, days = Array.from({ length: n }, (_, i) => shiftDay(end, i - n + 1));
  const sums = days.map(d => sumOf(dayEntries(d))), vals = sums.map(x => Math.round(x.k));
  if (!vals.some(v => v > 0)) return '';
  // gezählt: Tage mit Einträgen, nicht als unvollständig markiert, und nicht der laufende Tag
  const use = days.map((d, i) => vals[i] > 0 && !skipped(d) && d !== today);
  const U = sums.filter((x, i) => use[i]), c = U.length, avg = k => c ? U.reduce((a, x) => a + (x[k] || 0), 0) / c : 0;
  const tg = target(), excl = days.filter((d, i) => vals[i] > 0 && skipped(d)).length;
  const row = (k, l, u) => `<div class="tile"><b>${fmt(avg(k), 0)}${u ? ' ' + u : ''}</b><span>${l}${tg && tg[k] ? ` · Ziel ${fmt(tg[k], 0)}` : ''}</span></div>`;
  const micro = [['su', 'Zucker'], ['fi', 'Ballaststoffe'], ['sa', 'Salz']].filter(([k]) => U.some(x => x[k + 'n'])).map(([k, l]) => `${l} ${fmt(avg(k), 1)} g`);
  return `<section class="card"><div class="row between"><h2>Ø Ernährung</h2><div class="chips">${[[7, '7 Tage'], [30, '30 Tage']].map(([v, l]) => `<button class="chip ${n === v ? 'on' : ''}" data-a="fAvg" data-n="${v}">${l}</button>`).join('')}</div></div>
    ${c ? `<div class="tiles" style="margin:10px 0 0">${row('k', 'kcal pro Tag')}${row('p', 'Eiweiß', 'g')}${row('c', 'Kohlenhydrate', 'g')}${row('f', 'Fett', 'g')}</div>
      ${micro.length ? `<div class="muted small" style="margin-top:8px">Ø ${micro.join(' · ')}</div>` : ''}` : '<div class="muted small" style="margin-top:8px">Noch kein abgeschlossener Tag in diesem Zeitraum.</div>'}
    <div class="muted small" style="margin-top:8px">Aus ${c} ${c === 1 ? 'Tag' : 'Tagen'}${days.includes(today) ? ', ohne heute' : ''}${excl ? `, ${excl} unvollständige${excl === 1 ? 'r' : ''} Tag${excl === 1 ? '' : 'e'} ausgelassen` : ''}. Graue Balken zählen nicht mit.</div>
    ${barChart(vals, days.map((d, i) => n <= 7 ? WD[new Date(dayTs(d)).getDay()] : i % 5 === (n - 1) % 5 ? fmtDate(dayTs(d), { day: 'numeric', month: 'numeric' }) : ''), n - 1, days.map((d, i) => !use[i] && d !== today))}</section>`;
}

/* ---------- Ansicht ---------- */
function ring(val, max) {
  const r = 50, C = 2 * Math.PI * r, pct = max ? Math.min(1, val / max) : 0, over = max && val > max;
  return `<svg class="kring" viewBox="0 0 120 120" role="img" aria-label="${fmt(val, 0)} von ${fmt(max, 0)} kcal">
    <circle cx="60" cy="60" r="${r}" class="bg"/>
    <circle cx="60" cy="60" r="${r}" class="fg ${over ? 'over' : ''}" stroke-dasharray="${(C * pct).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 60 60)"/>
    <text x="60" y="58" text-anchor="middle" class="big">${fmt(val, 0)}</text><text x="60" y="78" text-anchor="middle">${max ? 'von ' + fmt(max, 0) : 'kcal'}</text></svg>`;
}
function macroBar(key, label, val, goal) {
  const pct = goal ? Math.min(100, val / goal * 100) : 0;
  return `<div class="mbar m-${key}"><div class="row between small"><span>${label}</span><span><b>${fmt(val, 0)}</b>${goal ? ' / ' + fmt(goal, 0) : ''} g</span></div>
    <div class="track"><i style="width:${goal ? pct : val ? 100 : 0}%"></i></div></div>`;
}
const macroLine = x => `E ${fmt(x.p || 0, 0)} · K ${fmt(x.c || 0, 0)} · F ${fmt(x.f || 0, 0)}`;

function viewFood() {
  const key = ui.fDay || (ui.fDay = dayKey(Date.now())), today = dayKey(Date.now());
  const E = dayEntries(key), T = sumOf(E), tg = targetFor(key), burn = dayBurn(key), burnSum = burn.reduce((a, x) => a + x.kcal, 0);
  let srcDay, prevM;
  const label = key === today ? 'Heute' : key === shiftDay(today, -1) ? 'Gestern' : fmtDate(dayTs(key));
  const left = tg ? tg.k - T.k : 0;
  const micro = [['su', 'Zucker'], ['fi', 'Ballaststoffe'], ['sa', 'Salz']].filter(([k]) => T[k + 'n']).map(([k, l]) => `${l} ${fmt(T[k], 1)} g`);
  return `<div class="page-title">Ernährung</div>
  <div class="row between daynav"><button class="icon-btn" data-a="fDay" data-n="-1" aria-label="Vorheriger Tag">‹</button>
    <button class="grow" data-a="fToday"><b>${label}</b>${key !== today && label !== 'Gestern' ? '' : `<div class="muted small">${fmtDate(dayTs(key))}</div>`}</button>
    <button class="icon-btn" data-a="fDay" data-n="1" aria-label="Nächster Tag" ${key >= today ? 'disabled' : ''}>›</button></div>
  <section class="card">
    <div class="row" style="gap:16px">${ring(T.k, tg ? tg.k : 0)}
      <div class="grow">${tg ? `<div class="muted small">${left >= 0 ? 'Noch übrig' : 'Über dem Ziel'}</div><div class="kleft ${left < 0 ? 'over' : ''}">${fmt(Math.abs(left), 0)} kcal</div>${tg.burn ? `<div class="muted small">inkl. ${fmt(tg.burn, 0)} kcal Bewegung${planned(key) && !doneOn(key) ? ' (Gym geplant)' : ''}</div>` : ''}`
        : `<div class="muted small">Noch kein Tagesziel.</div><button class="link" data-a="fCalc">Kalorienbedarf berechnen ›</button>`}
      </div></div>
    <div class="mbars">${MACROS.map(([k, l]) => macroBar(k, l, T[k], tg ? tg[k] : 0)).join('')}</div>
    ${micro.length ? `<div class="muted small" style="margin-top:10px">${micro.join(' · ')}</div>` : ''}
  </section>
  <div class="row" style="gap:8px"><button class="big primary grow" style="margin:4px 0 8px" data-a="fAdd">+ Essen eintragen</button>
    <button class="big secondary" style="width:auto;margin:4px 0 8px;padding:16px 18px;border-style:solid" data-a="fScan" aria-label="Barcode scannen">📷</button></div>
  ${!E.length && (srcDay = lastFilled(key, null)) ? `<button class="copyday" data-a="fCopy" data-from="${srcDay}" data-m="">↻ Essen ${dayRef(srcDay, key)} übernehmen<span class="muted">${mealOf(srcDay, null).length} Einträge · ${fmt(sumOf(mealOf(srcDay, null)).k, 0)} kcal · Mengen anpassbar ›</span></button>` : ''}
  ${MEALS.map((name, m) => { const es = E.filter(e => (e.m || 0) === m), s = sumOf(es);
    return `<section class="card meal"><div class="row between"><h3>${name}</h3><div class="row" style="gap:10px">${es.length ? `<span class="muted small">${fmt(s.k, 0)} kcal</span>` : ''}<button class="icon-btn sm" data-a="fAdd" data-m="${m}" aria-label="Zu ${name} hinzufügen">+</button></div></div>
      ${!es.length && E.length && (prevM = mealOf(shiftDay(key, -1), m)).length ? `<button class="link small copymeal" data-a="fCopy" data-from="${shiftDay(key, -1)}" data-m="${m}">↻ Wie gestern übernehmen · ${fmt(sumOf(prevM).k, 0)} kcal</button>` : ''}
      ${es.map(e => { const x = per(e.v, e.g); return `<button class="fentry" data-a="fEdit" data-id="${e.id}"><span class="grow"><b>${esc(e.name)}</b>${e.brand ? ` <small class="muted">${esc(e.brand)}</small>` : ''}<br><small class="muted">${e.por ? `${e.por === 0.5 ? '½' : fmt(e.por, 2) + '×'} Portion · ` : ''}${fmt(e.g, 0)} ${e.unit || 'g'} · ${macroLine(x)}</small></span><span class="kc">${fmt(x.k || 0, 0)}</span><span class="muted">›</span></button>`; }).join('')}</section>`; }).join('')}
  ${E.length ? `<div class="skipline">${skipped(key) ? `<span class="tag warn">Nicht in der Statistik</span> <button class="link small" data-a="fSkip">Wieder zählen</button>`
    : `<button class="link small muted" data-a="fSkip">Tag nicht vollständig erfasst? Aus der Statistik nehmen</button>`}</div>` : ''}
  <section class="card"><div class="row between"><h3>Bewegung</h3><div class="row" style="gap:10px">${burnSum ? `<span class="muted small">${sportOn() ? '+' : ''}${fmt(burnSum, 0)} kcal</span>` : ''}<button class="icon-btn sm" data-a="fAct" aria-label="Aktivität eintragen">+</button></div></div>
    ${burn.map(b => b.plan ? `<div class="fentry"><span class="grow">${b.icon} <b>${b.label}</b><br><small class="muted">${b.sub}</small></span><span class="kc">~${fmt(b.kcal, 0)}</span><button class="icon-btn sm" data-a="fPlan" aria-label="Doch kein Gym">✕</button></div>` :
      `<${b.id ? `button class="fentry" data-a="fAct" data-id="${b.id}"` : 'div class="fentry"'}><span class="grow">${b.icon} <b>${esc(b.label)}</b><br><small class="muted">${b.sub}${b.id ? '' : ' · aus deinem Training'}</small></span><span class="kc">~${fmt(b.kcal, 0)}</span>${b.id ? '<span class="muted">›</span></button>' : '<span class="muted" style="width:9px"></span></div>'}`).join('')}
    ${!burn.length ? '<div class="muted small" style="margin-top:6px">Trainings aus dem Tracker zählen automatisch. Laufen, Rad oder Schritte trägst du mit + ein.</div>' : ''}
    ${key === today && !planned(key) && !doneOn(key) ? `<button class="link small" data-a="fPlan" style="display:block;margin-top:4px">🗓 Heute Gym geplant? Vormerken, dann steigt dein Ziel schon jetzt</button>` : ''}
    ${burn.length && tg && !sportOn() ? '<div class="muted small" style="margin-top:8px">Wird nicht zum Tagesziel addiert. <button class="link small" data-a="fCalc">Im Tagesziel einschalten</button></div>' : ''}</section>
  ${nutriAvgCard(key)}
  <section class="card"><div class="row between"><h2>Tagesziel</h2><button class="link" data-a="fCalc">${tg ? 'Ändern' : 'Berechnen'}</button></div>
    ${tg ? `<div class="muted small" style="margin-top:4px">${tg.burn ? `Basis ${fmt(tg.k - tg.burn, 0)} + Bewegung ${fmt(tg.burn, 0)} = ` : ''}${fmt(tg.k, 0)} kcal · Eiweiß ${fmt(tg.p, 0)} g · Kohlenhydrate ${fmt(tg.c, 0)} g · Fett ${fmt(tg.f, 0)} g</div>`
      : '<div class="muted small" style="margin-top:4px">Aus Gewicht, Größe, Alter und Aktivität. Danach siehst du jeden Tag, wie viel noch übrig ist.</div>'}${tg && S.nutri && num(S.nutri.weight) ? `<div class="muted small" style="margin-top:6px">Eiweiß ist fest an dein Gewicht gekoppelt (${fmt(tg.p / num(S.nutri.weight), 1)} g pro kg) und steigt an Trainingstagen nicht mit. Die Extra-kcal kommen in die Kohlenhydrate.</div>` : ''}</section>
  <div class="muted small" style="text-align:center;margin:8px 0">Produktdaten: <a href="https://world.openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a> (ODbL)</div>`;
}

/* ---------- Sheets ---------- */
function foodRows(list, act) {
  return list.map((f, i) => { const k = kcalFrom(f);
    const g = f.serv || 100;
    return `<div class="frow"><button class="fmain" data-a="${act}" data-id="${f.id || ''}" data-i="${i}"><b>${esc(f.name)}</b>${f.brand ? ` <small>${esc(f.brand)}</small>` : ''}${f.src === 'dish' ? ' <span class="tag">Schätzwert</span>' : ''}<br><small>${k != null ? fmt(k, 0) + ' kcal' : '? kcal'} / 100 ${unitOf(f)} · ${macroLine(f)}</small></button>
      <button class="fquick" data-a="fQuick" data-act="${act}" data-id="${f.id || ''}" data-i="${i}" aria-label="${fmt(g, 0)} ${unitOf(f)} direkt hinzufügen"><b>+</b><small>${fmt(g, 0)} ${unitOf(f)}</small></button></div>`; }).join('');
}
const CATS = [['all', 'Alle'], ['food', '🥦 Lebensmittel'], ['drink', '🥤 Getränke'], ['dish', '🍽 Gerichte']];
const inCat = (f, cat) => cat === 'drink' ? unitOf(f) === 'ml' : cat === 'dish' ? f.src === 'dish' : cat === 'food' ? f.src === 'usda' && unitOf(f) !== 'ml' : true;
function fList(q) {
  const s = ui.sheet, cat = s.cat || 'all', qq = q.trim().toLowerCase(), all = (S.foods || []).filter(f => inCat(f, cat));
  const hits = qq ? all.filter(f => (f.name + ' ' + (f.brand || '') + ' ' + (f.code || '')).toLowerCase().includes(qq)) : all;
  hits.sort((a, b) => (b.last || 0) - (a.last || 0));
  const online = qq.length >= 2 && cat !== 'dish' && cat !== 'food', browse = !qq && cat !== 'all';
  const dishes = s.dishes = qq.length >= 2 || browse ? findDishes(qq, hits, cat) : [];
  const res = online && s.res && s.resQ ? s.res : null;
  const day = ui.fDay || dayKey(Date.now()), from = !qq && cat === 'all' ? lastFilled(day, s.m) : null, prev = from ? mealOf(from, s.m) : [];
  return `${prev.length ? `<div class="section-title row between" style="margin-top:4px"><span>${MEALS[s.m]} ${dayRef(from, day)}</span>${prev.length > 1 ? `<button class="link small" data-a="fCopy" data-from="${from}" data-m="${s.m}">Alle übernehmen ›</button>` : ''}</div>
    ${prev.map(e => `<div class="frow"><button class="fmain" data-a="fRepeatEdit" data-id="${e.id}"><b>${esc(e.name)}</b>${e.brand ? ` <small>${esc(e.brand)}</small>` : ''}<br><small>${e.por ? `${e.por === 0.5 ? '½' : fmt(e.por, 2) + '×'} Portion · ` : ''}${fmt(e.g, 0)} ${e.unit || 'g'} · ${fmt(kcalFrom(per(e.v, e.g)) || 0, 0)} kcal</small></button>
      <button class="fquick" data-a="fRepeat" data-id="${e.id}" aria-label="${esc(e.name)} mit gleicher Menge hinzufügen"><b>+</b><small>${fmt(e.g, 0)} ${e.unit || 'g'}</small></button></div>`).join('')}` : ''}
  ${hits.length ? `<div class="section-title" ${prev.length ? '' : 'style="margin-top:4px"'}>${qq ? 'Deine Lebensmittel' : 'Zuletzt verwendet'}</div>${foodRows(hits.slice(0, qq ? 5 : 30), 'fPick')}`
    : qq || browse ? '' : '<div class="muted small" style="margin:6px 4px 12px">Tippe zum Suchen, z. B. „Skyr“ oder „Haferflocken“. Oder scanne einen Barcode.</div>'}
  ${dishes.length ? `<div class="section-title">${{ all: 'Eingebaute Liste', food: 'Lebensmittel · USDA', drink: 'Getränke', dish: 'Gerichte · Schätzwerte' }[cat]}</div>${foodRows(dishes, 'fPickDish')}` : ''}
  ${online ? `<div class="section-title row between"><span>Open Food Facts</span>${s.busy ? '<span class="spin" aria-label="Lädt"></span>' : ''}</div>
    ${res && res.length ? foodRows(res, 'fPickOff') : s.err ? `<div class="muted small" style="margin:4px 4px 10px">${esc(s.err)}</div>`
      : res && !s.busy ? `<div class="muted small" style="margin:4px 4px 10px">Nichts gefunden. Leg es unten selbst an.</div>` : s.busy ? '' : ''}` : ''}`;
}
// Menge im Portions-Sheet: entweder Anzahl Portionen oder Gramm
const gramsOf = s => s.mode === 'p' && s.food.serv ? num(s.amt) * s.food.serv : num(s.amt);
const amtStr = n => inVal(Math.round(n * 100) / 100);
function amountRow(s) {
  const f = s.food, u = unitOf(f), p = s.mode === 'p';
  const quick = p ? [[0.5, '½'], [1, '1×'], [2, '2×'], [3, '3×']] : amtChips(f);
  return `<div class="row amt"><button class="icon-btn" data-a="fStep" data-d="-1" aria-label="Weniger">−</button>
      <input id="fG" inputmode="decimal" value="${esc(s.amt)}" aria-label="Menge">
      <button class="icon-btn" data-a="fStep" data-d="1" aria-label="Mehr">+</button>
      <span class="amtunit grow">${p ? (num(s.amt) === 1 ? 'Portion' : 'Portionen') : u}</span></div>
    ${f.serv ? `<div class="chips seg" style="margin-top:8px"><button class="chip ${p ? 'on' : ''}" data-a="fMode" data-v="p">Portion (${fmt(f.serv, 0)} ${u})</button><button class="chip ${p ? '' : 'on'}" data-a="fMode" data-v="g">${u === 'ml' ? 'Milliliter' : 'Gramm'}</button></div>` : ''}
    <div class="chips" style="margin-top:8px">${quick.map(([q, l]) => `<button class="chip" data-a="fSetG" data-g="${q}">${l}</button>`).join('')}</div>
    ${p && (unitOf(f) === 'ml' || f.pack) ? `<div class="chips" style="margin-top:8px">${amtChips(f).slice(0, unitOf(f) === 'ml' ? 4 : 1).map(([q, l]) => `<button class="chip" data-a="fSetG" data-g="${q}" data-sw="g">${l}</button>`).join('')}</div>` : ''}
    <div class="muted small" id="fAmtHint" style="margin-top:6px">${amtHint(s)}</div>`;
}
const amtHint = s => s.mode === 'p' && s.food.serv ? `= ${fmt(gramsOf(s), 0)} ${unitOf(s.food)}${s.food.servLabel ? ` · laut Packung: 1 Portion = ${esc(s.food.servLabel)}` : ''}` : s.food.serv ? '' : 'Keine Portionsgröße hinterlegt. Unter „Nährwerte bearbeiten“ kannst du eine eintragen.';
function updAmount(s) { const p = $('#fPrev'); if (p) p.innerHTML = portionPreview(s); const h = $('#fAmtHint'); if (h) h.innerHTML = amtHint(s); const u = $('.amtunit'); if (u && s.mode === 'p') u.textContent = num(s.amt) === 1 ? 'Portion' : 'Portionen'; }
function portionPreview(s) {
  const g = gramsOf(s), x = per(s.food, g), k = kcalFrom(x);
  return `<div class="pprev"><div><b>${fmt(k || 0, 0)}</b><span>kcal</span></div>${MACROS.map(([key, l]) => `<div class="m-${key}"><b>${fmt(x[key] || 0, 1)}</b><span>${l}</span></div>`).join('')}</div>`;
}
function foodSheetHTML(s) {
  if (s.type === 'fAdd') return `<h2>Essen eintragen</h2>
    <div class="chips" style="margin-top:10px">${MEALS.map((n, m) => `<button class="chip ${m === s.m ? 'on' : ''}" data-a="fMeal" data-m="${m}">${n}</button>`).join('')}</div>
    <div class="row" style="margin:12px 0"><input id="fQ" placeholder="Suchen, z. B. Skyr" autocomplete="off" enterkeyhint="search" value="${esc(s.q || '')}" class="grow">
      <button class="icon-btn" data-a="fScan" aria-label="Barcode scannen">📷</button></div>
    <div class="chips cats" style="margin:-4px 0 8px">${CATS.map(([v, l]) => `<button class="chip ${(s.cat || 'all') === v ? 'on' : ''}" data-a="fCat" data-v="${v}">${l}</button>`).join('')}</div>
    <div id="fList">${fList(s.q || '')}</div>
    <button class="big secondary" data-a="fNewFood">+ Eigenes Lebensmittel anlegen</button>
    <button class="big primary" id="fAddDone" data-a="fAddClose" ${s.added ? '' : 'hidden'}>Fertig</button>`;
  if (s.type === 'fCopy') return copyHTML(s);
  if (s.type === 'fPortion') { const f = s.food, u = unitOf(f);
    return `<h2>${esc(f.name)}</h2>${f.brand ? `<div class="muted small">${esc(f.brand)}</div>` : ''}
    <div class="muted small" style="margin-top:4px">${fmt(kcalFrom(f) || 0, 0)} kcal pro 100 ${u}${f.src === 'off' ? ' · Open Food Facts' : f.src === 'usda' ? ' · USDA-Nährwertdatenbank' : f.src === 'dish' ? ' · Schätzwert, je nach Rezept ±20 %' : ''}</div>
    <label class="field" for="fG">Menge</label>${amountRow(s)}
    <div id="fPrev">${portionPreview(s)}</div>
    <label class="field">Mahlzeit</label>
    <div class="chips">${MEALS.map((n, m) => `<button class="chip ${m === s.m ? 'on' : ''}" data-a="fMeal" data-m="${m}">${n}</button>`).join('')}</div>
    <button class="big primary" data-a="fSaveEntry">${s.entryId ? 'Speichern' : 'Hinzufügen'}</button>
    <div class="row" style="justify-content:center;gap:18px">${f.id || s.entryId ? `<button class="link" data-a="fEditFood">Nährwerte bearbeiten</button>` : ''}
      ${s.entryId ? `<button class="link danger" data-a="fDelEntry">Eintrag löschen</button>` : ''}</div>`; }
  if (s.type === 'fFood') { const v = s.v || {};
    return `<h2>${s.id ? 'Lebensmittel bearbeiten' : 'Eigenes Lebensmittel'}</h2>
    ${s.hint ? `<div class="target" style="margin-top:6px">${esc(s.hint)}</div>` : ''}
    <label class="field" for="ffName">Name</label><input id="ffName" value="${esc(v.name || '')}" placeholder="z. B. Omas Linseneintopf">
    <div class="row"><div class="grow"><label class="field" for="ffBrand">Marke (optional)</label><input id="ffBrand" value="${esc(v.brand || '')}"></div>
      <div class="grow"><label class="field" for="ffCode">Barcode</label><input id="ffCode" inputmode="numeric" value="${esc(v.code || '')}" placeholder="optional"></div></div>
    <label class="field">Nährwerte</label>
    <div class="chips">${['g', 'ml'].map(u => `<button class="chip ${unitOf(v) === u ? 'on' : ''}" data-a="fUnit" data-u="${u}">pro 100 ${u}</button>`).join('')}</div>
    <div class="ngrid">${NUT.map(([k, l, u]) => `<div><label class="field" for="ff_${k}">${l} (${u})</label><input id="ff_${k}" data-n="ff" inputmode="decimal" value="${v[k] != null ? inVal(v[k]) : ''}" placeholder="${k === 'k' ? 'aus Makros' : ['su', 'fi', 'sa'].includes(k) ? 'optional' : '0'}"></div>`).join('')}
      <div><label class="field" for="ffServ">Portion (${unitOf(v)})</label><input id="ffServ" inputmode="decimal" value="${v.serv ? inVal(v.serv) : ''}" placeholder="optional"></div></div>
    <div class="muted small" style="margin-top:8px">Steht meist auf der Rückseite der Packung. Ohne Kcal-Angabe rechnet die App sie aus Eiweiß, Kohlenhydraten und Fett.</div>
    <button class="big primary" data-a="fSaveFood">${s.forEntry ? 'Speichern & eintragen' : 'Speichern'}</button>
    ${s.id ? `<button class="link danger" style="display:block;margin:0 auto" data-a="fDelFood">Aus meiner Liste löschen</button>` : ''}`; }
  if (s.type === 'fScan') return `<h2>Barcode scannen</h2>
    <div class="scanbox"><video id="fVideo" playsinline muted autoplay></video><div class="scanline"></div></div>
    <div id="fScanMsg" class="muted small" style="text-align:center;margin:8px 0">${esc(s.msg || 'Kamera wird gestartet…')}</div>
    <label class="field" for="fCode">Oder Nummer unter dem Barcode eintippen</label>
    <div class="row"><input id="fCode" inputmode="numeric" placeholder="z. B. 4000417025005" class="grow" enterkeyhint="search"><button class="btn primary" data-a="fCodeGo">Suchen</button></div>`;
  if (s.type === 'fActS') { const st = s.type2 === 'steps', A = actType(s.type2), L = actLv(s.type2, s.lvl);
    return `<h2>${s.id ? 'Aktivität bearbeiten' : 'Aktivität eintragen'}</h2>
    <div class="chips" style="margin-top:10px">${ACT_TYPES.map(([v, l, ic]) => `<button class="chip ${s.type2 === v ? 'on' : ''}" data-a="fActType" data-v="${v}">${ic} ${l}</button>`).join('')}</div>
    ${s.type2 === 'other' ? `<label class="field" for="faName">Was?</label><input id="faName" value="${esc(s.name || '')}" placeholder="z. B. Klettern">` : ''}
    ${A[3].length ? `<label class="field">${['run', 'walk', 'steps'].includes(s.type2) ? 'Tempo' : s.type2 === 'ball' ? 'Sportart' : 'Intensität'}</label>
      <div class="chips">${A[3].map(x => `<button class="chip lv ${x === L ? 'on' : ''}" data-a="fActLv" data-v="${x[0]}">${x[1]}${x[2] ? `<small>${x[2]}</small>` : ''}</button>`).join('')}</div>` : ''}
    <div class="row"><div class="grow"><label class="field" for="faAmt">${st ? 'Schritte' : 'Dauer (Minuten)'}</label><input id="faAmt" data-n="act" inputmode="numeric" value="${esc(st ? s.steps || '' : s.min || '')}" placeholder="${st ? 'z. B. 8000' : 'z. B. 30'}"></div>
      ${st ? `<div class="grow"><label class="field" for="faKm">Strecke (km)</label><input id="faKm" data-n="actkm" inputmode="decimal" value="${esc(s.km || '')}" placeholder="optional"></div>` : ''}
      <div class="grow"><label class="field" for="faK">Verbrannt (kcal)</label><input id="faK" data-n="actk" inputmode="numeric" value="${esc(s.kcal || '')}"></div></div>
    <div class="muted small" id="faHint" style="margin-top:8px">${actHint(s)}</div>
    <button class="big primary" data-a="fSaveAct">Speichern</button>
    ${s.id ? '<button class="link danger" style="display:block;margin:0 auto" data-a="fDelAct">Löschen</button>' : ''}`; }
  if (s.type === 'fCalc') { const n = s.n, r = calcNeed(n), tg = s.t;
    return `<h2>Kalorienbedarf</h2>
    <div class="chips" style="margin-top:10px">${[['m', 'Mann'], ['f', 'Frau']].map(([v, l]) => `<button class="chip ${n.sex === v ? 'on' : ''}" data-a="fCalcSet" data-k="sex" data-v="${v}">${l}</button>`).join('')}</div>
    <div class="row"><div class="grow"><label class="field" for="fcAge">Alter</label><input id="fcAge" data-n="calc" data-k="age" inputmode="numeric" value="${esc(n.age || '')}"></div>
      <div class="grow"><label class="field" for="fcHeight">Größe (cm)</label><input id="fcHeight" data-n="calc" data-k="height" inputmode="numeric" value="${esc(n.height || '')}"></div>
      <div class="grow"><label class="field" for="fcWeight">Gewicht (kg)</label><input id="fcWeight" data-n="calc" data-k="weight" inputmode="decimal" value="${esc(n.weight || '')}"></div></div>
    <label class="field">Training und Sport</label>
    <div class="chips seg">${[['1', 'Separat gutschreiben'], ['0', 'In Aktivität enthalten']].map(([v, l]) => `<button class="chip ${(n.sport ? '1' : '0') === v ? 'on' : ''}" data-a="fCalcSet" data-k="sport" data-v="${v}">${l}</button>`).join('')}</div>
    <div class="muted small" style="margin-top:6px">${n.sport ? 'Wähle bei Aktivität nur deinen Alltag ohne Sport. Trainings und eingetragene Aktivitäten kommen am jeweiligen Tag dazu.' : 'Dein Training steckt im Aktivitätsfaktor, jeder Tag hat dasselbe Ziel.'}</div>
    <label class="field" for="fcAct">${n.sport ? 'Alltag (ohne Sport)' : 'Aktivität'}</label><select id="fcAct" data-n="calc" data-k="act">${(n.sport ? ACTS_DAILY : ACTS).map(([v, l, d]) => `<option value="${v}" ${+n.act === v ? 'selected' : ''}>${l}: ${d}</option>`).join('')}</select>
    <label class="field">Ziel</label>
    <div class="chips">${GOALS.map(([v, l]) => `<button class="chip ${n.goal === v ? 'on' : ''}" data-a="fCalcSet" data-k="goal" data-v="${v}">${l}</button>`).join('')}</div>
    ${PCTS[n.goal] ? `<label class="field">${n.goal === 'cut' ? 'Defizit' : 'Überschuss'} pro Tag</label>
    <div class="chips">${PCTS[n.goal].map(p => `<button class="chip ${goalPct(n) === p ? 'on' : ''}" data-a="fCalcSet" data-k="pct" data-v="${p}">${p > 0 ? '+' : '−'}${Math.round(Math.abs(p * 100))} %${r ? ` <small>(${p > 0 ? '+' : '−'}${fmt(Math.round(r.tdee * Math.abs(p) / 10) * 10, 0)} kcal)</small>` : ''}</button>`).join('')}</div>
    <div class="muted small" style="margin-top:6px">${n.goal === 'cut' ? '10–15 % ist moderat und schont die Muskeln, 20–25 % ist schneller, aber härter.' : '5–10 % hält den Fettaufbau klein, mehr geht schneller, bringt aber auch mehr Fett.'}</div>` : ''}
    <div id="fCalcOut">${calcOut(r)}</div>
    <div class="section-title">Dein Tagesziel</div>
    <div class="ngrid">${[['k', 'Kalorien (kcal)'], ['p', 'Eiweiß (g)'], ['c', 'Kohlenhydrate (g)'], ['f', 'Fett (g)']].map(([k, l]) => `<div><label class="field" for="ft_${k}">${l}</label><input id="ft_${k}" inputmode="numeric" value="${tg[k] ? Math.round(tg[k]) : ''}"></div>`).join('')}</div>
    <div class="muted small" style="margin-top:8px">Wird aus dem Rechner übernommen, du kannst die Werte aber frei anpassen.</div>
    <button class="big primary" data-a="fSaveTarget">Tagesziel speichern</button>`; }
  return '';
}
function calcOut(r) {
  if (!r) return '<div class="muted small" style="margin-top:12px">Alter, Größe und Gewicht eintragen, dann wird gerechnet.</div>';
  return `<div class="tiles" style="margin:12px 0 0"><div class="tile"><b>${fmt(r.bmr, 0)}</b><span>Grundumsatz (kcal)</span></div><div class="tile"><b>${fmt(r.tdee, 0)}</b><span>Tagesbedarf (kcal)</span></div></div>`;
}

/* ---------- Barcode-Scan ---------- */
let zxP, scan = null;
const loadZX = () => zxP ||= new Promise((res, rej) => {
  const el = document.createElement('script'); el.src = 'lib/zxing.min.js';
  el.onload = () => res(window.ZXing); el.onerror = () => { zxP = null; rej(new Error('lib')); }; document.head.appendChild(el);
});
const scanMsg = t => { if (ui.sheet && ui.sheet.type === 'fScan') ui.sheet.msg = t; const el = $('#fScanMsg'); if (el) el.textContent = t; };
function stopScan() { if (!scan) return; try { scan.reader.reset(); } catch {} scan = null; }
async function startScan(video) {
  const me = scan = { video, reader: null };
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return scanMsg('Kamera wird hier nicht unterstützt. Tippe die Nummer unten ein.');
  try {
    const Z = await loadZX(); if (scan !== me) return;
    const hints = new Map([[Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]]]);
    me.reader = new Z.BrowserMultiFormatReader(hints, 200);
    await me.reader.decodeFromConstraints({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } }, video, res => {
      if (res && scan === me) { const code = res.getText(); stopScan(); try { navigator.vibrate?.(60); } catch {} lookupCode(code); }
    });
    if (scan === me) scanMsg('Barcode in den Rahmen halten');
  } catch (e) {
    if (scan === me) { scan = null; scanMsg(e && e.name === 'NotAllowedError' ? 'Kein Kamerazugriff. Erlaube ihn in den Einstellungen oder tippe die Nummer unten ein.' : e && e.message === 'lib' ? 'Scanner konnte nicht geladen werden. Tippe die Nummer unten ein.' : 'Kamera nicht verfügbar. Tippe die Nummer unten ein.'); }
  }
}
// Nach jedem Rendern: Scanner an die (evtl. neu erzeugte) Video-Fläche binden oder stoppen
function scanCheck() {
  const open = ui.sheet && ui.sheet.type === 'fScan', v = open && $('#fVideo');
  if (!open) return stopScan();
  if (v && (!scan || scan.video !== v) && !ui.sheet.done) { stopScan(); startScan(v); }
}

/* ---------- Open Food Facts ---------- */
// Packungsgröße aus OFF "quantity": "330 ml", "0,5 l", "33cl", "6 x 0,33 l" (→ 1 Stück), "1 kg"
function packSize(q) {
  const m = String(q || '').toLowerCase().replace(',', '.').match(/(?:\d+\s*[x×]\s*)?(\d+(?:\.\d+)?)\s*(ml|cl|l|g|kg)\b/); if (!m) return 0;
  const n = +m[1] * { ml: 1, cl: 10, l: 1000, g: 1, kg: 1000 }[m[2]]; return n >= 10 && n <= 5000 ? Math.round(n) : 0;
}
// Mengen-Chips: Packung aus OFF, bei Getränken typische Gefäße
function amtChips(f) {
  const ml = unitOf(f) === 'ml', out = [];
  if (f.pack) out.push([f.pack, `Ganze ${ml ? (f.pack >= 400 ? 'Flasche' : 'Dose/Flasche') : 'Packung'} · ${fmt(f.pack, 0)} ${unitOf(f)}`]);
  if (ml) {
    if ((kcalFrom(f) || 0) >= 150) out.push([20, 'Shot · 2 cl'], [40, 'Doppelt · 4 cl']);
    out.push([200, 'Glas · 200 ml'], [330, 'Dose · 330 ml'], [500, 'Flasche · 0,5 l'], [1000, 'Flasche · 1 l']);
  } else out.push(...[50, 100, 150, 200, 250].map(g => [g, g + ' g']));
  return out.filter((x, i, a) => a.findIndex(y => y[0] === x[0]) === i);
}
function fromOff(p) {
  const n = p.nutriments || {}, g = k => { const v = n[k + '_100g']; return v === undefined || v === '' || v === null || isNaN(+v) ? null : +v; };
  let k = g('energy-kcal'); if (k == null && g('energy') != null) k = g('energy') / 4.184;
  const str = x => !x ? '' : Array.isArray(x) ? str(x[0]) : typeof x === 'object' ? str(x.de || x.main || Object.values(x)[0]) : String(x);
  const v = { name: (str(p.product_name_de) || str(p.product_name) || str(p.generic_name)).trim(), brand: str(p.brands).split(',')[0].trim(), code: str(p.code),
    k, p: g('proteins'), c: g('carbohydrates'), f: g('fat'), su: g('sugars'), fi: g('fiber'), sa: g('salt'),
    serv: +p.serving_quantity || 0, servLabel: str(p.serving_size).trim().slice(0, 40), unit: /\d\s*(ml|cl|l)\b/i.test(str(p.quantity)) ? 'ml' : 'g', pack: packSize(str(p.quantity)), src: 'off' };
  if (v.k != null) v.k = Math.round(v.k * 10) / 10;
  return v;
}
const hasNut = v => kcalFrom(v) != null;
async function offFetch(url) {
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000);
  try { const r = await fetch(url, { signal: ctl.signal }); if (!r.ok && r.status !== 404) throw new Error('http'); return await r.json(); } finally { clearTimeout(to); }
}
async function lookupCode(code) {
  code = String(code).replace(/\D/g, '');
  if (code.length < 6) return toast('Bitte eine gültige Barcode-Nummer eingeben');
  if (ui.sheet) ui.sheet.done = true;
  const m = ui.sheet && ui.sheet.m != null ? ui.sheet.m : defMeal();
  const own = (S.foods || []).find(f => f.code === code);
  if (own) return openPortion(own, m);
  scanMsg(`Gefunden: ${code}. Suche Produkt…`);
  try {
    const d = await offFetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${OFF_FIELDS}`);
    if (!ui.sheet || ui.sheet.type !== 'fScan') return;
    if (d && d.status === 1 && d.product) {
      const v = fromOff({ ...d.product, code });
      if (v.name && hasNut(v)) return openPortion(v, m);
      return openFoodForm({ v, m, forEntry: true, hint: 'Produkt gefunden, aber ohne vollständige Nährwerte. Ergänze sie einmal von der Packung, dann kennt die App es beim nächsten Scan.' });
    }
    openFoodForm({ v: { code }, m, forEntry: true, hint: 'Nicht in der Datenbank. Trag es einmal von der Packung ein, beim nächsten Scan kennt die App es.' });
  } catch {
    if (!ui.sheet || ui.sheet.type !== 'fScan') return;
    openFoodForm({ v: { code }, m, forEntry: true, hint: 'Keine Verbindung zur Datenbank. Du kannst das Produkt selbst eintragen.' });
  }
}
// Live-Suche beim Tippen: Search-a-licious (für Suche gedacht), bei Fehler die klassische Suche (max. 10/min erlaubt)
const offCache = new Map(); let searchT, searchSeq = 0; const legacyHits = [];
const SEARCH_ERR = 'Online-Suche gerade nicht erreichbar. Versuch es gleich nochmal oder scanne den Barcode.';
async function searchSal(q, cat) {
  const url = qq => `https://search.openfoodfacts.org/search?q=${encodeURIComponent(qq)}&langs=de&page_size=30&fields=${OFF_FIELDS},product_name_de`;
  if (cat === 'drink') q += ' categories_tags:"en:beverages"';
  let d = await offFetch(url(`${q} countries_tags:"en:germany"`));
  if (!d || !Array.isArray(d.hits)) throw new Error('sal');
  if (!d.hits.length) d = await offFetch(url(q));
  return d.hits || [];
}
async function searchLegacy(q, cat) {
  const now = Date.now(); while (legacyHits.length && now - legacyHits[0] > 6e4) legacyHits.shift();
  if (legacyHits.length >= 8) throw new Error('limit');
  legacyHits.push(now);
  const d = await offFetch(`https://de.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=25${cat === 'drink' ? '&tagtype_0=categories&tag_contains_0=contains&tag_0=beverages' : ''}&fields=${OFF_FIELDS}`);
  return d.products || [];
}
function refreshList(s) { if (ui.sheet === s) { const el = $('#fList'); if (el) el.innerHTML = fList(s.q || ''); } }
async function searchOnline(now) {
  clearTimeout(searchT);
  const s = ui.sheet; if (!s || s.type !== 'fAdd') return;
  const q = (s.q || '').trim(), cat = s.cat || 'all', key = cat + ':' + q.toLowerCase();
  if (q.length < 2 || cat === 'dish') return;
  if (offCache.has(key)) { Object.assign(s, { res: offCache.get(key), resQ: key, busy: false, err: '' }); return refreshList(s); }
  if (!now) { searchT = setTimeout(() => searchOnline(true), 450); return; }
  const seq = ++searchSeq; s.busy = true; s.err = ''; refreshList(s);
  let list = null, err = '';
  try { list = await searchSal(q, cat); }
  catch { try { list = await searchLegacy(q, cat); } catch (e) { err = e && e.message === 'limit' ? 'Kurz warten, zu viele Suchen auf einmal.' : SEARCH_ERR; } }
  if (seq !== searchSeq || ui.sheet !== s) return;
  s.busy = false;
  if (list) { const res = list.map(fromOff).filter(v => v.name && hasNut(v)).slice(0, 20); offCache.set(key, res); Object.assign(s, { res, resQ: key, err: '' }); }
  else s.err = err;
  refreshList(s);
}

/* ---------- Gerichte (Richtwerte aus dishes.js) ---------- */
const norm = t => t.toLowerCase().replace(/ä|ae/g, 'a').replace(/ö|oe/g, 'o').replace(/ü|ue/g, 'u').replace(/ß/g, 'ss');
const dishFood = d => ({ name: d[0], serv: d[1], k: d[2], p: d[3], c: d[4], f: d[5], ...(d[9] ? { fi: d[9].fi, su: d[9].su, sa: d[9].sa, ndb: d[9].ndb } : {}), unit: d[7] || 'g', src: d[8] === 'usda' ? 'usda' : 'dish', dish: d[0] });
const builtin = () => [...(typeof BASICS !== 'undefined' ? BASICS : []), ...(typeof DISHES !== 'undefined' ? DISHES : [])];
function findDishes(qq, local, cat = 'all') {
  const words = norm(qq).split(/\s+/).filter(Boolean), have = new Set(local.map(f => f.dish).filter(Boolean));
  const okCat = d => cat === 'drink' ? d[7] === 'ml' : cat === 'dish' ? d[7] !== 'ml' && d[8] !== 'usda' : cat === 'food' ? d[7] !== 'ml' && d[8] === 'usda' : true;
  return builtin().filter(d => { const t = norm(d[0] + ' ' + (d[6] || '')); return okCat(d) && words.every(w => t.includes(w)) && !have.has(d[0]); })
    .sort((a, b) => words.length ? (norm(b[0]).startsWith(words[0]) ? 1 : 0) - (norm(a[0]).startsWith(words[0]) ? 1 : 0) : 0)
    .slice(0, words.length ? (cat === 'all' ? 10 : 25) : 300).map(dishFood);
}

/* ---------- Aktionen ---------- */
function addEntry(food, g, m, por) {
  const f = food.id ? S.foods.find(x => x.id === food.id) || keepFood(food) : keepFood(food);
  f.last = Date.now(); f.n = (f.n || 0) + 1;
  const v = {}; NUT.forEach(([k]) => { v[k] = f[k] != null ? f[k] : null; }); v.k = kcalFrom(f);
  S.meals = S.meals || [];
  S.meals.push({ id: uid(), day: ui.fDay || dayKey(Date.now()), m, foodId: f.id, name: f.name, brand: f.brand || '', unit: unitOf(f), g, ...(por ? { por } : {}), v, t: Date.now() });
  return v;
}
/* ---------- Von einem anderen Tag übernehmen ---------- */
const dayLabel = key => { const t = dayKey(Date.now()); return key === t ? 'Heute' : key === shiftDay(t, -1) ? 'Gestern' : key === shiftDay(t, -2) ? 'Vorgestern' : fmtDate(dayTs(key)); };
const dayRef = (key, rel) => key === shiftDay(rel, -1) ? 'von gestern' : 'vom ' + fmtDate(dayTs(key));
const mealOf = (key, m) => dayEntries(key).filter(e => m == null || (e.m || 0) === m);
function lastFilled(key, m) { for (let i = 1; i <= 14; i++) { const d = shiftDay(key, -i); if (mealOf(d, m).length) return d; } return null; }
function copyEntry(e, g, m) {
  const f = S.foods.find(x => x.id === e.foodId); if (f) { f.last = Date.now(); f.n = (f.n || 0) + 1; }
  const por = e.por ? Math.round(e.por * g / e.g * 100) / 100 : 0;
  S.meals.push({ id: uid(), day: ui.fDay || dayKey(Date.now()), m, foodId: e.foodId, name: e.name, brand: e.brand || '', unit: e.unit || 'g', g, ...(por ? { por } : {}), v: { ...e.v }, t: Date.now() });
}
function openCopy(from, m) {
  const to = ui.fDay || dayKey(Date.now());
  ui.sheet = { type: 'fCopy', to, from: from || lastFilled(to, m) || shiftDay(to, -1), m };
  copyReset(ui.sheet); render();
}
function copyReset(s) { s.sel = {}; mealOf(s.from, s.m).forEach(e => { s.sel[e.id] = { on: true, g: inVal(e.g) }; }); }
function copySum(s) {
  let n = 0, k = 0; mealOf(s.from, s.m).forEach(e => { const x = s.sel[e.id]; if (!x || !x.on) return; const g = num(x.g); if (g > 0) { n++; k += kcalFrom(per(e.v, g)) || 0; } });
  return { n, k };
}
function copyBtn(s) { const { n, k } = copySum(s); return n ? `${n} ${n === 1 ? 'Eintrag' : 'Einträge'} übernehmen · ${fmt(k, 0)} kcal` : 'Nichts ausgewählt'; }
function copyHTML(s) {
  const E = mealOf(s.from, s.m), canNext = shiftDay(s.from, 1) < s.to;
  return `<h2>${s.m == null ? 'Tag' : MEALS[s.m]} übernehmen</h2>
    <div class="muted small" style="margin-top:4px">Wird zu ${dayLabel(s.to) === 'Heute' ? 'heute' : dayLabel(s.to).toLowerCase() === 'gestern' ? 'gestern' : fmtDate(dayTs(s.to))} hinzugefügt. Häkchen weg oder Menge ändern, wenn's diesmal anders war.</div>
    <div class="row between daynav" style="margin-top:10px"><button class="icon-btn" data-a="fCopyDay" data-n="-1" aria-label="Früherer Tag">‹</button>
      <span class="grow" style="text-align:center"><b>Von ${dayLabel(s.from).replace(/^(Heute|Gestern|Vorgestern)$/, x => x.toLowerCase())}</b><div class="muted small">${fmtDate(dayTs(s.from))}</div></span>
      <button class="icon-btn" data-a="fCopyDay" data-n="1" aria-label="Späterer Tag" ${canNext ? '' : 'disabled'}>›</button></div>
    <div class="chips cats" style="margin:10px 0 4px"><button class="chip ${s.m == null ? 'on' : ''}" data-a="fCopyMeal" data-m="">Ganzer Tag</button>${MEALS.map((n, m) => `<button class="chip ${m === s.m ? 'on' : ''}" data-a="fCopyMeal" data-m="${m}">${n}</button>`).join('')}</div>
    ${E.length ? MEALS.map((name, m) => { const es = E.filter(e => (e.m || 0) === m); if (!es.length) return '';
      return `${s.m == null ? `<div class="section-title">${name}</div>` : ''}${es.map(e => { const x = s.sel[e.id] || { on: false, g: inVal(e.g) };
        return `<div class="cprow ${x.on ? '' : 'off'}" data-id="${e.id}"><button class="ck ${x.on ? 'on' : ''}" data-a="fCopyTog" data-id="${e.id}" role="checkbox" aria-checked="${x.on}" aria-label="${esc(e.name)} übernehmen">${x.on ? '✓' : ''}</button>
          <span class="grow"><b>${esc(e.name)}</b><br><small class="muted" id="cpk_${e.id}">${fmt(kcalFrom(per(e.v, num(x.g))) || 0, 0)} kcal${e.por ? ` · ${fmt(e.por * num(x.g) / e.g, 2)}× Portion` : ''}</small></span>
          <input class="cpg" data-n="cpg" data-id="${e.id}" inputmode="decimal" value="${esc(x.g)}" aria-label="Menge ${esc(e.name)}"><span class="muted small cpu">${e.unit || 'g'}</span></div>`; }).join('')}`; }).join('')
      : `<div class="muted small" style="margin:14px 4px">An diesem Tag ist ${s.m == null ? 'nichts' : 'für ' + MEALS[s.m] + ' nichts'} eingetragen.</div>`}
    <button class="big primary" id="fCopyGo" data-a="fCopyGo" ${copySum(s).n ? '' : 'disabled'}>${copyBtn(s)}</button>`;
}
function copyInput(t) {
  const s = ui.sheet, e = S.meals.find(x => x.id === t.dataset.id), x = s.sel[t.dataset.id]; if (!e || !x) return;
  x.g = t.value; const k = $('#cpk_' + e.id); if (k) k.textContent = `${fmt(kcalFrom(per(e.v, num(x.g))) || 0, 0)} kcal${e.por ? ` · ${fmt(e.por * num(x.g) / e.g, 2)}× Portion` : ''}`;
  const b = $('#fCopyGo'); if (b) { b.textContent = copyBtn(s); b.disabled = !copySum(s).n; }
}
function openPortion(food, m, entry) {
  const mode = food.serv && (!entry || entry.por) ? 'p' : 'g';
  const amt = entry ? (mode === 'p' ? entry.por : entry.g) : (mode === 'p' ? 1 : 100);
  ui.sheet = { type: 'fPortion', food, m, mode, amt: amtStr(amt), entryId: entry ? entry.id : null };
  render();
}
function openFoodForm(o) { ui.sheet = { type: 'fFood', ...o, v: { ...(o.v || {}) } }; render(); }
// Speichert ein Lebensmittel in der eigenen Liste (oder aktualisiert ein vorhandenes mit gleichem Barcode)
function keepFood(v) {
  S.foods = S.foods || [];
  let f = v.id ? S.foods.find(x => x.id === v.id) : v.code ? S.foods.find(x => x.code === v.code) : v.dish ? S.foods.find(x => x.dish === v.dish) : null;
  const data = { name: v.name, brand: v.brand || '', code: v.code || '', serv: v.serv || 0, servLabel: v.serv ? v.servLabel || '' : '', unit: v.unit || 'g', src: v.src || 'own', ...(v.dish ? { dish: v.dish } : {}), ...(v.pack ? { pack: v.pack } : {}) };
  NUT.forEach(([k]) => { data[k] = v[k] != null ? v[k] : null; });
  if (f) Object.assign(f, data); else { f = { id: uid(), ...data }; S.foods.push(f); }
  return f;
}
const readFoodForm = () => {
  const v = { ...(ui.sheet.v || {}) };
  v.name = $('#ffName').value.trim(); v.brand = $('#ffBrand').value.trim(); v.code = $('#ffCode').value.replace(/\D/g, '');
  NUT.forEach(([k]) => { v[k] = nOr($('#ff_' + k).value); });
  v.serv = num($('#ffServ').value);
  if (v.serv !== ((ui.sheet.v || {}).serv || 0)) v.servLabel = '';
  if (v.k == null) v.k = kcalFrom(v);
  return v;
};

Object.assign(ACT, {
  fDay: d => { ui.fDay = shiftDay(ui.fDay, +d.n); if (ui.fDay > dayKey(Date.now())) ui.fDay = dayKey(Date.now()); render(); },
  fToday: () => { ui.fDay = dayKey(Date.now()); render(); },
  fAdd: d => { ui.sheet = { type: 'fAdd', m: d.m != null ? +d.m : defMeal(), q: '' }; render(); const q = $('#fQ'); if (q) q.focus(); },
  fMeal: (d, el) => { ui.sheet.m = +d.m; el.parentNode.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === el)); if (ui.sheet.type === 'fAdd') refreshList(ui.sheet); },
  fScan: () => { const m = ui.sheet && ui.sheet.m != null ? ui.sheet.m : defMeal(); ui.sheet = { type: 'fScan', m }; render(); },
  fCodeGo: () => lookupCode($('#fCode').value),
  fPick: d => { const f = S.foods.find(x => x.id === d.id); if (f) openPortion(f, ui.sheet.m); },
  fPickDish: d => { const v = ui.sheet.dishes && ui.sheet.dishes[+d.i]; if (v) openPortion(v, ui.sheet.m); },
  fPickOff: d => { const v = ui.sheet.res && ui.sheet.res[+d.i]; if (v) openPortion(v, ui.sheet.m); },
  fCat: (d, el) => { const s = ui.sheet; s.cat = d.v; s.res = null; s.resQ = ''; s.err = ''; el.parentNode.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === el)); refreshList(s); searchOnline(true); },
  fQuick: (d, el) => {
    const s = ui.sheet, food = d.act === 'fPickOff' ? s.res && s.res[+d.i] : d.act === 'fPickDish' ? s.dishes && s.dishes[+d.i] : S.foods.find(x => x.id === d.id); if (!food) return;
    const g = food.serv || 100, v = addEntry(food, g, s.m, food.serv ? 1 : 0); save();
    s.added = (s.added || 0) + 1; el.classList.add('done'); el.innerHTML = '<b>✓</b>';
    toast(`${food.name}: ${fmt(g, 0)} ${unitOf(food)} · ${fmt(kcalFrom(per(v, g)) || 0, 0)} kcal zu ${MEALS[s.m]}`);
    const h = $('#fAddDone'); if (h) h.hidden = false;
  },
  fAddClose: () => { ui.sheet = null; render(); },
  fAvg: d => { ui.nAvg = +d.n; render(); },
  fSkip: () => { const key = ui.fDay || dayKey(Date.now()); S.nutri = S.nutri || {}; const k = S.nutri.skip = { ...(S.nutri.skip || {}) };
    if (k[key]) delete k[key]; else k[key] = 1; save(); render(); toast(k[key] ? 'Tag zählt nicht mehr in der Statistik' : 'Tag zählt wieder'); },
  fPlan: () => { const key = ui.fDay || dayKey(Date.now()); S.nutri = S.nutri || {}; const p = S.nutri.plan = { ...(S.nutri.plan || {}) };
    if (p[key]) delete p[key]; else p[key] = 1;
    Object.keys(p).forEach(k => { if (k < shiftDay(key, -60)) delete p[k]; });
    save(); render(); toast(p[key] ? `Gym vorgemerkt: ~${fmt(planKcal(), 0)} kcal mehr, vor allem Kohlenhydrate` : 'Vormerkung entfernt'); },
  fCopy: d => openCopy(d.from || null, d.m === '' || d.m == null ? null : +d.m),
  fCopyDay: d => { const s = ui.sheet, n = shiftDay(s.from, +d.n); if (n >= s.to) return; s.from = n; copyReset(s); render(); },
  fCopyMeal: d => { const s = ui.sheet; s.m = d.m === '' ? null : +d.m; if (!mealOf(s.from, s.m).length) s.from = lastFilled(s.to, s.m) || s.from; copyReset(s); render(); },
  fCopyTog: d => { const s = ui.sheet, x = s.sel[d.id]; if (!x) return; x.on = !x.on; render(); },
  fCopyGo: () => {
    const s = ui.sheet; let n = 0, k = 0;
    mealOf(s.from, s.m).forEach(e => { const x = s.sel[e.id]; const g = x && x.on ? Math.round(num(x.g) * 10) / 10 : 0; if (g > 0) { copyEntry(e, g, e.m || 0); n++; k += kcalFrom(per(e.v, g)) || 0; } });
    if (!n) return; ui.sheet = null; save(); render(); toast(`${n} ${n === 1 ? 'Eintrag' : 'Einträge'} übernommen · ${fmt(k, 0)} kcal`);
  },
  fRepeat: (d, el) => {
    const s = ui.sheet, e = S.meals.find(x => x.id === d.id); if (!e) return;
    copyEntry(e, e.g, s.m); save(); s.added = (s.added || 0) + 1; el.classList.add('done'); el.innerHTML = '<b>✓</b>';
    toast(`${e.name}: ${fmt(e.g, 0)} ${e.unit || 'g'} · ${fmt(kcalFrom(per(e.v, e.g)) || 0, 0)} kcal zu ${MEALS[s.m]}`);
    const h = $('#fAddDone'); if (h) h.hidden = false;
  },
  fRepeatEdit: d => {
    const e = S.meals.find(x => x.id === d.id); if (!e) return; const f = S.foods.find(x => x.id === e.foodId), m = ui.sheet.m;
    const food = { ...(f || {}), ...e.v, id: f ? f.id : undefined, name: e.name, brand: e.brand, unit: e.unit, serv: f ? f.serv : 0, servLabel: f ? f.servLabel : '', src: f ? f.src : 'own' };
    openPortion(food, m); const ps = ui.sheet; if (e.por && food.serv) { ps.mode = 'p'; ps.amt = amtStr(e.por); } else { ps.mode = 'g'; ps.amt = amtStr(e.g); } render();
  },
  fNewFood: () => openFoodForm({ v: { name: ui.sheet.q || '' }, m: ui.sheet.m, forEntry: true }),
  fUnit: d => { ui.sheet.v = { ...readFoodForm(), unit: d.u }; render(); },
  fSetG: d => { const s = ui.sheet; if (d.sw && s.mode !== d.sw) { s.mode = d.sw; s.amt = amtStr(+d.g); return render(); } s.amt = amtStr(+d.g); const el = $('#fG'); if (el) el.value = s.amt; updAmount(s); },
  fStep: d => { const s = ui.sheet, p = s.mode === 'p', cur = num($('#fG').value), st = p ? (cur < 1 || (cur === 1 && +d.d < 0) ? 0.5 : 1) : 10;
    const n = Math.max(p ? 0.5 : 0, Math.round((cur + st * +d.d) / st) * st); s.amt = amtStr(n); $('#fG').value = s.amt; updAmount(s); },
  fMode: d => { const s = ui.sheet; if (s.mode === d.v) return; const g = gramsOf({ ...s, amt: $('#fG').value });
    s.mode = d.v; s.amt = amtStr(d.v === 'p' ? Math.max(0.5, Math.round(g / s.food.serv * 2) / 2) : Math.round(g)); render(); },
  fSaveEntry: () => {
    const s = ui.sheet; s.amt = $('#fG').value; const g = Math.round(gramsOf(s) * 10) / 10; if (g <= 0) return toast('Bitte eine Menge eingeben');
    const por = s.mode === 'p' && s.food.serv ? num(s.amt) : 0;
    const v = {}; NUT.forEach(([k]) => { v[k] = s.food[k] != null ? s.food[k] : null; }); v.k = kcalFrom(s.food);
    S.meals = S.meals || [];
    let e = s.entryId && S.meals.find(x => x.id === s.entryId);
    if (e) { Object.assign(e, { g, m: s.m, v, name: s.food.name, brand: s.food.brand || '', unit: unitOf(s.food) }); if (por) e.por = por; else delete e.por; }
    else addEntry(s.food, g, s.m, por);
    ui.sheet = null; ui.view = 'food'; save(); render(); toast(e ? 'Gespeichert' : `${MEALS[s.m]}: ${fmt(kcalFrom(per(v, g)) || 0, 0)} kcal eingetragen`);
  },
  fEdit: d => {
    const e = S.meals.find(x => x.id === d.id); if (!e) return;
    const f = S.foods.find(x => x.id === e.foodId);
    openPortion({ ...(f || {}), ...e.v, id: f ? f.id : undefined, name: e.name, brand: e.brand, unit: e.unit, serv: f ? f.serv : 0, servLabel: f ? f.servLabel : '', src: f ? f.src : 'own' }, e.m || 0, e);
  },
  fDelEntry: async () => { const id = ui.sheet.entryId; if (!await ask('Eintrag löschen?', 'Löschen')) return; S.meals = S.meals.filter(x => x.id !== id); ui.sheet = null; save(); render(); },
  fEditFood: () => {
    const s = ui.sheet, f = s.food.id && S.foods.find(x => x.id === s.food.id);
    openFoodForm({ id: f ? f.id : undefined, v: { ...(f || s.food) }, m: s.m, entryId: s.entryId, g: s.g, forEntry: !s.entryId });
  },
  fSaveFood: () => {
    const s = ui.sheet, v = readFoodForm();
    if (!v.name) return toast('Bitte einen Namen eingeben');
    if (v.k == null) return toast('Bitte mindestens Kalorien oder Makros eintragen');
    if (v.code && S.foods.some(x => x.code === v.code && x.id !== s.id)) v.id = S.foods.find(x => x.code === v.code).id;
    if (s.id) v.id = s.id;
    v.src = 'own';
    const f = keepFood(v);
    // Bearbeitete Nährwerte gelten auch für den Eintrag, aus dem heraus bearbeitet wurde
    if (s.entryId) { const e = S.meals.find(x => x.id === s.entryId); if (e) { NUT.forEach(([k]) => { e.v[k] = f[k]; }); e.name = f.name; e.brand = f.brand; e.unit = f.unit; } }
    save();
    if (s.entryId) { const e = S.meals.find(x => x.id === s.entryId); return openPortion(f, s.m, e); }
    if (s.forEntry) return openPortion(f, s.m != null ? s.m : defMeal());
    ui.sheet = null; render(); toast('Gespeichert');
  },
  fDelFood: async () => { const id = ui.sheet.id; if (!await ask('Lebensmittel aus deiner Liste löschen? Einträge bleiben erhalten.', 'Löschen')) return; S.foods = S.foods.filter(f => f.id !== id); ui.sheet = null; save(); render(); },
  fAct: d => {
    const a = d.id && (S.acts || []).find(x => x.id === d.id);
    ui.sheet = a ? { type: 'fActS', id: a.id, type2: a.type, lvl: a.lvl, min: a.min ? String(a.min) : '', steps: a.steps ? String(a.steps) : '', km: a.km ? inVal(a.km) : '', kcal: String(a.kcal), name: a.name || '', kEd: true }
      : { type: 'fActS', type2: 'run', min: '', steps: '', km: '', kcal: '' };
    render();
  },
  fActType: d => { const s = ui.sheet; readAct(); const walkish = t => t === 'walk' || t === 'steps'; if (!(walkish(s.type2) && walkish(d.v))) s.lvl = null; s.type2 = d.v; if (!s.kEd) s.kcal = autoK(s); render(); },
  fActLv: d => { const s = ui.sheet; readAct(); s.lvl = d.v; s.kEd = false; s.kcal = autoK(s); render(); },
  fSaveAct: () => {
    const s = ui.sheet; readAct(); const k = num(s.kcal);
    if (!k) return toast(s.type2 === 'steps' ? 'Bitte Schritte oder kcal eintragen' : 'Bitte Dauer oder kcal eintragen');
    S.acts = S.acts || [];
    const L = actLv(s.type2, s.lvl);
    const data = { type: s.type2, min: num(s.min), steps: num(s.steps), kcal: Math.round(k), ...(L ? { lvl: L[0] } : {}), ...(s.type2 === 'steps' && num(s.km) ? { km: num(s.km) } : {}), ...(s.type2 === 'other' && s.name ? { name: s.name } : {}) };
    const a = s.id && S.acts.find(x => x.id === s.id);
    if (a) { Object.keys(a).forEach(x => { if (!['id', 'day', 't'].includes(x)) delete a[x]; }); Object.assign(a, data); }
    else S.acts.push({ id: uid(), day: ui.fDay || dayKey(Date.now()), t: Date.now(), ...data });
    ui.sheet = null; save(); render(); toast(sportOn() ? `+${fmt(k, 0)} kcal zum Tagesziel` : 'Aktivität gespeichert');
  },
  fDelAct: async () => { const id = ui.sheet.id; if (!await ask('Aktivität löschen?', 'Löschen')) return; S.acts = (S.acts || []).filter(a => a.id !== id); ui.sheet = null; save(); render(); },
  fCalc: () => {
    const n = { sex: 'm', ...(S.nutri ? { act: 1.55 } : { act: 1.2, sport: true }), goal: 'keep', ...(S.nutri || {}) }; delete n.target;
    if (!n.weight) n.weight = lastBodyKg() ? inVal(lastBodyKg()) : '';
    const r = calcNeed(n);
    ui.sheet = { type: 'fCalc', n, t: { ...(target() || r || {}) } }; render();
  },
  fCalcSet: d => { const n = ui.sheet.n;
    if (d.k === 'sport') { n.sport = d.v === '1'; if (n.sport && +n.act > 1.375) n.act = 1.2; if (!n.sport && +n.act < 1.375) n.act = 1.55; d = { k: '_', v: 0 }; }
    else n[d.k] = d.v; if (d.k === 'goal') delete ui.sheet.n.pct; const r = calcNeed(ui.sheet.n); if (r) ui.sheet.t = r; else readTargets(); render(); },
  fSaveTarget: () => {
    const t = {}; ['k', 'p', 'c', 'f'].forEach(k => { t[k] = num($('#ft_' + k).value); });
    if (!t.k) return toast('Bitte ein Kalorienziel eingeben');
    if (!t.p && !t.c && !t.f) { const w = num(ui.sheet.n.weight) || 75; t.p = Math.round(w * 1.8); t.f = Math.round(t.k * 0.25 / 9); t.c = Math.max(0, Math.round((t.k - t.p * 4 - t.f * 9) / 4)); }
    S.nutri = { ...ui.sheet.n, target: t }; ui.sheet = null; save(); render(); toast('Tagesziel gespeichert');
  }
});
// Gespeicherte Einträge aus der eingebauten Liste mit den aktuellen Werten abgleichen (z. B. Schätzwert → USDA)
let synced = false;
function syncBuiltin() {
  synced = true; const by = new Map(builtin().map(d => [d[0], d])); let ch = false;
  (S.foods || []).forEach(f => { const d = f.dish && f.src !== 'own' && by.get(f.dish); if (!d) return; const n = dishFood(d);
    if (n.src !== f.src || NUT.some(([k]) => (n[k] ?? null) !== (f[k] ?? null))) { NUT.forEach(([k]) => { f[k] = n[k] ?? null; }); f.src = n.src; ch = true; } });
  if (ch) save();
}
VIEWS.food = () => { if (!synced) syncBuiltin(); return viewFood(); };
const autoK = s => { const k = actKcal(s.type2, s.min, s.steps, s.lvl, s.km); return k ? String(k) : ''; };
function actHint(s) {
  const L = actLv(s.type2, s.lvl);
  if (!L) return 'Dafür gibt es keinen Richtwert. Trag die kcal von deiner Uhr oder deinem Gerät ein.';
  const src = `MET ${fmt(L[3], 1)} laut Compendium of Physical Activities (${L[4]})`;
  if (s.type2 === 'steps') { const km = stepsKm(s.steps, s.km);
    return `${km ? `${num(s.km) ? '' : '≈ '}${fmt(km, 1)} km, ≈ ${fmt(km / L[5] * 60, 0)} min bei ${L[2]}. ` : ''}${num(s.km) ? '' : `Strecke aus Schrittlänge ≈ 41,5 % deiner Größe (Faustregel). Genauer: km aus Health/Uhr eintragen. `}${src}, ${fmt(bodyKg(), 1)} kg, ohne Grundumsatz.`; }
  return `${src}, ${fmt(bodyKg(), 1)} kg, ohne Grundumsatz. Hast du einen genaueren Wert von der Uhr, trag ihn einfach ein.`;
}
const updAct = s => { if (!s.kEd) { s.kcal = autoK(s); const k = $('#faK'); if (k) k.value = s.kcal; } const h = $('#faHint'); if (h) h.textContent = actHint(s); };
function readAct() { const s = ui.sheet, a = $('#faAmt'), k = $('#faK'), n = $('#faName');
  if (a) { if (s.type2 === 'steps') s.steps = a.value; else s.min = a.value; } if (k) s.kcal = k.value; if (n) s.name = n.value.trim(); const km = $('#faKm'); if (km) s.km = km.value; }
function readTargets() { const s = ui.sheet; ['k', 'p', 'c', 'f'].forEach(k => { const el = $('#ft_' + k); if (el) s.t[k] = num(el.value); }); }

// Eingaben in den Ernährungs-Sheets (wird aus dem globalen input-Handler aufgerufen)
function foodInput(t) {
  const s = ui.sheet; if (!s) return false;
  if (t.id === 'fQ') { s.q = t.value; s.err = ''; refreshList(s); searchOnline(); return true; }
  if (t.id && t.id.startsWith('ft_')) { s.t[t.id.slice(3)] = num(t.value); return true; }
  if (t.id === 'fG') { s.amt = t.value; updAmount(s); return true; }
  if (t.dataset.n === 'cpg') { copyInput(t); return true; }
  if (t.dataset.n === 'act') { if (s.type2 === 'steps') s.steps = t.value; else s.min = t.value; updAct(s); return true; }
  if (t.dataset.n === 'actkm') { s.km = t.value; updAct(s); return true; }
  if (t.dataset.n === 'actk') { s.kcal = t.value; s.kEd = !!t.value; return true; }
  if (t.dataset.n === 'calc') {
    s.n[t.dataset.k] = t.value; const r = calcNeed(s.n);
    $('#fCalcOut').innerHTML = calcOut(r);
    if (r) { s.t = r; ['k', 'p', 'c', 'f'].forEach(k => { const el = $('#ft_' + k); if (el) el.value = r[k]; }); }
    return true;
  }
  return false;
}
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  if (e.target.id === 'fQ') { e.preventDefault(); e.target.blur(); searchOnline(true); }
  else if (e.target.id === 'fG') { e.preventDefault(); e.target.blur(); ACT.fSaveEntry(); }
  else if (e.target.id === 'fCode') { e.preventDefault(); lookupCode(e.target.value); }
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') stopScan(); else scanCheck(); });

// Zahlenfelder beim Antippen komplett markieren, damit man direkt überschreiben kann
document.addEventListener('focusin', e => {
  const t = e.target; if (!t.matches || !t.matches('#sheet input[inputmode="decimal"], #sheet input[inputmode="numeric"]')) return;
  setTimeout(() => { try { t.setSelectionRange(0, t.value.length); } catch {} }, 0);
  t.addEventListener('mouseup', ev => ev.preventDefault(), { once: true });
});
