// Reine Rechenlogik ohne DOM: Tage, Weckfenster, Serien, XP, Abzeichen.
// Alles wird aus den gespeicherten Tagen abgeleitet, es gibt keine separaten Zähler.
const Logic = (() => {
  'use strict';

  const DAY_START_HOUR = 3;       // Ein „Tag“ geht bis 3 Uhr nachts, damit späte Haken noch zählen.
  const WINDOW_WEEKDAY = 10;      // Minuten nach dem Wecker
  const WINDOW_WEEKEND = 30;
  const EARLY_MINUTES = 120;      // So früh vor dem Wecker darf abgehakt werden.
  const EDIT_DAYS = 7;            // So viele Tage zurück darf nachgetragen werden.

  const HABITS = [
    { id: 'wake', name: 'Pünktlich aufgestanden', short: 'Aufstehen', icon: '⏰', xp: 30 },
    { id: 'news', name: 'Tagesupdates gehört', short: 'Tagesupdates', icon: '🎧', xp: 10 },
    { id: 'water', name: 'Glas Wasser getrunken', short: 'Wasser', icon: '💧', xp: 10 },
    { id: 'social', name: 'Social-Media-Limit eingehalten', short: 'Social Media', icon: '📱', xp: 20 },
    { id: 'gaming', name: 'Gaming-Limit eingehalten', short: 'Gaming', icon: '🎮', xp: 20 },
  ];
  const XP_SPORT = 40;
  const XP_PERFECT = 30;
  const XP_WEEK = 150;

  const RANKS = ['Schlummertaste', 'Frühstarter', 'Dranbleiber', 'Taktgeber', 'Macher', 'Antreiber', 'Maschine', 'Ausnahmetalent', 'Legende'];

  const pad = (n) => String(n).padStart(2, '0');
  const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dateOf = (key, h = 12, min = 0) => {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d, h, min);
  };
  const addDays = (key, n) => {
    const d = dateOf(key);
    d.setDate(d.getDate() + n);
    return keyOf(d);
  };
  const today = (now = new Date()) => {
    const key = keyOf(now);
    return now.getHours() < DAY_START_HOUR ? addDays(key, -1) : key;
  };
  const isWeekend = (key) => [0, 6].includes(dateOf(key).getDay());
  const mondayOf = (key) => addDays(key, -((dateOf(key).getDay() + 6) % 7));
  const range = (from, to) => {
    const out = [];
    for (let k = from; k <= to; k = addDays(k, 1)) out.push(k);
    return out;
  };

  const isKey = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && keyOf(dateOf(s)) === s;
  const isAlarm = (t) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t) && Number(t.slice(0, 2)) >= DAY_START_HOUR;

  function create(alarmWeek, alarmWeekend, now = new Date()) {
    const start = today(now);
    return {
      v: 1,
      start,
      settings: { alarmWeek, alarmWeekend, socialLimit: 60, gamingLimit: 60, goal: 5 },
      sports: [
        { id: 'football', name: 'Fußball', icon: '⚽' },
        { id: 'run', name: 'Laufeinheit', icon: '🏃' },
        { id: 'gym', name: 'Gym/Krafttraining', icon: '🏋️' },
      ],
      weekGoals: {},
      // Am ersten Tag gab es keinen Vorabend, darum zählt das Aufstehen erst ab morgen.
      days: { [start]: { plan: { alarm: alarmWeek, win: 'none' } } },
    };
  }

  const defaultPlan = (state, key) => (isWeekend(key)
    ? { alarm: state.settings.alarmWeekend, win: WINDOW_WEEKEND }
    : { alarm: state.settings.alarmWeek, win: WINDOW_WEEKDAY });
  const planOf = (state, key) => state.days[key]?.plan || defaultPlan(state, key);

  // Schreibt den Plan des laufenden Tages (und das Wochenziel) fest, damit spätere
  // Änderungen an den Einstellungen nicht rückwirkend gelten.
  function freeze(state, now = new Date()) {
    const t = today(now);
    let changed = false;
    for (const k of range(state.start, t)) {
      if (!state.days[k]?.plan) {
        state.days[k] = { ...state.days[k], plan: defaultPlan(state, k) };
        changed = true;
      }
    }
    for (let m = mondayOf(state.start); m <= t; m = addDays(m, 7)) {
      if (!state.weekGoals[m]) { state.weekGoals[m] = state.settings.goal; changed = true; }
    }
    return changed;
  }

  // Weckerplan nur für den nächsten Tag und damit immer spätestens am Vorabend.
  function setPlan(state, key, patch, now = new Date()) {
    if (key !== addDays(today(now), 1)) return false;
    const plan = { ...planOf(state, key), ...patch };
    if (!isAlarm(plan.alarm)) return false;
    if (plan.win === 0 && !isWeekend(key)) return false;
    if (![0, defaultPlan(state, key).win].includes(plan.win)) return false;
    state.days[key] = { ...state.days[key], plan };
    return true;
  }

  function wakeWindow(state, key) {
    const { alarm, win } = planOf(state, key);
    const [h, m] = alarm.split(':').map(Number);
    const at = dateOf(key, h, m).getTime();
    const dayStart = dateOf(key, DAY_START_HOUR).getTime();
    const dayEnd = dateOf(addDays(key, 1), DAY_START_HOUR).getTime();
    return {
      at,
      from: win === 0 ? dayStart : Math.max(dayStart, at - EARLY_MINUTES * 60000),
      to: win === 0 ? dayEnd : at + win * 60000,
      unlimited: win === 0,
    };
  }

  // done | none | early | open | missed
  function wakeStatus(state, key, now = new Date()) {
    const day = state.days[key] || {};
    if (day.wake) return 'done';
    if (day.free || planOf(state, key).win === 'none') return 'none';
    const w = wakeWindow(state, key);
    const t = now.getTime();
    if (t < w.from) return 'early';
    return t <= w.to ? 'open' : 'missed';
  }

  function checkWake(state, key, now = new Date()) {
    if (key !== today(now) || wakeStatus(state, key, now) !== 'open') return false;
    state.days[key] = { ...state.days[key], wake: now.getTime() };
    return true;
  }

  const canEdit = (state, key, now = new Date()) => {
    const t = today(now);
    return key >= state.start && key <= t && key >= addDays(t, -EDIT_DAYS);
  };

  function evaluate(state, key) {
    const day = state.days[key] || {};
    const free = !!day.free;
    const done = {
      wake: !!day.wake,
      news: !!day.news,
      water: !!day.water,
      social: !!day.social,
      gaming: !!(day.gaming || day.company),
    };
    const wakeApplies = done.wake || (!free && planOf(state, key).win !== 'none');
    const habits = HABITS.filter((h) => h.id !== 'wake' || wakeApplies);
    const count = habits.filter((h) => done[h.id]).length;
    const sport = day.sport || [];
    const perfect = count === habits.length;
    let xp = habits.reduce((s, h) => s + (done[h.id] ? h.xp : 0), 0);
    if (sport.length) xp += XP_SPORT;
    if (perfect) xp += XP_PERFECT;
    // Für die Serie darf höchstens ein Punkt fehlen.
    return { free, done, ids: habits.map((h) => h.id), count, total: habits.length, sport, perfect, ok: count >= habits.length - 1, xp };
  }

  function weekInfo(state, monday) {
    const days = range(monday, addDays(monday, 6));
    const goal = state.weekGoals[monday] || state.settings.goal;
    const off = days.filter((k) => k < state.start || state.days[k]?.free).length;
    const target = Math.round(goal * (7 - off) / 7);
    const count = days.filter((k) => k >= state.start && state.days[k]?.sport?.length).length;
    return { monday, days, target, count, met: target > 0 && count >= target };
  }

  const levelStart = (level) => 50 * level * (level - 1);
  function levelOf(xp) {
    let level = 1;
    while (xp >= levelStart(level + 1)) level++;
    const from = levelStart(level);
    const to = levelStart(level + 1);
    return { level, rank: RANKS[Math.min(RANKS.length - 1, Math.floor(level / 3))], from, to, progress: (xp - from) / (to - from) };
  }

  function stats(state, now = new Date()) {
    const t = today(now);
    const keys = range(state.start, t);
    const totals = { wake: 0, news: 0, water: 0, social: 0, gaming: 0 };
    const sports = {};
    let xp = 0, streak = 0, best = 0, perfect = 0, sportDays = 0, freeDays = 0;

    for (const k of keys) {
      const e = evaluate(state, k);
      xp += e.xp;
      for (const id of e.ids) if (e.done[id]) totals[id]++;
      for (const s of e.sport) sports[s] = (sports[s] || 0) + 1;
      if (e.sport.length) sportDays++;
      if (e.free) freeDays++;
      if (e.perfect) perfect++;
      if (e.ok) streak++;
      else if (!e.free && k !== t) streak = 0; // Freie Tage und der laufende Tag brechen nichts ab.
      best = Math.max(best, streak);
    }

    const weeks = [];
    let weekStreak = 0, weeksMet = 0;
    for (let m = mondayOf(state.start); m <= t; m = addDays(m, 7)) {
      const w = weekInfo(state, m);
      weeks.push(w);
      if (w.met) { weekStreak++; weeksMet++; xp += XP_WEEK; }
      else if (w.target > 0 && addDays(m, 6) < t) weekStreak = 0;
    }

    // Quoten: letzte 30 abgeschlossene Tage, freie Tage bleiben außen vor.
    const recent = keys.filter((k) => k !== t && k >= addDays(t, -30)).map((k) => evaluate(state, k)).filter((e) => !e.free);
    const ratio = (a, b) => (b ? a / b : null);
    const rate = ratio(recent.reduce((s, e) => s + e.count, 0), recent.reduce((s, e) => s + e.total, 0));
    const habitRates = HABITS.map((h) => {
      const rel = recent.filter((e) => e.ids.includes(h.id));
      return { ...h, rate: ratio(rel.filter((e) => e.done[h.id]).length, rel.length) };
    });
    const delays = keys.slice(-30)
      .filter((k) => state.days[k]?.wake && planOf(state, k).win > 0)
      .map((k) => (state.days[k].wake - wakeWindow(state, k).at) / 60000);
    const wakeDelay = delays.length ? Math.round(delays.reduce((a, b) => a + b, 0) / delays.length) : null;

    const s = { today: t, xp, ...levelOf(xp), streak, best, perfect, sportDays, freeDays, totals, sports, weeks, week: weeks[weeks.length - 1], weekStreak, weeksMet, rate, habitRates, wakeDelay };
    s.badges = badges(s);
    return s;
  }

  function badges(s) {
    const anyDone = Object.values(s.totals).reduce((a, b) => a + b, 0);
    return [
      ['first', '🌱', 'Los geht’s', 'Erster Haken gesetzt', anyDone, 1],
      ['perfect1', '🌟', 'Volltreffer', 'Ein perfekter Tag', s.perfect, 1],
      ['streak3', '🔥', 'Warmgelaufen', '3 Tage Serie', s.best, 3],
      ['streak7', '⚡️', 'Wochenläufer', '7 Tage Serie', s.best, 7],
      ['streak30', '🚀', 'Gewohnheitstier', '30 Tage Serie', s.best, 30],
      ['streak100', '👑', 'Unaufhaltsam', '100 Tage Serie', s.best, 100],
      ['wake10', '🌅', 'Frühaufsteher', '10-mal pünktlich auf', s.totals.wake, 10],
      ['wake50', '🐓', 'Schneller als der Hahn', '50-mal pünktlich auf', s.totals.wake, 50],
      ['week1', '🏅', 'Wochenziel', 'Sportziel 1-mal geschafft', s.weeksMet, 1],
      ['week4', '🏆', 'Sportmonat', 'Sportziel in 4 Wochen geschafft', s.weeksMet, 4],
      ['sport25', '💪', 'In Form', '25 Sporttage', s.sportDays, 25],
      ['sport100', '🥇', 'Athlet', '100 Sporttage', s.sportDays, 100],
      ['allround', '🤸', 'Allrounder', '3 verschiedene Sportarten', Object.keys(s.sports).length, 3],
      ['water50', '🌊', 'Gut gewässert', '50 Gläser Wasser', s.totals.water, 50],
      ['social30', '🧘', 'Klarer Kopf', '30-mal Social-Limit gehalten', s.totals.social, 30],
      ['perfect25', '💎', 'Diamant', '25 perfekte Tage', s.perfect, 25],
    ].map(([id, icon, name, desc, value, target]) => ({ id, icon, name, desc, value: Math.min(value, target), target, earned: value >= target }));
  }

  function addSport(state, name) {
    const clean = String(name).trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!clean) return null;
    const known = state.sports.find((s) => s.name.toLocaleLowerCase('de') === clean.toLocaleLowerCase('de'));
    if (known) { delete known.hidden; return known; }
    let n = state.sports.length;
    while (state.sports.some((s) => s.id === `s${n}`)) n++;
    const sport = { id: `s${n}`, name: clean, icon: '🏅' };
    state.sports.push(sport);
    return sport;
  }

  // Prüft und bereinigt eine Sicherung; wirft bei unbrauchbaren Daten.
  function parseBackup(text) {
    const raw = JSON.parse(text);
    const cfg = raw?.settings;
    if (raw?.v !== 1 || !isKey(raw.start) || !raw.days || !cfg || !isAlarm(cfg.alarmWeek) || !isAlarm(cfg.alarmWeekend) || !Array.isArray(raw.sports)) {
      throw new Error('Keine gültige Sicherung');
    }
    const num = (x, lo, hi, def) => (Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x))) : def);
    const out = {
      v: 1,
      start: raw.start,
      settings: {
        alarmWeek: cfg.alarmWeek,
        alarmWeekend: cfg.alarmWeekend,
        socialLimit: num(cfg.socialLimit, 0, 1440, 60),
        gamingLimit: num(cfg.gamingLimit, 0, 1440, 60),
        goal: num(cfg.goal, 1, 7, 5),
      },
      sports: raw.sports.filter((s) => s && typeof s.id === 'string' && typeof s.name === 'string')
        .map((s) => ({ id: s.id, name: s.name.slice(0, 40), icon: String(s.icon || '🏅').slice(0, 8), ...(s.hidden ? { hidden: true } : {}) })),
      weekGoals: {},
      days: {},
    };
    for (const [k, g] of Object.entries(raw.weekGoals || {})) if (isKey(k)) out.weekGoals[k] = num(g, 1, 7, 5);
    const ids = new Set(out.sports.map((s) => s.id));
    for (const [k, d] of Object.entries(raw.days)) {
      if (!isKey(k) || !d) continue;
      const day = {};
      if (isAlarm(d.plan?.alarm) && [0, WINDOW_WEEKDAY, WINDOW_WEEKEND, 'none'].includes(d.plan.win)) day.plan = { alarm: d.plan.alarm, win: d.plan.win };
      if (Number.isFinite(d.wake)) day.wake = d.wake;
      for (const f of ['free', 'news', 'water', 'social', 'gaming', 'company']) if (d[f]) day[f] = true;
      if (Array.isArray(d.sport)) day.sport = d.sport.filter((s) => ids.has(s));
      out.days[k] = day;
    }
    return out;
  }

  return {
    HABITS, XP_SPORT, XP_PERFECT, XP_WEEK, EDIT_DAYS, DAY_START_HOUR,
    keyOf, dateOf, addDays, today, isWeekend, mondayOf, range, isKey, isAlarm,
    create, freeze, planOf, setPlan, wakeWindow, wakeStatus, checkWake, canEdit,
    evaluate, weekInfo, levelOf, stats, addSport, parseBackup,
  };
})();
if (typeof module !== 'undefined') module.exports = Logic;
