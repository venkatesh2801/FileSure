import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clean, toIso, showDate, toLakh, yearOf, FileProblem } from '../js/clean.js';

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const raw = load('../data/filings.json');
const data = clean(raw);
const year = (label) => data.years.find((y) => y.label === label);

test('dates in either style become one date', () => {
  assert.equal(toIso('29/10/2019'), '2019-10-29');
  assert.equal(showDate('2019-10-29'), '29/10/2019');
  for (const bad of ['Oct 2019', '31/02/2020', '2020-13-01', '0216-07-11', null]) assert.throws(() => toIso(bad));
});

test('financial years run April to March', () => {
  assert.equal(yearOf('2019-03-31'), '2018-19');
  assert.equal(yearOf('2019-04-01'), '2019-20');
  assert.equal(yearOf('1999-04-01'), '1999-00');
});

test('all units become lakh', () => {
  assert.equal(toLakh(1840000, 'rupees'), 18.4);
  assert.equal(toLakh(6.38, 'crores'), 638);
  assert.throws(() => toLakh(1, 'dollars'));
  assert.throws(() => toLakh(1, 'toString'));
});

test('the repeated filing is counted once', () => {
  assert.equal(data.rawCount, 19);
  assert.equal(data.filings.length, 18);
  assert.deepEqual(data.duplicates.map((d) => d.id), ['S1081']);
  assert.equal(data.skipped.length, 0);
});

test('cleaned revenue and profit match the agreed table', () => {
  assert.deepEqual(data.years.map((y) => [y.label, y.accounts?.revenue ?? null, y.accounts?.profit ?? null]), [
    ['2016-17', 18.4, -3.1], ['2017-18', 96.4, 4.1], ['2018-19', 214.7, 18.2], ['2019-20', 198.3, -22.6], ['2020-21', null, null],
    ['2021-22', 412.9, 29.8], ['2022-23', 638, 54], ['2023-24', 891, 77], ['2024-25', 1124.6, 102.3],
  ]);
});

test('only 2023-24 has its unit corrected, and keeps the filed figures', () => {
  assert.deepEqual(data.years.filter((y) => y.accounts?.corrected).map((y) => y.label), ['2023-24']);
  assert.deepEqual(year('2023-24').accounts.asFiled, { revenue: 8.91, profit: 0.77 });
});

test('the revised accounts win and the first version is kept', () => {
  assert.equal(year('2021-22').accounts.id, 'S1171');
  assert.equal(year('2021-22').accounts.replaced.revenue, 402.9);
});

test('the impossible repayment date is flagged and kept off the timeline', () => {
  assert.equal(data.loans[0].doubtful, true);
  assert.ok(!data.years.some((y) => y.events.some((f) => f.form === 'Loan repaid')));
});

test('gaps are reported, not filled', () => {
  assert.deepEqual(data.missingAccounts, ['2020-21']);
  assert.equal(data.missingReturns.length, 6);
});

test('the source file is left untouched', () => assert.deepEqual(raw, load('../data/filings.json')));

test('a file without filings is refused in plain words', () => {
  for (const bad of [null, 5, [], {}, { filings: 'x' }]) assert.throws(() => clean(bad), FileProblem);
  assert.equal(clean({ filings: [] }).years.length, 0);
});

test('bad records are set aside with a reason and the rest still work', () => {
  const d = clean(load('./samples/wrong.json'));
  assert.equal(d.filings.length, 3);
  assert.equal(d.skipped.length, d.rawCount - 3);
  assert.ok(d.skipped.every((s) => s.id && s.why));
  assert.deepEqual(d.years.map((y) => y.accounts?.revenue ?? null), [40, 55]);
});

test('a repeated number with different details is reported', () => {
  const copy = structuredClone(raw);
  copy.filings[6].revenue = 1;
  const d = clean(copy);
  assert.equal(d.skipped.length, 1);
  assert.match(d.skipped[0].why, /used twice/);
});
