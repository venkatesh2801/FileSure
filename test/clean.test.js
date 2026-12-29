import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clean, toIso, showDate, toLakh, yearOf } from '../js/clean.js';

const raw = JSON.parse(readFileSync(new URL('../data/filings.json', import.meta.url)));
const data = clean(raw);
const year = (label) => data.years.find((y) => y.label === label);

test('dates in either style become one date', () => {
  assert.equal(toIso('29/10/2019'), '2019-10-29');
  assert.equal(showDate('2019-10-29'), '29/10/2019');
  assert.throws(() => toIso('Oct 2019'));
});

test('financial years run April to March', () => {
  assert.equal(yearOf('2019-03-31'), '2018-19');
  assert.equal(yearOf('2019-04-01'), '2019-20');
});

test('all units become lakh', () => {
  assert.equal(toLakh(1840000, 'rupees'), 18.4);
  assert.equal(toLakh(6.38, 'crores'), 638);
  assert.throws(() => toLakh(1, 'dollars'));
});

test('the repeated filing is counted once', () => {
  assert.equal(data.rawCount, 19);
  assert.equal(data.filings.length, 18);
  assert.deepEqual(data.duplicates.map((d) => d.id), ['S1081']);
});

test('a repeated number with different contents is not silently dropped', () => {
  const copy = structuredClone(raw);
  copy.filings[6].revenue = 1;
  assert.throws(() => clean(copy), /different contents/);
});

test('cleaned revenue and profit match the agreed table', () => {
  assert.deepEqual(
    data.years.map((y) => [y.label, y.accounts?.revenue ?? null, y.accounts?.profit ?? null]),
    [
      ['2016-17', 18.4, -3.1],
      ['2017-18', 96.4, 4.1],
      ['2018-19', 214.7, 18.2],
      ['2019-20', 198.3, -22.6],
      ['2020-21', null, null],
      ['2021-22', 412.9, 29.8],
      ['2022-23', 638, 54],
      ['2023-24', 891, 77],
      ['2024-25', 1124.6, 102.3],
    ],
  );
});

test('only 2023-24 has its unit corrected, and keeps the filed figures', () => {
  assert.deepEqual(data.years.filter((y) => y.accounts?.corrected).map((y) => y.label), ['2023-24']);
  assert.deepEqual(year('2023-24').accounts.asFiled, { revenue: 8.91, profit: 0.77 });
});

test('the revised accounts win and the first version is kept', () => {
  assert.equal(year('2021-22').accounts.id, 'S1171');
  assert.equal(year('2021-22').accounts.replaced.revenue, 402.9);
});

test('the impossible repayment date is flagged', () => {
  assert.equal(data.loan.repaymentDateKnown, false);
});

test('gaps are reported, not filled', () => {
  assert.deepEqual(data.missingAccounts, ['2020-21']);
  assert.equal(data.missingReturns.length, 6);
});

test('the source file is left untouched', () => {
  assert.equal(raw.filings.filter((f) => f.id === 'S1081').length, 2);
  assert.equal(raw.filings[6].filed, '29/10/2019');
});
