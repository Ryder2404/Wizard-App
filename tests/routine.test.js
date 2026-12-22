// Ausführen mit: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../routine/logic.js');

// Montag, 5. Januar 2026
const at = (key, h, m = 0, s = 0) => { const d = L.dateOf(key, h, m); d.setSeconds(s); return d; };
const MON = '2026-01-05';
const make = () => L.create('07:00', '09:00', at(MON, 10));
const full = { news: true, water: true, social: true, gaming: true };
const fill = (s, key, extra = {}) => { s.days[key] = { ...s.days[key], ...full, wake: L.wakeWindow(s, key).at, ...extra }; };

test('Tag wechselt um 3 Uhr nachts', () => {
  assert.equal(L.today(at('2026-01-06', 2, 59)), MON);
  assert.equal(L.today(at('2026-01-06', 3)), '2026-01-06');
});

test('Werktag: nur bis 10 Minuten nach dem Wecker', () => {
  const s = make(); const k = '2026-01-06';
  assert.equal(L.checkWake(s, k, at(k, 4, 59)), false);
  assert.equal(L.checkWake(s, k, at(k, 7, 10, 1)), false);
  assert.equal(L.wakeStatus(s, k, at(k, 7, 10, 1)), 'missed');
  assert.equal(L.checkWake(s, k, at(k, 7, 10)), true);
});

test('Wochenende: 30 Minuten oder unbegrenzt, aber nur am Vorabend', () => {
  const s = make(); const sat = '2026-01-10';
  assert.equal(L.wakeStatus(s, sat, at(sat, 9, 30)), 'open');
  assert.equal(L.wakeStatus(s, sat, at(sat, 9, 31)), 'missed');
  assert.equal(L.setPlan(s, sat, { win: 0 }, at(sat, 9)), false);
  assert.equal(L.setPlan(s, sat, { win: 0 }, at('2026-01-09', 22)), true);
  assert.equal(L.wakeStatus(s, sat, at(sat, 14)), 'open');
});

test('Werktag darf nicht unbegrenzt sein; kurz nach Mitternacht gilt noch als Vorabend', () => {
  const s = make();
  assert.equal(L.setPlan(s, '2026-01-06', { win: 0 }, at(MON, 20)), false);
  assert.equal(L.setPlan(s, '2026-01-06', { alarm: '08:00' }, at('2026-01-06', 1)), true);
  assert.equal(L.setPlan(s, '2026-01-06', { alarm: '09:00' }, at('2026-01-06', 6)), false);
});

test('Geänderte Standardzeit gilt nicht rückwirkend für heute', () => {
  const s = make(); const k = '2026-01-06';
  L.freeze(s, at(k, 6));
  s.settings.alarmWeek = '11:00'; s.settings.goal = 1;
  L.freeze(s, at(k, 8));
  assert.equal(L.planOf(s, k).alarm, '07:00');
  assert.equal(s.weekGoals[MON], 5);
});

test('Gaming zählt auch in Gesellschaft', () => {
  const s = make();
  s.days[MON].company = true;
  assert.equal(L.evaluate(s, MON).done.gaming, true);
});

test('Serie: ein fehlender Punkt ist erlaubt, freie Tage sind neutral, Lücken brechen ab', () => {
  const s = make();
  fill(s, MON); fill(s, '2026-01-06', { water: false });
  s.days['2026-01-07'] = { free: true };
  fill(s, '2026-01-08');
  let r = L.stats(s, at('2026-01-09', 12));
  assert.equal(r.streak, 3);
  assert.equal(r.freeDays, 1);
  r = L.stats(s, at('2026-01-10', 12));
  assert.equal(r.streak, 0);
  assert.equal(r.best, 3);
});

test('Freie Tage drücken die Quote nicht', () => {
  const s = make();
  fill(s, MON); s.days['2026-01-06'] = { free: true };
  assert.equal(L.stats(s, at('2026-01-07', 12)).rate, 1);
});

test('Sportziel: Tage zählen einmal, freie Tage senken das Ziel', () => {
  const s = make();
  s.days[MON].sport = ['gym', 'run'];
  let w = L.weekInfo(s, MON);
  assert.deepEqual([w.count, w.target, w.met], [1, 5, false]);
  for (const k of L.range('2026-01-06', '2026-01-11')) s.days[k] = { free: true };
  w = L.weekInfo(s, MON);
  assert.deepEqual([w.target, w.met], [1, true]);
});

test('Level steigen mit XP', () => {
  assert.equal(L.levelOf(0).level, 1);
  assert.equal(L.levelOf(99).level, 1);
  assert.equal(L.levelOf(100).level, 2);
  assert.equal(L.levelOf(300).level, 3);
});

test('Neue Sportart ohne Dubletten', () => {
  const s = make();
  assert.equal(L.addSport(s, '  '), null);
  assert.equal(L.addSport(s, 'fußball').id, 'football');
  const a = L.addSport(s, 'Tennis');
  assert.equal(L.addSport(s, ' tennis ').id, a.id);
  assert.equal(s.sports.length, 4);
});

test('Sicherung übersteht Export und Import, Müll wird abgelehnt', () => {
  const s = make(); fill(s, '2026-01-06', { sport: ['gym'] }); L.freeze(s, at('2026-01-07', 12));
  assert.deepEqual(L.parseBackup(JSON.stringify(s)), s);
  assert.throws(() => L.parseBackup('{}'));
  assert.throws(() => L.parseBackup('null'));
});

test('Zeitumstellung verschiebt weder Tage noch Weckzeit', () => {
  assert.equal(L.range('2026-03-27', '2026-03-31').length, 5);
  const s = make();
  assert.equal(new Date(L.wakeWindow(s, '2026-03-29').at).getHours(), 9);
});
