import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clean } from '../js/clean.js';
import { buildStory, questions, fixesMade } from '../js/story.js';

const load = (p) => clean(JSON.parse(readFileSync(new URL(p, import.meta.url))));
const strip = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const data = load('../data/filings.json');
const story = buildStory(data).map((s) => strip(s.html));

test('every year has a chapter, and the corrected year has two', () => assert.equal(story.length, 2 + 10 + 1));

test('the story states the facts in the filings', () => {
  const all = story.join('\n');
  for (const fact of ['Meera Joshi and Arvind Rao registered the company with ₹1 lakh', '15,000 new shares for ₹45 lakh', '₹120 lakh from Sample Bank', 'Arvind Rao left as director and Farah Khan joined', '5 owners. In 2017-18 there were 2', '₹9 of every ₹100', 'Sales grow 55%', '99% fall']) assert.ok(all.includes(fact), fact);
});

test('all six problems and both gaps are listed', () => {
  assert.deepEqual(fixesMade(data).map((r) => r[0]).sort(), ['Impossible date', 'Listed twice', 'Missing accounts', 'Missing annual returns', 'Mixed dates', 'Mixed units', 'Two versions', 'Wrong unit']);
  assert.equal(questions(data).length, 5);
});

for (const name of ['empty', 'wrong', 'long']) {
  test(`the ${name} sample builds without broken text`, () => {
    const d = load(`./samples/${name}.json`);
    const text = [...buildStory(d).map((s) => s.html), ...questions(d).flat(), ...fixesMade(d).flat()].join(' ');
    assert.doesNotMatch(text, /undefined|NaN|Infinity|null|<script/);
  });
}
