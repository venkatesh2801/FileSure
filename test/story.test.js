import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clean } from '../js/clean.js';
import { buildStory, verdict, fixesMade, yearDetails } from '../js/story.js';

const load = (p) => clean(JSON.parse(readFileSync(new URL(p, import.meta.url))));
const strip = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const data = load('../data/filings.json');
const story = buildStory(data);
const text = story.map((s) => strip(s.html));

test('the answer comes first, with what to check', () => {
  assert.match(text[0], /Sales grew from ₹18 lakh to ₹11 crore a year, and it makes a profit/);
  assert.match(text[0], /₹120 lakh loan may still be owed.*2020-21 accounts are missing.*2023-24 figures rely on our correction/);
});

test('the story is short: eight stops, under 260 words', () => {
  assert.equal(story.length, 8);
  assert.ok(text.join(' ').split(/\s+/).length < 260, `${text.join(' ').split(/\s+/).length} words`);
});

test('every year is in exactly one chapter', () => {
  const chapters = new Map(story.filter((s) => s.kind === 'years').map((s) => [String(s.years), s.years]));
  assert.deepEqual([...chapters.values()], [[0, 2], [3, 4], [5, 8]]);
});

test('the story and year details state the facts in the filings', () => {
  const all = [...text, ...data.years.map((_, i) => strip(yearDetails(data, i)))].join('\n');
  for (const fact of ['A short first year, with a loss of ₹3.1 lakh', 'First profit: ₹4.1 lakh', 'New shares brought in ₹45 lakh', 'A loss of ₹22.6 lakh. Borrowed ₹120 lakh', 'Back in profit: ₹29.8 lakh', 'Sales up 55%. 5 owners, up from 2 in 2017-18', '99% collapse', 'Sales up 40%', 'Best year yet: ₹1,124.6 lakh', 'Meera Joshi and Arvind Rao registered the company with ₹1 lakh', 'Farah Khan joined as director', '15,000 new shares', 'from ₹402.9 lakh to ₹412.9 lakh']) assert.ok(all.includes(fact), fact);
});

test('the verdict matches the figures', () => {
  const v = verdict(data);
  assert.deepEqual(v.good.map((g) => g.join(' ')), ['Sales have grown 3 years in a row From ₹412.9 lakh to ₹1,124.6 lakh.', 'It keeps making a profit Every set of accounts since 2021-22 shows one.', 'It keeps more of each sale About ₹9 of every ₹100 now, up from ₹7 in 2021-22.']);
  assert.match(v.worry.flat().join(' '), /55%, 40% and then 26%/);
  assert.equal(v.ask.length, 5);
});

test('all six problems and both gaps are listed', () => {
  assert.deepEqual(fixesMade(data).map((r) => r[0]).sort(), ['Impossible date', 'Listed twice', 'Missing accounts', 'Missing annual returns', 'Mixed dates', 'Mixed units', 'Two versions', 'Wrong unit']);
});

for (const name of ['empty', 'wrong', 'long']) {
  test(`the ${name} sample builds without broken text`, () => {
    const d = load(`./samples/${name}.json`);
    const steps = buildStory(d);
    assert.ok(steps.length <= 14);
    const all = [...steps.map((s) => s.html), ...Object.values(verdict(d)).flat(2), ...fixesMade(d).flat(), ...d.years.map((_, i) => yearDetails(d, i))].join(' ');
    assert.doesNotMatch(all, /undefined|NaN|Infinity|null|<script/);
  });
}
