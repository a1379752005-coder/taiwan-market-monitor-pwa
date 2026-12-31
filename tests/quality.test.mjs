import test from 'node:test';
import assert from 'node:assert/strict';
import { assess, freshness, ageDays } from '../public/quality.mjs';

const rows = Array.from({length: 60}, (_, i) => ({
  date: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0,10),
  taiex: i === 59 ? 80 : 100, margin: 100+i, pe: 10+i/10, breadth: 20
}));
const date = rows.at(-1).date;
const sections = Object.fromEntries(['taiex','breadth','margin','valuation'].map(k => [k, {date}]));
test('risk rules use aligned dates and expose sample counts', () => {
  const result = assess(rows, sections, date);
  assert.equal(result[0].active, true);
  assert.equal(result[2].active, true);
  assert.equal(result[4].samples, 60);
  assert.equal(result[4].active, true);
});
test('lagging sources and stale snapshots are unknown', () => {
  const result = assess(rows, {...sections, breadth: {date: rows.at(-2).date}}, date);
  assert.equal(result[2].active, null);
  assert.match(result[2].reason, /日期/);
  assert.ok(assess(rows, sections, '2026-04-01').every(r => r.active === null));
});
test('insufficient history and invalid dates remain unknown', () => {
  assert.equal(assess(rows.slice(-3), sections, date)[0].active, null);
  assert.equal(freshness('2026-01-01', '2026-01-10'), 'stale');
  assert.equal(freshness('2026-01-11', '2026-01-10'), 'unknown');
  assert.equal(ageDays(null, date), null);
});
