(() => {
  'use strict';

  const L = Logic;
  const KEY = 'tagwerk-v1';
  const $ = (sel) => document.querySelector(sel);
  const app = $('#app');
  const sheet = $('#sheet');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const fmt = (key, opts) => L.dateOf(key).toLocaleDateString('de-DE', opts);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const pct = (r) => (r === null ? '–' : `${Math.round(r * 100)} %`);
  const clock = (ts) => new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const CHECK = '<span class="box"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 10.5l4.2 4.3L16.5 5.5" fill="none" stroke="#160a03" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';

  const QUOTES = [
    'Du musst keine Lust haben. Du musst nur anfangen.',
    'Kleine Haken, große Wirkung.',
    'Disziplin ist, dich heute um dein Ich von morgen zu kümmern.',
    'Einmal auslassen ist menschlich. Zweimal ist eine neue Gewohnheit.',
    'Der Snooze-Knopf hat noch niemanden weitergebracht.',
    'Nicht perfekt, aber jeden Tag.',
    'Das Schwerste am Training ist der Weg zur Tür.',
    'Wer den Morgen gewinnt, hat den halben Tag in der Tasche.',
    'Fortschritt fühlt sich oft langweilig an. Mach trotzdem weiter.',
    'Dein Handy kann warten. Dein Tag nicht.',
    'Motivation startet dich, Routine trägt dich.',
    'Ein Glas Wasser ist der leichteste Sieg des Tages.',
  ];

  let state = null;
  let broken = false;
  let tab = 'today';
  let month = null;         // angezeigter Monat im Dashboard, 'YYYY-MM'
  let sheetKey = null;
  let addingSport = null;   // Tag, für den gerade eine neue Sportart eingetippt wird
  let lastProgress = 0;
  let phase = '';

  // ---------- Speichern ----------
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state = L.parseBackup(raw);
  } catch {
    broken = true; // Nichts überschreiben, bevor die Person entschieden hat.
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      toast('Speichern fehlgeschlagen: Der Speicher ist voll oder gesperrt.');
    }
  }

  const today = () => L.today();
  const day = (key) => (state.days[key] ||= {});

  // Änderung ausführen, speichern, zeichnen und Fortschritt feiern.
  function commit(change, key = today()) {
    const before = L.stats(state);
    const wasPerfect = L.evaluate(state, key).perfect;
    change();
    save();
    const after = L.stats(state);
    render(after);
    const had = new Set(before.badges.filter((b) => b.earned).map((b) => b.id));
    const fresh = after.badges.filter((b) => b.earned && !had.has(b.id));
    const gain = after.xp - before.xp;
    const messages = [];
    if (after.level > before.level) messages.push(`Level ${after.level} erreicht: ${after.rank}!`);
    for (const b of fresh) messages.push(`${b.icon} Abzeichen: ${b.name}`);
    if (!wasPerfect && L.evaluate(state, key).perfect) messages.push('☀️ Perfekter Tag!');
    if (after.weeksMet > before.weeksMet) messages.push('Wochenziel Sport geschafft!');
    if (messages.length) { toast(`${messages.join(' · ')}  +${Math.max(0, gain)} XP`, 3800); confetti(); }
    else if (gain > 0) toast(`+${gain} XP`, 1300);
  }

  // ---------- Bausteine ----------
  function check({ act, key, id, on, icon, title, sub, disabled, cls = '' }) {
    return `<button class="task ${cls}" id="${sheetKey === key ? 'sheet-' : ''}${act}-${id}" role="checkbox" aria-checked="${!!on}" data-act="${act}" data-key="${key}" data-id="${id}" ${disabled ? 'disabled' : ''}>
      ${icon ? `<span class="ico" aria-hidden="true">${icon}</span>` : ''}
      <span class="txt"><span>${title}</span>${sub ? `<span class="small muted" data-sub="${id}">${sub}</span>` : ''}</span>${CHECK}</button>`;
  }

  function wakeText(key) {
    const status = L.wakeStatus(state, key);
    const w = L.wakeWindow(state, key);
    if (status === 'done') {
      const min = Math.round((state.days[key].wake - w.at) / 60000);
      const when = clock(state.days[key].wake);
      if (w.unlimited || Math.abs(min) > 600) return `Aufgestanden um ${when}`;
      return min <= 0 ? `Um ${when} – ${min === 0 ? 'direkt mit dem Wecker' : 'noch vor dem Wecker'}` : `Um ${when} – ${plural(min, 'Minute', 'Minuten')} nach dem Wecker`;
    }
    if (status === 'early') return `Wecker um ${clock(w.at)} · abhakbar ab ${clock(w.from)}`;
    if (status === 'missed') return `Zeitfenster war ${clock(w.at)} bis ${clock(w.to)}`;
    if (w.unlimited) return 'Heute ohne Zeitlimit';
    const now = Date.now();
    if (now < w.at) return `Wecker um ${clock(w.at)} · abhakbar bis ${clock(w.to)}`;
    const left = Math.max(0, Math.ceil((w.to - now) / 1000));
    return `Noch ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} Minuten zum Abhaken`;
  }

  function taskList(key) {
    const e = L.evaluate(state, key);
    const d = state.days[key] || {};
    const locked = !L.canEdit(state, key);
    const cfg = state.settings;
    const subs = {
      news: 'News & Wirtschaft',
      social: `Höchstens ${cfg.socialLimit} Minuten`,
      gaming: d.company ? 'Zählt, weil du in Gesellschaft gespielt hast' : `Höchstens ${cfg.gamingLimit} Minuten`,
    };
    return `<div class="tasks">${L.HABITS.filter((h) => e.ids.includes(h.id)).map((h) => {
      if (h.id === 'wake') {
        const status = L.wakeStatus(state, key);
        const open = status === 'open' && key === today();
        return check({ act: 'wake', key, id: 'wake', on: e.done.wake, icon: h.icon, title: status === 'missed' ? 'Aufstehen verpasst' : h.name, sub: wakeText(key), disabled: !open, cls: open ? 'open' : '' });
      }
      const row = check({ act: 'habit', key, id: h.id, on: e.done[h.id], icon: h.icon, title: h.name, sub: subs[h.id], disabled: locked || (h.id === 'gaming' && d.company) });
      return h.id === 'gaming' ? row + check({ act: 'habit', key, id: 'company', on: d.company, title: 'In Gesellschaft gespielt', disabled: locked, cls: 'sub' }) : row;
    }).join('')}</div>`;
  }

  const sportById = (id) => state.sports.find((s) => s.id === id) || { name: 'Unbekannt', icon: '🏅' };

  function sportPicker(key) {
    const done = state.days[key]?.sport || [];
    const locked = !L.canEdit(state, key);
    const chips = done.map((id) => {
      const s = sportById(id);
      return `<span class="chip ${locked ? 'plain' : ''}">${esc(s.icon)} ${esc(s.name)}${locked ? '' : `<button data-act="unsport" data-key="${key}" data-id="${esc(id)}" aria-label="${esc(s.name)} entfernen">×</button>`}</span>`;
    }).join('');
    if (locked) return chips ? `<div class="chips">${chips}</div>` : '<p class="muted">Kein Sport eingetragen.</p>';
    const options = state.sports.filter((s) => !s.hidden && !done.includes(s.id)).map((s) => `<option value="${esc(s.id)}">${esc(s.icon)} ${esc(s.name)}</option>`).join('');
    return `${chips ? `<div class="chips">${chips}</div>` : ''}
      <select data-change="sport" data-key="${key}" aria-label="Sportart auswählen">
        <option value="">${done.length ? 'Weitere Sportart …' : 'Welchen Sport hast du gemacht?'}</option>${options}<option value="+">＋ Neue Sportart …</option>
      </select>
      ${addingSport === key ? `<form class="inline" data-submit="newsport" data-key="${key}"><input name="name" maxlength="40" placeholder="z. B. Schwimmen" aria-label="Name der neuen Sportart" autocomplete="off" required><button class="btn primary">Hinzufügen</button></form>` : ''}`;
  }

  // ---------- Heute ----------
  const xy = (a, r) => `${(170 + r * Math.cos(a)).toFixed(1)} ${(152 - r * Math.sin(a)).toFixed(1)}`;

  function hero(e, s) {
    const p = e.total ? e.count / e.total : 0;
    const gap = 0.1;
    const step = Math.PI / e.total;
    const segs = Array.from({ length: e.total }, (_, i) => {
      const a1 = Math.PI - i * step - gap / 2;
      const a2 = Math.PI - (i + 1) * step + gap / 2;
      return `<path class="seg ${i < e.count ? 'on' : ''}" d="M${xy(a1, 128)} A128 128 0 0 1 ${xy(a2, 128)}"/>`;
    }).join('');
    const rays = Array.from({ length: 11 }, (_, i) => {
      const a = Math.PI * (i + 0.5) / 11;
      return `<path d="M${(170 + 58 * Math.cos(a)).toFixed(1)} ${(82 - 58 * Math.sin(a) * 0.9).toFixed(1)}L${(170 + 74 * Math.cos(a)).toFixed(1)} ${(82 - 74 * Math.sin(a) * 0.9).toFixed(1)}"/>`;
    }).join('');
    const headline = e.perfect ? 'Alles geschafft!' : e.free ? 'Freier Tag' : `${e.count} von ${e.total} erledigt`;
    return `<section class="hero ${e.perfect ? 'perfect' : ''}" aria-label="${headline}">
      <svg viewBox="0 0 340 152" aria-hidden="true">
        <defs>
          <linearGradient id="dawn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#34508a"/><stop offset=".6" stop-color="#c2583f"/><stop offset="1" stop-color="#ffb056"/></linearGradient>
          <clipPath id="hz"><rect width="340" height="152"/></clipPath>
        </defs>
        <rect class="sky" width="340" height="152" fill="url(#dawn)" style="opacity:${0.18 + lastProgress * 0.82}" data-to="${0.18 + p * 0.82}"/>
        ${segs}
        <g class="rays" stroke="#ffe3b8" stroke-width="4" stroke-linecap="round">${rays}</g>
        <g clip-path="url(#hz)"><g class="sun" style="transform:translateY(${sunY(lastProgress)}px)" data-y="${sunY(p)}"><circle cx="170" cy="82" r="60" fill="#ffc36b" opacity=".22"/><circle cx="170" cy="82" r="46" fill="#ffca75"/></g></g>
      </svg>
      <div class="ground"><div><strong>${headline}</strong><span class="small muted">${nudge(e, s)}</span></div>
      <div class="flame"><b class="num">🔥 ${s.streak}</b>${s.streak === 1 ? 'Tag' : 'Tage'} Serie</div></div></section>`;
  }
  const sunY = (p) => Math.round(92 * (1 - p));

  function nudge(e, s) {
    const missing = e.total - 1 - e.count;
    if (e.perfect) return 'Stark. Genau so baut man Gewohnheiten.';
    if (e.free) return 'Heute zählt nichts gegen dich.';
    if (e.ok) return s.streak > 1 ? 'Serie gesichert. Einer fehlt zum perfekten Tag.' : 'Einer fehlt zum perfekten Tag.';
    if (s.streak > 0) return `Noch ${missing}, dann ist deine Serie sicher.`;
    return `Noch ${missing}, dann startet deine Serie.`;
  }

  function levelRing(s) {
    const c = 2 * Math.PI * 20;
    return `<div class="level"><span><b>${esc(s.rank)}</b><br><span class="muted num">${s.xp - s.from} / ${s.to - s.from} XP</span></span>
      <svg viewBox="0 0 46 46" role="img" aria-label="Level ${s.level}"><circle cx="23" cy="23" r="20" fill="none" stroke="#4a2b1c" stroke-width="5"/><circle cx="23" cy="23" r="20" fill="none" stroke="#e76624" stroke-width="5" stroke-linecap="round" stroke-dasharray="${Math.max(0.01, c * s.progress)} ${c}" transform="rotate(-90 23 23)"/><text x="23" y="28.5" text-anchor="middle">${s.level}</text></svg></div>`;
  }

  function weekDots(w) {
    if (!w.target) return '';
    return `<div class="dots" role="img" aria-label="${w.count} von ${w.target} Sporttagen">${Array.from({ length: Math.max(w.target, w.count) }, (_, i) => `<i class="${i < w.count ? 'on' : ''}"></i>`).join('')}</div>`;
  }
  function weekText(w) {
    if (!w.target) return 'Diese Woche frei';
    return `${w.count} von ${w.target} Tagen diese Woche`;
  }

  const freeSwitch = (key, label, sub, disabled) => `<div class="row"><span>${label}${sub ? `<br><span class="small muted">${sub}</span>` : ''}</span><button class="switch" role="switch" aria-checked="${!!state.days[key]?.free}" aria-label="${label}" data-act="free" data-key="${key}" ${disabled ? 'disabled' : ''}></button></div>`;

  function untilText(key) {
    const w = L.wakeWindow(state, key);
    return w.unlimited ? 'Kein Zeitlimit zum Aufstehen' : `Aufstehen bis spätestens ${clock(w.to)}`;
  }

  function tomorrowCard() {
    const key = L.addDays(today(), 1);
    const plan = L.planOf(state, key);
    const h = new Date().getHours();
    const evening = h >= 19 || h < L.DAY_START_HOUR;
    return `<section class="card ${evening ? 'evening' : ''}"><header><h2>Morgen planen</h2><span class="small muted">${fmt(key, { weekday: 'long', day: 'numeric', month: 'long' })}</span></header>
      ${state.days[key]?.free ? '' : `<div class="row"><span>Wecker<br><span class="small muted" id="until">${untilText(key)}</span></span><input class="bigtime" type="time" min="03:00" value="${plan.alarm}" data-change="alarm" data-key="${key}" aria-label="Weckzeit für morgen"></div>
      ${L.isWeekend(key) ? `<div class="row"><span>Zeitfenster</span><div class="seg-ctl"><button data-act="win" data-key="${key}" data-id="30" aria-pressed="${plan.win === 30}">30 Min.</button><button data-act="win" data-key="${key}" data-id="0" aria-pressed="${plan.win === 0}">Unbegrenzt</button></div></div>` : ''}`}
      ${freeSwitch(key, 'Morgen ist frei')}
      <p class="small muted">Den Wecker selbst stellst du in der Uhr-App. Ab morgen früh lässt sich die Zeit hier nicht mehr ändern.</p></section>`;
  }

  function viewToday(s) {
    const key = s.today;
    const e = L.evaluate(state, key);
    const quote = QUOTES[Math.floor(L.dateOf(key).getTime() / 864e5) % QUOTES.length];
    return `<div class="head"><h1>${fmt(key, { weekday: 'long' })},<br>${fmt(key, { day: 'numeric', month: 'long' })}</h1>${levelRing(s)}</div>
      ${hero(e, s)}
      <section class="card"><header><h2>Routine</h2>${e.free ? '<span class="small muted">Heute freiwillig</span>' : ''}</header>${taskList(key)}
      ${key === state.start && !e.free ? '<p class="small muted">Das Aufstehen zählt ab morgen, denn die Weckzeit wird immer am Vorabend festgelegt.</p>' : ''}</section>
      <section class="card"><header><h2>Sport</h2><span class="small muted">${weekText(s.week)}</span></header>${weekDots(s.week)}${sportPicker(key)}</section>
      ${tomorrowCard()}
      <section class="card">${freeSwitch(key, 'Heute ist frei', 'Urlaub, krank oder einfach Pause')}</section>
      <p class="quote">${quote}</p>`;
  }

  // ---------- Dashboard ----------
  function calendar(s) {
    month ||= s.today.slice(0, 7);
    const first = `${month}-01`;
    const [y, m] = month.split('-').map(Number);
    const last = L.keyOf(new Date(y, m, 0, 12));
    const lead = (L.dateOf(first).getDay() + 6) % 7;
    const cells = L.range(first, last).map((k) => {
      const n = Number(k.slice(8));
      if (k < state.start) return `<span class="off">${n}</span>`;
      const e = L.evaluate(state, k);
      const future = k > s.today;
      const lvl = Math.round(e.count / e.total * 5);
      const cls = e.free ? 'free' : future ? 'future' : `h${e.count && !lvl ? 1 : lvl}`;
      const label = `${fmt(k, { day: 'numeric', month: 'long' })}: ${e.free ? 'frei' : future ? 'noch offen' : `${e.count} von ${e.total} erledigt`}${e.sport.length ? ', Sport' : ''}`;
      return `<button class="${cls} ${k === s.today ? 'is-today' : ''} ${e.sport.length ? 'sp' : ''}" data-act="day" data-key="${k}" aria-label="${label}">${n}</button>`;
    }).join('');
    return `<section class="card"><header><h2>${fmt(first, { month: 'long', year: 'numeric' })}</h2><div class="monthnav">
      <button data-act="month" data-id="-1" aria-label="Voriger Monat" ${month <= state.start.slice(0, 7) ? 'disabled' : ''}>‹</button><button data-act="month" data-id="1" aria-label="Nächster Monat">›</button></div></header>
      <div class="cal">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d) => `<span class="wd">${d}</span>`).join('')}${'<span></span>'.repeat(lead)}${cells}</div>
      <div class="legend"><span>0 ${[0, 1, 2, 3, 4, 5].map((i) => `<i class="h${i}"></i>`).join('')} alles</span><span><i class="free"></i> frei</span><span><i class="dot"></i> Sport</span></div></section>`;
  }

  function sportWeeks(s) {
    const weeks = s.weeks.slice(-8);
    const cols = weeks.map((w) => `<div class="col"><span class="num">${w.met ? '✓ ' : ''}${w.count}</span><i style="height:${w.count * 18}px"></i></div>`).join('');
    const labels = weeks.map((w) => `<span>${fmt(w.monday, { day: 'numeric', month: 'numeric' })}<br>${w.target ? `Ziel ${w.target}` : 'frei'}</span>`).join('');
    return `<section class="card"><header><h2>Sporttage pro Woche</h2><span class="small muted">${s.weekStreak > 1 ? `${s.weekStreak} Wochen in Folge geschafft` : 'ab Montag'}</span></header>
      <div class="weeks">${cols}</div><div class="weeklabels num">${labels}</div></section>`;
  }

  const hbar = (name, r, value, color = '') => `<div class="hbar"><span class="nm">${name}</span><span class="tr">${r === null || r === 0 ? '' : `<i style="width:${r * 100}%;${color}"></i>`}</span><b class="num">${value}</b></div>`;

  function viewStats(s) {
    const kinds = Object.entries(s.sports).sort((a, b) => b[1] - a[1]);
    const top = kinds.length ? kinds[0][1] : 1;
    const delay = s.wakeDelay === null ? '–' : `${s.wakeDelay > 0 ? '+' : ''}${String(s.wakeDelay).replace('-', '−')} Min.`;
    return `<div class="head"><h1>Dashboard</h1></div>
      <section class="card"><div class="lvl">Level ${s.level}: ${esc(s.rank)}</div><div class="xpbar"><i style="width:${s.progress * 100}%"></i></div><span class="small muted num">Noch ${s.to - s.xp} XP bis Level ${s.level + 1} · ${s.xp.toLocaleString('de-DE')} XP gesamt</span></section>
      <div class="tiles">
        <div class="tile"><span class="small muted">Aktuelle Serie</span><b>🔥 ${s.streak}</b><span class="small muted">Rekord: ${plural(s.best, 'Tag', 'Tage')}</span></div>
        <div class="tile"><span class="small muted">Routine erfüllt</span><b>${pct(s.rate)}</b><span class="small muted">${s.rate === null ? 'ab morgen berechnet' : 'letzte 30 Tage, ohne freie'}</span></div>
        <div class="tile"><span class="small muted">Perfekte Tage</span><b>${s.perfect}</b><span class="small muted">${plural(s.freeDays, 'freier Tag', 'freie Tage')}</span></div>
        <div class="tile"><span class="small muted">Aufstehen im Schnitt</span><b>${delay}</b><span class="small muted">zum Wecker, 30 Tage</span></div>
      </div>
      ${calendar(s)}
      <section class="card"><header><h2>Quote je Gewohnheit</h2><span class="small muted">letzte 30 Tage</span></header>
        ${s.rate === null ? '<p class="muted">Hier siehst du ab morgen, was gut läuft und was nicht.</p>' : s.habitRates.map((h) => hbar(h.short, h.rate, pct(h.rate))).join('')}</section>
      ${sportWeeks(s)}
      <section class="card"><header><h2>Deine Sportarten</h2><span class="small muted">Anzahl Tage</span></header>
        ${kinds.length ? kinds.map(([id, n]) => hbar(`${esc(sportById(id).icon)} ${esc(sportById(id).name)}`, n / top, n, '--c:var(--sport)')).join('') : '<p class="muted">Noch kein Sport eingetragen.</p>'}</section>
      <section class="card"><header><h2>Abzeichen</h2><span class="small muted">${s.badges.filter((b) => b.earned).length} von ${s.badges.length}</span></header>
        <div class="badges">${s.badges.map((b) => `<div class="badge ${b.earned ? 'earned' : 'locked'}"><span class="em" aria-hidden="true">${b.icon}</span><b>${b.name}</b>${b.desc}${b.earned ? '' : `<br><span class="muted num">${b.value} / ${b.target}</span>`}</div>`).join('')}</div></section>`;
  }

  // ---------- Einstellungen ----------
  function freeRanges() {
    const keys = Object.keys(state.days).filter((k) => k > today() && state.days[k].free).sort();
    const out = [];
    for (const k of keys) {
      const r = out[out.length - 1];
      if (r && L.addDays(r[1], 1) === k) r[1] = k; else out.push([k, k]);
    }
    return out;
  }

  function viewMore() {
    const c = state.settings;
    const time = (id, label) => `<div class="row"><label for="${id}">${label}</label><input id="${id}" type="time" min="03:00" value="${c[id]}" data-change="setting" data-id="${id}"></div>`;
    const num = (id, label, lo, hi) => `<div class="row"><label for="${id}">${label}</label><input id="${id}" type="number" inputmode="numeric" min="${lo}" max="${hi}" value="${c[id]}" data-change="setting" data-id="${id}"></div>`;
    const d = { day: 'numeric', month: 'short', year: 'numeric' };
    const tomorrow = L.addDays(today(), 1);
    return `<div class="head"><h1>Einstellungen</h1></div>
      <section class="card"><h2>Wecker</h2><p class="small muted">Gilt, wenn du am Vorabend nichts anderes einstellst.</p>${time('alarmWeek', 'Montag bis Freitag')}${time('alarmWeekend', 'Samstag und Sonntag')}</section>
      <section class="card"><h2>Ziele und Limits</h2>${num('goal', 'Sporttage pro Woche', 1, 7)}${num('socialLimit', 'Social Media, Minuten am Tag', 0, 1440)}${num('gamingLimit', 'Gaming, Minuten am Tag', 0, 1440)}</section>
      <section class="card"><h2>Urlaub eintragen</h2><form data-submit="vacation"><div class="inline"><label class="field">Von<input type="date" name="from" required min="${today()}" value="${tomorrow}"></label><label class="field">Bis<input type="date" name="to" required min="${today()}" value="${tomorrow}"></label></div><button class="btn wide" style="margin-top:10px">Als frei markieren</button></form>
        ${freeRanges().map(([a, b]) => `<div class="row"><span>${fmt(a, d)}${a === b ? '' : ` bis ${fmt(b, d)}`}</span><button class="btn" data-act="unvacation" data-key="${a}" data-id="${b}">Aufheben</button></div>`).join('')}</section>
      <section class="card"><h2>Sportarten</h2>${state.sports.filter((s) => !s.hidden).map((s) => `<div class="row"><span>${esc(s.icon)} ${esc(s.name)}</span><button class="btn" data-act="hidesport" data-id="${esc(s.id)}" aria-label="${esc(s.name)} aus der Auswahl entfernen">Entfernen</button></div>`).join('')}
        <form class="inline" data-submit="newsport"><input name="name" maxlength="40" placeholder="Neue Sportart" aria-label="Name der neuen Sportart" autocomplete="off" required><button class="btn">Hinzufügen</button></form></section>
      <section class="card"><header><h2>Deine Daten</h2></header><p class="small muted" style="margin-bottom:12px">Alles liegt nur auf diesem iPhone. Löschst du die App, sind die Daten weg. Sichere sie ab und zu, zum Beispiel in „Dateien“.</p>
        <div class="actions"><button class="btn primary" data-act="export">Sicherung speichern</button><button class="btn" data-act="import">Sicherung laden</button><button class="btn danger" data-act="reset">Alles löschen</button></div></section>
      <section class="card small muted"><h2 style="color:var(--text)">So wird gezählt</h2><p>Ein Tag geht bis 3 Uhr nachts. Für die Serie darf höchstens ein Punkt am Tag fehlen. Freie Tage unterbrechen sie nicht und senken das Sportziel der Woche anteilig. Vergessene Haken kannst du im Dashboard ${L.EDIT_DAYS} Tage lang nachtragen, nur das Aufstehen nicht.</p>
      <p style="margin-top:8px">XP: Aufstehen 30, Limits je 20, Updates und Wasser je 10, Sport ${L.XP_SPORT}, perfekter Tag ${L.XP_PERFECT}, Wochenziel ${L.XP_WEEK}.</p></section>`;
  }

  // ---------- Start ----------
  const installed = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const installNote = () => (installed() ? '' : '<p class="note"><b>Zuerst installieren:</b> in Safari auf Teilen tippen, dann „Zum Home-Bildschirm“. Öffne die App danach nur noch über das Symbol, denn Safari und die installierte App speichern getrennt.</p>');

  function viewWelcome() {
    return `<div class="welcome">${broken ? '<p class="note">Die gespeicherten Daten konnten nicht gelesen werden. Lade eine Sicherung oder fang neu an. Beim Neustart werden die alten Daten ersetzt.</p>' : ''}${installNote()}
      <img src="icons/icon-192.png" width="84" height="84" alt="" style="border-radius:20px"><h1>Tagwerk</h1><p class="muted">Mit jedem Haken geht die Sonne ein Stück weiter auf. Wann klingelt normalerweise dein Wecker?</p>
      <form class="card" data-submit="start"><div class="row"><label for="w1">Montag bis Freitag</label><input id="w1" type="time" name="week" value="07:00" min="03:00" required></div><div class="row"><label for="w2">Samstag und Sonntag</label><input id="w2" type="time" name="weekend" value="09:00" min="03:00" required></div>
      <button class="btn primary wide" style="margin-top:12px">Los geht’s</button></form>
      <button class="btn wide" data-act="import">Sicherung laden</button></div>`;
  }

  // ---------- Tagesdetails ----------
  function renderSheet() {
    if (!sheetKey) return;
    const key = sheetKey;
    const e = L.evaluate(state, key);
    const future = key > today();
    const editable = L.canEdit(state, key);
    sheet.innerHTML = `<div class="top"><h2>${fmt(key, { weekday: 'long', day: 'numeric', month: 'long' })}</h2><button class="btn" data-act="close">Fertig</button></div>
      ${future ? '' : `<p class="muted">${e.count} von ${e.total} erledigt · ${e.xp} XP${editable ? '' : ' · nicht mehr änderbar'}</p>${taskList(key)}<h3>Sport</h3>${sportPicker(key)}`}
      <div style="margin-top:12px">${freeSwitch(key, 'Freier Tag', '', !future && !editable)}</div>`;
  }

  // ---------- Zeichnen ----------
  function render(s) {
    const focus = document.activeElement?.id;
    $('#tabs').hidden = !state;
    if (!state) { app.innerHTML = viewWelcome(); return; }
    if (L.freeze(state)) save();
    s ||= L.stats(state);
    app.innerHTML = tab === 'today' ? viewToday(s) : tab === 'stats' ? viewStats(s) : viewMore();
    for (const b of document.querySelectorAll('#tabs button')) {
      if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    }
    renderSheet();
    if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
    phase = phaseNow();
    const sun = $('.sun');
    if (sun) {
      sun.getBoundingClientRect(); // Startposition festhalten, damit die Sonne von dort aus aufsteigt
      sun.style.transform = `translateY(${sun.dataset.y}px)`;
      const sky = $('.sky');
      sky.style.opacity = sky.dataset.to;
      const e = L.evaluate(state, s.today);
      lastProgress = e.count / e.total;
    }
  }

  // Zustand, bei dessen Wechsel neu gezeichnet werden muss.
  const phaseNow = () => `${today()} ${L.wakeStatus(state, today())} ${new Date().getHours() >= 19}`;
  function tick() {
    if (!state || document.hidden) return;
    if (phase !== phaseNow()) {
      // Nicht neu zeichnen, solange gerade ein Auswahlrad oder eine Tastatur offen ist.
      if (!document.activeElement?.matches('input, select')) render();
      return;
    }
    const sub = app.querySelector('.task.open [data-sub="wake"]');
    if (sub) sub.textContent = wakeText(today());
  }
  setInterval(tick, 1000);
  document.addEventListener('visibilitychange', tick);

  // ---------- Aktionen ----------
  const actions = {
    tab(el) { tab = el.dataset.tab; month = null; addingSport = null; render(); scrollTo(0, 0); },
    habit({ dataset: { key, id } }) {
      if (!L.canEdit(state, key)) return render();
      commit(() => { const d = day(key); d[id] = !d[id]; }, key);
    },
    wake({ dataset: { key } }) {
      if (L.wakeStatus(state, key) !== 'open') return render();
      commit(() => L.checkWake(state, key), key);
    },
    free({ dataset: { key } }) {
      if (key <= today() && !L.canEdit(state, key)) return render();
      commit(() => { const d = day(key); d.free = !d.free; }, key);
    },
    win({ dataset: { key, id } }) {
      if (!L.setPlan(state, key, { win: Number(id) })) toast('Das geht nur bis zum Vorabend.');
      save(); render();
    },
    unsport({ dataset: { key, id } }) {
      if (L.canEdit(state, key)) commit(() => { day(key).sport = day(key).sport.filter((s) => s !== id); }, key);
    },
    day({ dataset: { key } }) { sheetKey = key; renderSheet(); sheet.showModal(); },
    close() { sheet.close(); },
    month({ dataset: { id } }) {
      const [y, m] = month.split('-').map(Number);
      month = L.keyOf(new Date(y, m - 1 + Number(id), 1, 12)).slice(0, 7);
      render();
    },
    unvacation({ dataset: { key, id } }) { commit(() => { for (const k of L.range(key, id)) day(k).free = false; }); },
    hidesport({ dataset: { id } }) { sportById(id).hidden = true; save(); render(); },
    async export() {
      const file = new File([JSON.stringify(state)], `tagwerk-${today()}.json`, { type: 'application/json' });
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file);
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    },
    import() {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.onchange = async () => {
        if (!input.files[0]) return;
        try {
          const next = L.parseBackup(await input.files[0].text());
          if (state && !confirm('Die jetzigen Daten durch die Sicherung ersetzen?')) return;
          state = next; broken = false; tab = 'today';
          save(); render(); toast('Sicherung geladen');
        } catch { toast('Diese Datei ist keine gültige Sicherung.'); }
      };
      input.click();
    },
    reset() {
      if (!confirm('Wirklich alle Daten löschen? Das lässt sich nicht rückgängig machen.')) return;
      localStorage.removeItem(KEY);
      state = null; tab = 'today'; lastProgress = 0;
      render();
    },
  };

  const changes = {
    // Hier bewusst nicht neu zeichnen: iOS meldet jede Drehung am Rad, ein Neuzeichnen würde es schließen.
    alarm(el) {
      if (!L.setPlan(state, el.dataset.key, { alarm: el.value })) return;
      save();
      $('#until').textContent = untilText(el.dataset.key);
    },
    setting(el) {
      const { id } = el.dataset;
      if (el.type === 'time') {
        if (!L.isAlarm(el.value)) return;
        state.settings[id] = el.value;
      } else {
        const n = el.valueAsNumber;
        if (!Number.isInteger(n) || n < Number(el.min) || n > Number(el.max)) return;
        state.settings[id] = n;
        if (id === 'goal') state.weekGoals[L.mondayOf(today())] = n;
      }
      save();
    },
    sport(el) {
      const { key } = el.dataset;
      if (el.value === '+') {
        addingSport = key;
        render();
        (sheet.open ? sheet : app).querySelector('[data-submit="newsport"] input')?.focus();
      } else if (el.value && L.canEdit(state, key)) {
        const id = el.value;
        addingSport = null;
        commit(() => { const d = day(key); d.sport = [...(d.sport || []), id]; }, key);
      }
    },
  };

  const submits = {
    start(form) {
      const { week, weekend } = Object.fromEntries(new FormData(form));
      if (!L.isAlarm(week) || !L.isAlarm(weekend)) return toast('Bitte Weckzeiten ab 3 Uhr eintragen.');
      state = L.create(week, weekend);
      broken = false;
      save(); render(); scrollTo(0, 0);
      navigator.storage?.persist?.().catch(() => {});
    },
    newsport(form) {
      const { key } = form.dataset;
      const name = new FormData(form).get('name');
      addingSport = null;
      if (!key) { L.addSport(state, name); save(); return render(); }
      if (!L.canEdit(state, key)) return render();
      commit(() => {
        const s = L.addSport(state, name);
        const d = day(key);
        if (s && !d.sport?.includes(s.id)) d.sport = [...(d.sport || []), s.id];
      }, key);
    },
    vacation(form) {
      const { from, to } = Object.fromEntries(new FormData(form));
      if (!L.isKey(from) || !L.isKey(to) || from < today() || to < from) return toast('Das Ende muss nach dem Anfang liegen.');
      if (to > L.addDays(from, 366)) return toast('Bitte höchstens ein Jahr auf einmal eintragen.');
      commit(() => { for (const k of L.range(from, to)) day(k).free = true; });
      toast('Eingetragen. Gute Erholung!');
    },
  };

  // Vor jeder Eingabe den Tag festschreiben, falls er seit dem letzten Zeichnen gewechselt hat.
  const guard = () => { if (state && L.freeze(state)) save(); };
  document.addEventListener('click', (ev) => {
    if (ev.target === sheet) return sheet.close();
    const el = ev.target.closest('[data-act]');
    if (el && !el.disabled) { guard(); actions[el.dataset.act](el); }
  });
  document.addEventListener('change', (ev) => { const f = changes[ev.target.dataset.change]; if (f) { guard(); f(ev.target); } });
  document.addEventListener('submit', (ev) => { ev.preventDefault(); guard(); submits[ev.target.dataset.submit](ev.target); });
  document.addEventListener('focusout', (ev) => {
    const el = ev.target;
    if (!state || !['alarm', 'setting'].includes(el.dataset?.change)) return;
    const saved = el.dataset.change === 'alarm' ? L.planOf(state, el.dataset.key).alarm : String(state.settings[el.dataset.id]);
    if (el.value === saved) return;
    el.value = saved;
    toast(el.type === 'time' ? 'Weckzeiten gehen ab 3 Uhr und nur bis zum Vorabend.' : `Bitte eine Zahl von ${el.min} bis ${el.max} eintragen.`);
  });
  sheet.addEventListener('close', () => { sheetKey = null; addingSport = null; sheet.innerHTML = ''; });

  // ---------- Rückmeldung ----------
  const toastEl = $('#toast'); // Referenz behalten: Das Neuzeichnen des Dialogs hängt das Element aus.
  let toastTimer;
  function toast(text, ms = 2600) {
    const el = toastEl;
    // Ein offener Dialog liegt über allem, deshalb wandert der Hinweis dort hinein.
    (sheet.open ? sheet : document.body).append(el);
    el.textContent = text;
    el.getBoundingClientRect();
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms);
  }

  function confetti() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cv = $('#confetti');
    const ctx = cv.getContext('2d');
    const W = cv.width = innerWidth, H = cv.height = innerHeight;
    const colors = ['#e76624', '#ffca75', '#00a888', '#f3f1ec'];
    const bits = Array.from({ length: 110 }, (_, i) => ({ x: W / 2, y: H * 0.35, vx: (Math.random() - 0.5) * 13, vy: -Math.random() * 12 - 2, r: Math.random() * 6, c: colors[i % 4], s: 5 + Math.random() * 6 }));
    let last = performance.now(), age = 0;
    requestAnimationFrame(function frame(now) {
      const dt = Math.min(3, (now - last) / 16.7); last = now; age += dt;
      ctx.clearRect(0, 0, W, H);
      if (age > 130) return;
      ctx.globalAlpha = Math.min(1, (130 - age) / 30);
      for (const b of bits) {
        b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 0.32 * dt; b.vx *= 0.985; b.r += 0.15 * dt;
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.r); ctx.fillStyle = b.c; ctx.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); ctx.restore();
      }
      requestAnimationFrame(frame);
    });
  }

  render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
