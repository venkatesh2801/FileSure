import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clean } from '../js/clean.js';
import { buildStory, verdict, fixesMade, yearDetails, filingName, howUsed } from '../js/story.js';

const load = (p) => clean(JSON.parse(readFileSync(new URL(p, import.meta.url))));
const strip = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const data = load('../data/filings.json');
const story = buildStory(data);
const text = story.map((s) => strip(s.html.replace(/<div class="read">.*?<\/div>/g, '')));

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

for (const name of ['empty', 'wrong', 'long', 'small-company', 'large-company']) {
  test(`the ${name} sample builds without broken text`, () => {
    const d = load(`./samples/${name}.json`);
    const steps = buildStory(d);
    assert.ok(steps.length <= 14);
    const all = [...steps.map((s) => s.html), ...Object.values(verdict(d)).flat(2), ...fixesMade(d).flat(), ...d.years.map((_, i) => yearDetails(d, i))].join(' ');
    assert.doesNotMatch(all, /undefined|NaN|Infinity|null|<script/);
  });
}

test('a small company gets a full verdict and an exact headline', () => {
  const d = load('./samples/small-company.json');
  assert.match(strip(buildStory(d)[0].html), /from ₹9.5 lakh to ₹31 lakh/);
  assert.deepEqual(verdict(d).good.map((g) => g[0]), ['Sales grew 228% in its latest year', 'It made a profit in its latest accounts']);
});

test('a 500-record file is cleaned correctly and its many loans are summed up', () => {
  const d = load('./samples/large-company.json');
  assert.deepEqual([d.rawCount, d.filings.length, d.duplicates.length, d.skipped.length], [500, 494, 4, 2]);
  assert.deepEqual(d.missingAccounts, ['1991-92', '1992-93', '2008-09']);
  assert.deepEqual(d.years.filter((y) => y.accounts?.corrected).map((y) => y.label), ['1999-00', '2013-14']);
  assert.deepEqual(d.years.filter((y) => y.accounts?.replaced).map((y) => y.label), ['1988-89', '2004-05', '2019-20']);
  const worry = verdict(d).worry.map((w) => w[0]);
  assert.ok(worry.includes('10 loans may still be owed') && worry.includes('20 loans are still open'));
  assert.ok(fixesMade(d).length <= 14);
  assert.ok(fixesMade(d).some((f) => f[0] === 'Mixed dates'));
});

test('the papers the story talks about can be opened from the text', () => {
  const html = story.map((s) => s.html).join('');
  for (const id of ['S1102', 'S1190', 'S1239']) assert.ok(html.includes(`data-open="${id}"`), id);
});

test('each filing says how the story used it', () => {
  const used = (id) => howUsed(data, data.filings.find((f) => f.id === id));
  assert.match(used('S1239').text, /read the unit as crores, giving sales of ₹891 lakh and a profit of ₹77 lakh. This is our correction/);
  assert.match(used('S1014').text, /Converted to sales of ₹18.4 lakh and a loss of ₹3.1 lakh/);
  assert.match(used('S1166').text, /^Not used.*S1171/);
  assert.match(used('S1171').text, /in place of S1166/);
  assert.match(used('S1190').text, /don’t use this date/);
  assert.match(used('S1081').text, /twice, dated 29\/10\/2019 and 2019-10-29/);
  const plain = data.filings.filter((f) => !howUsed(data, f).changed).map((f) => f.id);
  assert.equal(plain.length, 11);
});

test('two versions of one year can be told apart', () => {
  assert.deepEqual(data.filings.filter((f) => f.year === '2021-22').map((f) => filingName(data, f)), ['Accounts (first version)', 'Accounts (revised)']);
});
