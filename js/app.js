// Loads the filings, fills in the page and keeps the text and 3D view in step.
import { clean, showDate, FileProblem } from './clean.js';
import { buildStory, verdict, fixesMade, yearDetails, filingName, howUsed, KINDS, esc } from './story.js';

const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const isPhone = () => innerWidth <= 820;
const HEADER = () => document.querySelector('.top').offsetHeight;

let view = null; // the 3D scene, when it can run
let current = null; // { data, steps, els, tops, metric }

/* ---------- Messages when there is no story to tell ---------- */
function showState(title, text, { items = [], retry } = {}) {
  view?.destroy();
  view = null;
  current = null;
  $('page').hidden = true;
  $('rail').replaceChildren();
  $('state').hidden = false;
  $('state').innerHTML = `<h1>${esc(title)}</h1><p>${esc(text)}</p>${items.length ? `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}${retry ? '<button type="button" id="retry">Try again</button>' : ''}`;
  $('retry')?.addEventListener('click', retry);
  scrollTo({ top: 0, behavior: 'instant' });
}

/** Browsers jump to the first button in a pop-up; start at its title instead. */
function openAtTop(dialog) {
  dialog.showModal();
  dialog.querySelector('h3').focus();
  dialog.scrollTop = 0;
}

/* ---------- One filing ---------- */
const NAMES = { id: 'Number', form: 'Form', filed: 'Filed', financial_year: 'Year', directors: 'Directors', capital_inr: 'Capital (₹)', unit: 'Unit', revenue: 'Revenue', profit: 'Profit', shareholders: 'Shareholders', shares: 'Shares', raised_inr: 'Raised (₹)', lender: 'Lender', amount_inr: 'Amount (₹)', name: 'Name', note: 'Note' };
const fields = (f) => Object.entries(f)
  .filter(([k, v]) => v !== null && k !== 'form')
  .map(([k, v]) => [NAMES[k] ?? k, Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v)]);

/**
 * Shows the original record, then how the story used it.
 * `group` is what the reader was looking at: Previous and Next stay inside it.
 */
function openFiling(id, group) {
  const { data } = current;
  const at = group.ids.indexOf(id);
  const f = data.filings.find((x) => x.id === id);
  $('doc-title').textContent = filingName(data, f);
  $('doc-fields').replaceChildren(...fields(f.original).map(([name, value]) => {
    const [row, dt, dd] = ['div', 'dt', 'dd'].map((t) => document.createElement(t));
    dt.textContent = name;
    dd.textContent = value;
    row.append(dt, dd);
    return row;
  }));
  const use = howUsed(data, f);
  $('doc-use').className = use.changed ? 'fix' : 'plainly';
  $('doc-use').innerHTML = `<b>In our story</b><p>${use.text}</p>`;
  $('doc-turn').hidden = group.ids.length < 2;
  $('doc-count').textContent = `${at + 1} of ${group.ids.length} ${group.name}`;
  $('doc-back').disabled = at === 0;
  $('doc-next').disabled = at === group.ids.length - 1;
  $('doc-back').onclick = () => openFiling(group.ids[at - 1], group);
  $('doc-next').onclick = () => openFiling(group.ids[at + 1], group);
  if (!$('doc').open) openAtTop($('doc'));
}
const everyFiling = () => ({ name: 'filings', ids: current.order.map((f) => f.id) });
const yearFilings = (label) => ({ name: `in ${label}`, ids: current.order.filter((f) => f.year === label).map((f) => f.id) });
const kindFilings = (form) => ({ name: 'of this kind', ids: current.order.filter((f) => f.form === form).map((f) => f.id) });
const noteFilings = (ids) => ({ name: '', ids });

/** A row of large cards under the sorted papers: swipe, drag or use the arrows, and tap one to read it. */
function drawShelf(data, order) {
  const cards = order.map((f) => `<button type="button" data-open="${esc(f.id)}"><span>${f.year}</span><b>${esc(filingName(data, f))}</b></button>`);
  $('shelf').innerHTML = `<div class="shelf-top"><p>Tap ${cards.length === 1 ? 'it' : 'any of them'} to read it.</p><span><button type="button" class="arrow" data-slide="-1" aria-label="Earlier filings"></button><button type="button" class="arrow" data-slide="1" aria-label="Later filings"></button></span></div><div class="shelf" role="group" aria-label="All filings">${cards.join('')}</div>`;
  const row = $('shelf').querySelector('.shelf');
  const [back, on] = $('shelf').querySelectorAll('.arrow');
  const ends = () => {
    back.disabled = row.scrollLeft < 4;
    on.disabled = row.scrollLeft > row.scrollWidth - row.clientWidth - 4;
    back.parentElement.hidden = row.scrollWidth <= row.clientWidth + 4;
  };
  for (const b of [back, on]) b.onclick = () => row.scrollBy({ left: Number(b.dataset.slide) * row.clientWidth * 0.8, behavior: calm ? 'instant' : 'smooth' });
  row.addEventListener('scroll', ends, { passive: true });
  new ResizeObserver(ends).observe(row);
  // Touch screens swipe by themselves; this lets a mouse drag the row too.
  let from = null;
  let dragged = false;
  row.addEventListener('pointerdown', (e) => { dragged = false; if (e.pointerType === 'mouse' && e.button === 0) from = { x: e.clientX, left: row.scrollLeft }; });
  row.addEventListener('pointermove', (e) => {
    if (!from) return;
    if (!dragged && Math.abs(e.clientX - from.x) > 6) { dragged = true; row.setPointerCapture(e.pointerId); row.classList.add('dragging'); }
    if (dragged) row.scrollLeft = from.left - (e.clientX - from.x);
  });
  const drop = () => { from = null; row.classList.remove('dragging'); };
  row.addEventListener('pointerup', drop);
  row.addEventListener('pointercancel', drop);
  row.addEventListener('click', (e) => { if (dragged) { e.stopPropagation(); dragged = false; } }, true);
  ends();
}
/* ---------- One year, in full ---------- */
function openYear(i) {
  const { data } = current;
  const y = data.years[i];
  $('year-title').textContent = y.label;
  $('year-dates').textContent = `${showDate(y.from)} to ${showDate(y.to)}`;
  $('year-body').innerHTML = yearDetails(data, i);
  const papers = current.order.filter((f) => f.year === y.label);
  $('year-papers').innerHTML = papers.length ? `<h4>Filings</h4>${papers.map((f) => `<button type="button" data-doc="${esc(f.id)}">${esc(filingName(data, f))}</button>`).join('')}` : '';
  $('year-papers').onclick = (e) => { const b = e.target.closest('[data-doc]'); if (b) openFiling(b.dataset.doc, yearFilings(y.label)); };
  openAtTop($('year'));
}
for (const d of document.querySelectorAll('dialog')) {
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
}

/* ---------- Scrolling ---------- */
/** The screen height at which a step counts as reached. */
const readingLine = () => (isPhone() ? $('stage').getBoundingClientRect().height + HEADER() + 2 : (innerHeight + HEADER()) / 2);
function measure() {
  if (!current) return;
  current.tops = current.els.map((e) => {
    const r = e.getBoundingClientRect();
    return r.top + scrollY + (isPhone() ? 0 : r.height / 2);
  });
  current.line = readingLine();
  follow();
}
function goal() {
  const { tops, line } = current;
  const y = scrollY + line;
  let i = 0;
  while (i < tops.length - 1 && tops[i + 1] <= y) i++;
  if (i === tops.length - 1 || y <= tops[0]) return i;
  // Settle a little around each step, but never stop dead between them.
  const t = (y - tops[i]) / (tops[i + 1] - tops[i]);
  const eased = t * t * (3 - 2 * t);
  return i + eased * eased * (3 - 2 * eased) * 0.7 + eased * 0.3;
}
let shownStep = -1;
function follow() {
  if (!current) return;
  const g = goal();
  const step = Math.round(g);
  if (step === shownStep) return;
  shownStep = step;
  current.els.forEach((e, i) => e.classList.toggle('on', i === step));
  const { kind, focus, years } = current.steps[step];
  const [from, to] = kind === 'years' ? years ?? focus : [-1, -1];
  [...$('rail').children].forEach((b, i) => {
    if (i < from || i > to) return b.removeAttribute('aria-current');
    b.setAttribute('aria-current', 'true');
    if (i === from) $('rail').scrollTo({ left: b.offsetLeft - $('rail').clientWidth / 2 + b.offsetWidth / 2, behavior: calm ? 'instant' : 'smooth' });
  });
}
function goToStep(step) {
  scrollTo({ top: current.tops[step] - current.line + 2, behavior: calm ? 'instant' : 'smooth' });
}
addEventListener('scroll', follow, { passive: true });
addEventListener('resize', measure);
new ResizeObserver(measure).observe($('steps'));

/* ---------- The page ---------- */
function chooseMetric(metric) {
  current.metric = metric;
  document.querySelectorAll('[data-m]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.m) === metric)));
  if (!$('scale')) return;
  const n = view?.taller ?? 1;
  $('scale').textContent = metric
    ? `${n > 1 ? `Profit is drawn ${n.toLocaleString('en-IN')} times taller than sales here, so you can see it. ` : ''}Losses go below the floor.`
    : 'The green top is the part it kept as profit. Red below the floor is a loss.';
  view?.set({ metric });
}

function drawVerdict(data) {
  const { good, worry, ask } = verdict(data);
  const column = (title, cls, items) => (items.length ? `<div class="${cls}"><h3>${title}</h3><ul>${items.map(([a, b]) => `<li><b>${a}</b><span>${b}</span></li>`).join('')}</ul></div>` : '');
  $('verdict').innerHTML = column('What looks good', 'good', good) + column('What to worry about', 'worry', worry) + column('What to ask for', 'ask', ask);
}

function drawFilings(data) {
  const kinds = new Map();
  for (const f of data.filings) kinds.set(f.form, [...(kinds.get(f.form) ?? []), f]);
  const order = [...Object.keys(KINDS), ...kinds.keys()];
  const groups = [...new Set(order)].filter((k) => kinds.has(k));
  const gist = (f) => {
    if (f.form === 'Accounts') return `${f.year}: ${f.revenue} sales, ${Math.abs(f.profit)} ${f.profit < 0 ? 'loss' : 'profit'}, in ${f.unit}`;
    if (f.form === 'Annual return') return `${f.year}: ${f.shareholders} ${f.shareholders === 1 ? 'owner' : 'owners'}`;
    return f.name ?? f.lender ?? f.directors?.join(', ') ?? (f.shares ? `${f.shares.toLocaleString('en-IN')} shares` : f.id);
  };
  $('kinds').innerHTML = groups.map((k) => `<details class="kind"><summary><b>${esc(k)}</b><span>${KINDS[k] ?? 'We don’t know this form, so it’s listed here but not used in the story.'}</span><i>${kinds.get(k).length}</i></summary><ul>${
    kinds.get(k).map((f) => `<li><button type="button" data-doc="${esc(f.id)}"><span>${showDate(f.filed)}</span><span>${esc(gist(f))}${f.dateDoubtful ? ' (this date can’t be right)' : ''}</span><u>Read it</u></button></li>`).join('')
  }</ul></details>`).join('');
}

async function show(raw) {
  const data = clean(raw);
  document.title = `${data.company}, from filings to story`;
  $('name').textContent = data.company;
  $('name').title = data.company;
  if (!data.rawCount) return showState('No filings yet', `${data.company} hasn’t filed anything in this file. Its story starts with its first form.`);
  if (!data.filings.length) {
    const some = data.skipped.slice(0, 8).map((s) => `${s.id}: ${s.why}`);
    if (data.skipped.length > 8) some.push(`And ${data.skipped.length - 8} more`);
    return showState('None of these filings could be read', 'Every record in the file has a problem. Fix these and open it again.', { items: some });
  }

  view?.destroy();
  view = null;
  shownStep = -1;
  const steps = buildStory(data);
  $('steps').innerHTML = steps.map((s) => `<article class="step"><div class="card">${s.html}</div></article>`).join('');
  $('rail').innerHTML = data.years.map((y) => `<button type="button"><span class="cc">${y.label.slice(0, 2)}</span>${y.label.slice(2)}</button>`).join('');
  drawVerdict(data);
  const fixes = fixesMade(data);
  $('fixed').hidden = !fixes.length;
  $('fixes').innerHTML = fixes.map(([a, b, c]) => `<tr><th scope="row">${esc(a)}</th><td data-l="In the file">${esc(b)}</td><td data-l="What we did">${esc(c)}</td></tr>`).join('');
  drawFilings(data);
  $('state').hidden = true;
  $('page').hidden = false;
  current = { data, steps, els: [...document.querySelectorAll('.step')], tops: [], line: 0, metric: 0, order: [...data.filings].sort((a, b) => a.year.localeCompare(b.year) || a.filed.localeCompare(b.filed)) };
  scrollTo({ top: 0, behavior: 'instant' });
  drawShelf(data, current.order);
  measure();
  chooseMetric(0);

  const mine = current;
  try {
    const { createScene } = await import('./scene.js');
    const made = await createScene({
      stage: $('stage'), data, steps, fields, goal: () => (current === mine ? goal() : 0), isPhone, calm,
      onPaper: (id, about) => openFiling(id, about ? noteFilings(about) : everyFiling()),
      onYear: openYear,
    });
    if (current !== mine) return made.destroy();
    view = made;
    view.set({ metric: mine.metric });
  } catch (error) {
    console.error(error);
    if (current === mine) $('stage').innerHTML = '<p class="no3d">The 3D view can’t run on this device. The story still has every fact.</p>';
  }
}

$('rail').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const i = [...$('rail').children].indexOf(b);
  // The later step of a chapter only covers the year whose unit was corrected, and those after it.
  const wrong = current.steps.findIndex((s) => s.wrong !== undefined && i > s.wrong && i <= s.years[1]);
  goToStep(wrong >= 0 ? wrong + 1 : current.steps.findIndex((s) => s.kind === 'years' && i >= s.years[0] && i <= s.years[1]));
};
$('steps').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.m) chooseMetric(Number(b.dataset.m));
  if (b.dataset.open) {
    const beside = b.closest('.read');
    openFiling(b.dataset.open, beside ? noteFilings([...beside.children].map((x) => x.dataset.open)) : everyFiling());
  }
  if (b.dataset.year) openYear(Number(b.dataset.year));
  if ('next' in b.dataset) goToStep(1);
};
$('kinds').onclick = (e) => {
  const b = e.target.closest('[data-doc]');
  if (b) openFiling(b.dataset.doc, kindFilings(current.data.filings.find((f) => f.id === b.dataset.doc).form));
};

/* ---------- Loading ---------- */
async function open(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return showState('We can’t read this file', 'It isn’t a valid JSON file. It may be damaged, or a different kind of file.');
  }
  try {
    await show(raw);
  } catch (error) {
    if (!(error instanceof FileProblem)) console.error(error);
    showState('We can’t read this file', error instanceof FileProblem ? error.message : 'Something in it is laid out in a way we don’t expect.');
  }
}
async function start() {
  let text;
  try {
    const response = await fetch(new URL('../data/filings.json', import.meta.url));
    if (!response.ok) throw new Error(`filings.json returned ${response.status}`);
    text = await response.text();
  } catch (error) {
    console.error(error);
    return showState('The filings didn’t load', 'Check your connection and try again.', { retry: start });
  }
  await open(text);
}
$('file').onchange = async (e) => {
  const [file] = e.target.files;
  e.target.value = '';
  if (!file) return;
  if (file.size > 5e6) return showState('This file is too big', 'Filings files are usually tiny. This page opens files up to 5 MB.');
  await open(await file.text());
};
start();
