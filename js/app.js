import { clean, showDate, yearOf } from './clean.js';

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n, d = 1) =>
  Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
const signed = (n) => (n < 0 ? '−' : '') + num(n);
const lakh = (n) => `₹${num(n, Number.isInteger(n) ? 0 : 1)} lakh`;
const inrToLakh = (n) => n / 100000;
const margin = (a) => (a.profit / a.revenue) * 100;

const TOP = 1200; // top of the sales chart, in lakh

// What to say about each year. Figures come from the cleaned data.
const CHAPTERS = {
  '2016-17': { title: 'It starts small, with a small loss', text: 'New companies often lose money at first. This was also a short year, so don’t read too much into the big jump that follows.' },
  '2017-18': { title: 'First full year, first profit', text: 'With a full twelve months of selling, it covered its costs and had a little left over.' },
  '2018-19': { title: 'Sales double and new money comes in', text: 'It sold more than twice as much as the year before, and raised money by creating new shares.' },
  '2019-20': { title: 'A big loan and its worst loss', text: 'Sales slipped 8% and it spent more than it earned. The loan was bigger than half a year’s sales.' },
  '2020-21': { title: 'A year we can’t see', text: 'There are no accounts for this year in the file, so we leave a gap instead of guessing. We do know a director changed.' },
  '2021-22': { title: 'Back in profit, at twice the size', text: 'Sales were about double what they were two years earlier.' },
  '2022-23': { title: 'More growth, and five owners', text: 'Sales grew 55%. The yearly return now lists five shareholders, up from two in 2017-18.' },
  '2023-24': { title: 'Steady growth, once the unit is fixed', text: 'Sales grew 40% if we are right about the unit used in this filing.' },
  '2024-25': { title: 'Past ₹11 crore in sales', text: 'Sales grew another 26%, and yearly profit passed ₹1 crore for the first time.' },
};

const describe = {
  Incorporation: (f) => `Company registered with ${lakh(inrToLakh(f.capital_inr))} of starting capital. Directors: ${f.directors.join(' and ')}`,
  'Share allotment': (f) => `${f.shares.toLocaleString('en-IN')} new shares sold for ${lakh(inrToLakh(f.raised_inr))}, or ₹${f.raised_inr / f.shares} each`,
  'Loan registered': (f) => `${lakh(inrToLakh(f.amount_inr))} loan from ${f.lender} registered`,
  'Loan repaid': (f) => `${lakh(inrToLakh(f.amount_inr))} loan from ${f.lender} repaid`,
  'Director left': (f) => `${f.name} left as director`,
  'Director joined': (f) => `${f.name} joined as director`,
  'Annual return': (f) => `${f.financial_year}: ${f.shareholders} shareholders`,
};

function drawStacks(data) {
  $('stacks').innerHTML = data.years.map((y, col) => {
    const [c, s] = [y.label.slice(0, 2), y.label.slice(2)];
    const yr = `<span class="yr"><span class="cc">${c}</span>${s}</span>`;
    if (!y.accounts) {
      return `<li class="gap" data-y="${y.label}"><a href="#y${y.label}" aria-label="${y.label}: no accounts in the file"><span class="plot"></span>${yr}</a></li>`;
    }
    const { revenue, corrected } = y.accounts;
    const height = (revenue / TOP) * 100;
    const n = Math.ceil(revenue / 100);
    // Top carton first; it is cut down to the part-carton that is left over.
    const cartons = Array.from({ length: n }, (_, i) => {
      const size = i === 0 ? revenue - (n - 1) * 100 : 100;
      return `<i class="carton" style="height:${(size / revenue) * 100}%;--d:${col * 70 + (n - i) * 45}"></i>`;
    }).join('');
    const flag = corrected
      ? `<button type="button" class="flag" aria-label="Why we corrected ${y.label}" popovertarget="unit-note" style="bottom:calc((100% - 28px)*${height / 100} + 58px)"><span class="wide">Corrected</span><span class="narrow">Fixed</span></button>`
      : '';
    return `<li data-y="${y.label}"><a href="#y${y.label}" aria-label="${y.label}: sales ${lakh(revenue)}">
      <span class="plot"><span class="pile" style="height:${height}%"><b style="--d:${col * 70 + n * 45 + 200}">${num(revenue)}</b>${cartons}</span></span>${yr}</a>${flag}</li>`;
  }).join('');
}

function drawSteps(data) {
  const doubtful = data.loan.repaymentDateKnown ? null : data.loan.repaid;
  const events = data.filings.filter((f) => !f.financial_year && f !== doubtful);
  $('steps').innerHTML = data.years.map((y) => {
    const a = y.accounts;
    const c = CHAPTERS[y.label];
    const happened = events.filter((f) => yearOf(f.filed) === y.label).sort((p, q) => p.filed.localeCompare(q.filed));
    const nums = a
      ? `<div class="nums"><span>Sales <b>${lakh(a.revenue)}</b></span><span>${a.profit < 0 ? 'Loss' : 'Profit'} <b>${lakh(Math.abs(a.profit))}</b></span></div>`
      : '';
    const slip = a?.corrected
      ? `The filing says ${a.asFiled.revenue} lakhs. We read it as ${a.asFiled.revenue} crores. This is our correction, not the company’s.`
      : a?.replaced
        ? `The company filed these accounts twice. We use the revised version, which moved sales from ${num(a.replaced.revenue)} to ${num(a.revenue)} and profit from ${num(a.replaced.profit)} to ${num(a.profit)}.`
        : doubtful && happened.includes(data.loan.registered)
          ? `Another filing says this loan was repaid on ${showDate(doubtful.filed)}, before it was registered. That can’t be right, so we treat the repayment date as unknown.`
          : '';
    return `<article class="step" id="y${y.label}" data-y="${y.label}">
      <h2>${c.title}</h2>
      <p class="when">${showDate(y.from)} to ${showDate(y.to)}</p>
      ${nums}<p>${c.text}</p>
      ${happened.length ? `<ul class="happened">${happened.map((f) => `<li>${esc(describe[f.form](f))} (filed ${showDate(f.filed)})</li>`).join('')}</ul>` : ''}
      ${slip ? `<p class="slip">${slip}</p>` : ''}
    </article>`;
  }).join('');
}

/** Fades the years the reader hasn't reached and marks the one being read. */
function followScroll() {
  const steps = [...document.querySelectorAll('.step')];
  const columns = [...document.querySelectorAll('#stacks li')];
  let queued = false;
  const update = () => {
    queued = false;
    const phone = matchMedia('(max-width:820px)').matches;
    const line = innerHeight * (phone ? 0.72 : 0.5);
    let now = -1;
    steps.forEach((s, i) => { if (s.getBoundingClientRect().top < line) now = i; });
    steps.forEach((s, i) => s.classList.toggle('on', i === now));
    columns.forEach((c, i) => {
      c.classList.toggle('now', i === now);
      c.classList.toggle('later', now >= 0 && i > now);
    });
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  update();
}

function drawProfit(data) {
  const [max, min] = [125, -45];
  const at = (v) => ((max - v) / (max - min)) * 100;
  const known = data.years.filter((y) => y.accounts);
  $('bars').innerHTML = data.years.map((y) => {
    const a = y.accounts;
    const lab = `<span class="lab"><span class="cc">${y.label.slice(0, 2)}</span>${y.label.slice(2)}</span>`;
    if (!a) return `<button type="button" disabled><span class="area"><span class="zero" style="top:${at(0)}%"></span><span class="none" style="bottom:${100 - at(0) + 2}%">No accounts</span></span>${lab}</button>`;
    const gain = a.profit >= 0;
    const h = (Math.abs(a.profit) / (max - min)) * 100;
    return `<button type="button" data-y="${y.label}" aria-label="${y.label}: ${gain ? 'profit' : 'loss'} ${lakh(Math.abs(a.profit))}">
      <span class="area"><span class="bar ${gain ? 'gain' : 'loss'}" style="top:${gain ? at(a.profit) : at(0)}%;height:${h}%"></span><span class="zero" style="top:${at(0)}%"></span>
      <span class="val" style="top:calc(${at(a.profit)}% ${gain ? '- 22px' : '+ 2px'})">${signed(a.profit)}</span></span>${lab}</button>`;
  }).join('');

  const show = (label) => {
    const a = known.find((y) => y.label === label).accounts;
    const m = margin(a);
    const size = Math.abs(m);
    document.querySelectorAll('#bars button[data-y]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.y === label));
    const coins = Array.from({ length: 100 }, (_, i) => {
      const part = Math.max(0, Math.min(1, size - i));
      return `<i style="${part ? `--c:var(--${m < 0 ? 'loss' : 'blue'});--p:${part * 100}%` : ''}"></i>`;
    }).join('');
    $('hundred').innerHTML = `<h3>In ${label}, it ${m < 0 ? 'lost' : 'kept'} ₹${size.toFixed(2)} ${m < 0 ? 'for' : 'of'} every ₹100 it sold</h3>
      <div class="coins" aria-hidden="true">${coins}</div>
      <p>${m < 0 ? 'Each circle is ₹1 of sales. The red ones show how much more it spent than it earned.' : 'Each circle is ₹1 of sales. The blue ones are profit, and the rest went on costs.'}</p>`;
  };
  $('bars').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-y]');
    if (b) show(b.dataset.y);
  });
  show(known.at(-1).label);

  $('table').innerHTML = `<thead><tr><th scope="col">Year</th><th scope="col">Sales (₹ lakh)</th><th scope="col">Profit (₹ lakh)</th><th scope="col">Kept per ₹100</th></tr></thead><tbody>${
    data.years.map((y) => y.accounts
      ? `<tr><td>${y.label}${y.accounts.corrected ? '*' : ''}</td><td>${num(y.accounts.revenue)}</td><td>${signed(y.accounts.profit)}</td><td>${signed(margin(y.accounts))}</td></tr>`
      : `<tr><td>${y.label}</td><td colspan="3">No accounts in the file</td></tr>`).join('')
  }</tbody><tfoot><tr><td colspan="4">* Unit corrected by us</td></tr></tfoot>`;
}

function drawPeople(data) {
  const find = (form) => data.filings.find((f) => f.form === form);
  const start = find('Incorporation');
  const [left, joined] = [find('Director left'), find('Director joined')];
  const end = data.filings.map((f) => f.filed).sort().at(-1);
  const time = (iso) => Date.parse(iso);
  const pos = (iso) => ((time(iso) - time(start.filed)) / (time(end) - time(start.filed))) * 100;
  const people = [
    ...start.directors.map((name) => ({ name, from: start.filed, to: name === left.name ? left.filed : end })),
    { name: joined.name, from: joined.filed, to: end },
  ];
  $('directors').innerHTML = people.map((p) => `<div class="person"><b>${esc(p.name)}</b><div class="track"><span style="left:${pos(p.from)}%;width:${pos(p.to) - pos(p.from)}%">${
    p.to !== end ? `Left ${showDate(p.to)}` : p.from !== start.filed ? `Joined ${showDate(p.from)}` : 'Here since the start'
  }</span></div></div>`).join('') + `<div class="scale"><span>${showDate(start.filed)}</span><span>${showDate(end)}, latest filing</span></div>`;

  $('owners').innerHTML = data.years.filter((y) => y.annualReturn).map((y) => {
    const n = y.annualReturn.shareholders;
    const icons = Array.from({ length: n }, (_, i) => `<g transform="translate(${i * 21})"><circle cx="9" cy="8" r="7"/><path d="M0 38V26a9 9 0 0 1 18 0v12z"/></g>`).join('');
    return `<li><svg viewBox="0 0 ${n * 21} 38" preserveAspectRatio="xMinYMid" aria-hidden="true">${icons}</svg><b>${n} owners</b>${y.label}</li>`;
  }).join('');

  const share = find('Share allotment');
  const { registered, repaid } = data.loan;
  const money = [
    ['Starting capital', start.capital_inr, start.filed, ''],
    ['New shares sold', share.raised_inr, share.filed, ''],
    [`Loan from ${registered.lender}`, registered.amount_inr, registered.filed, 'owed'],
  ];
  const most = Math.max(...money.map((m) => m[1]));
  $('money').innerHTML = money.map(([name, amt, date, cls]) => `<li><div class="amt"><span>${esc(name)}, ${showDate(date)}</span><b>${lakh(inrToLakh(amt))}</b></div><div class="fill ${cls}" style="width:${(amt / most) * 100}%"></div></li>`).join('');
  $('loan-note').innerHTML = `<h3>Loan repaid, date unknown</h3><p>The repayment filing says ${showDate(repaid.filed)}, which is before the loan was registered on ${showDate(registered.filed)}. Both can’t be right for the same loan. It could also be an earlier loan, which would mean this one is still owed.</p>`;
}

function drawFixes(data) {
  // Every accounts record in the source, in order, plus the missing year.
  const used = new Map(data.years.filter((y) => y.accounts).map((y) => [y.accounts.original, y]));
  const rows = data.source.filter((f) => f.form === 'Accounts').map((f) => ({ year: f.financial_year, raw: f, now: used.get(f)?.accounts }));
  data.missingAccounts.forEach((label) => {
    const at = rows.findIndex((r) => r.year > label);
    rows.splice(at, 0, { year: label });
  });
  const rawMax = Math.max(...rows.map((r) => r.raw?.revenue ?? 0));
  const cleanMax = Math.max(...rows.map((r) => r.now?.revenue ?? 0));
  $('rows').innerHTML = rows.map((r) => `<div class="row"><div><span class="y">${r.year}</span><div class="b ${r.raw ? '' : 'miss'}">${r.raw ? '' : 'No accounts'}</div><span class="v"></span></div></div>`).join('');
  const els = [...$('rows').children];
  const show = (fixed) => {
    $('show-raw').setAttribute('aria-pressed', !fixed);
    $('show-clean').setAttribute('aria-pressed', fixed);
    rows.forEach((r, i) => {
      const el = els[i];
      el.classList.toggle('off', fixed ? Boolean(r.raw && !r.now) : !r.raw);
      const width = !r.raw ? 100 : fixed ? ((r.now?.revenue ?? 0) / cleanMax) * 100 : (r.raw.revenue / rawMax) * 100;
      el.querySelector('.b').style.width = `${width}%`;
      el.querySelector('.v').textContent = !r.raw ? '' : fixed && r.now ? `${num(r.now.revenue)} lakh` : `${r.raw.revenue} ${r.raw.unit}`;
    });
    $('rows-note').textContent = fixed
      ? 'Same filings, one unit. The repeat and the older 2021-22 version are gone, 2023-24 is read in crores, and the missing year shows as a gap.'
      : 'Bars drawn from the bare numbers. 2018-19 and 2021-22 each appear twice, and 2020-21 is missing without any warning.';
  };
  $('show-raw').addEventListener('click', () => show(false));
  $('show-clean').addEventListener('click', () => show(true));
  show(false);

  const acc = (label) => data.years.find((y) => y.label === label).accounts;
  const [rev, unit] = [acc('2021-22'), acc('2023-24')];
  const dup = data.duplicates[0];
  const { registered, repaid } = data.loan;
  const SURE = { yes: ['', 'Certain'], half: ['half', 'Our judgement, on strong evidence'], no: ['no', 'Can’t be settled from this file'] };
  const problems = [
    ['The same filing appears twice', `${dup.id} listed 2 times`, `${dup.id} counted once`, 'Both copies have the same number and figures. Only the date style differs. That leaves 18 filings out of 19 records.', 'yes'],
    ['Dates are written two ways', dup.dates.join(' and '), showDate(dup.dates[1]), 'We show every date as day/month/year, the style company forms ask for.', 'yes'],
    ['Money is in three different units', '1840000 rupees, 96.4 lakhs, 6.38 crores', '18.4, 96.4 and 638 lakh', 'Everything is now in ₹ lakh. 100 lakh make 1 crore.', 'yes'],
    ['One year has the wrong unit', `2023-24 sales: ${unit.asFiled.revenue} lakhs`, `${unit.asFiled.revenue} crores, or ${num(unit.revenue, 0)} lakh`, 'As filed, sales fell 99%, then jumped to 126 times as much. Read as crores, they sit neatly between 638 and 1,124.6. Profit had the same problem.', 'half'],
    ['One year was filed twice', `2021-22 sales: ${num(rev.replaced.revenue)} lakh`, `${num(rev.revenue)} lakh, from the revised filing`, `The company marked the later filing as revised. Sales went up by ${num(rev.revenue - rev.replaced.revenue)} lakh, but profit went down by ${num(rev.replaced.profit - rev.profit)} lakh.`, 'yes'],
    ['A loan was repaid before it was taken', `Repaid ${showDate(repaid.filed)}, registered ${showDate(registered.filed)}`, 'Repaid, date unknown', 'We don’t guess. The repayment stays off the timeline until the company or bank can confirm it.', 'no'],
  ];
  $('labels').innerHTML = problems.map(([title, before, after, why, sure]) => `<article class="label"><h3>${title}</h3>
    <div class="change"><div><small>In the file</small>${esc(before)}</div><div><small>On this page</small>${esc(after)}</div></div>
    <p>${why}</p><p class="sure ${SURE[sure][0]}">${SURE[sure][1]}</p></article>`).join('');

  $('gaps').innerHTML = [
    [`Accounts for ${data.missingAccounts.join(', ')}`, 'We show a gap. Drawing a line through it would be making up a number.'],
    [`Annual returns for ${data.missingReturns.length} of ${data.years.length} years`, `${data.missingReturns.map((y) => `<span class="nb">${y}</span>`).join(', ')}. They may exist and just not be in this file.`],
    ['What the company does', 'Only its name says packaging. No filing describes its products or customers, so the cartons are our picture, not a fact.'],
    ['Cash, debts and assets', 'A company can be profitable and still run short of cash. These filings can’t tell you.'],
  ].map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join('');

  $('unit-text').textContent = `The filing says ${unit.asFiled.revenue} lakhs. We believe it means ${unit.asFiled.revenue} crores, because the years on either side are 638 and 1,124.6 lakh. This is our correction, not the company’s. Only the original accounts could confirm it.`;
}

function drawFilings(data) {
  const kinds = [
    ['Incorporation', 'Its birth certificate. Shows when it began, who started it and with how much money.'],
    ['Accounts', 'Its yearly report card. Shows what it sold and what it kept.'],
    ['Annual return', 'A yearly check on who owns it.'],
    ['Share allotment', 'Filed when it creates new shares. Shows how much money came in.'],
    ['Loan registered', 'Tells the public that a lender has a claim on the company.'],
    ['Loan repaid', 'Tells the public that the claim is over.'],
    ['Director left', 'Filed when someone stops running the company.'],
    ['Director joined', 'Filed when someone new starts running it.'],
  ];
  const replaced = data.years.map((y) => y.accounts?.replaced?.id);
  const fixed = data.years.filter((y) => y.accounts?.corrected).map((y) => y.accounts.id);
  const tag = (f) =>
    data.duplicates.some((d) => d.id === f.id) ? 'Listed twice'
      : replaced.includes(f.id) ? 'Replaced by revised version'
        : f.note === 'Revised' ? 'Revised version'
          : fixed.includes(f.id) ? 'Unit corrected'
            : f.dateDoubtful ? 'Date doubtful' : '';
  const line = (f) => f.form === 'Accounts'
    ? `${f.financial_year}: sales ${f.revenue}, ${f.profit < 0 ? 'loss' : 'profit'} ${Math.abs(f.profit)} (${f.unit}, as filed)`
    : describe[f.form](f);
  $('kinds').innerHTML = kinds.map(([form, use]) => {
    const list = data.filings.filter((f) => f.form === form);
    return `<details class="kind"><summary><b>${form}</b><span>${use}</span><i>${list.length} ${list.length === 1 ? 'filing' : 'filings'}</i></summary>${
      list.map((f) => {
        const originals = data.source.filter((r) => r.id === f.id);
        return `<details class="filing"><summary><span>${showDate(f.filed)}</span><span>${esc(line(f))} ${tag(f) ? `<span class="tag">${tag(f)}</span>` : ''}</span><u>See original</u></summary>
          <small>${originals.length > 1 ? 'Both records exactly as they appear in the file' : 'Exactly as it appears in the file'}</small>${originals.map((o) => `<pre>${esc(JSON.stringify(o, null, 1))}</pre>`).join('')}</details>`;
      }).join('')
    }</details>`;
  }).join('');
}

try {
  const response = await fetch(new URL('../data/filings.json', import.meta.url));
  if (!response.ok) throw new Error(`filings.json returned ${response.status}`);
  const raw = await response.json();
  const data = { ...clean(raw), source: raw.filings };
  drawStacks(data);
  drawSteps(data);
  drawProfit(data);
  drawPeople(data);
  drawFixes(data);
  drawFilings(data);
  followScroll();
  $('stacks').classList.add('drop');
} catch (error) {
  console.error(error);
  const p = document.createElement('p');
  p.className = 'error';
  p.textContent = 'The filings could not be loaded. If you opened this file directly, start it with "npm start" and visit http://localhost:8000.';
  document.body.prepend(p);
}
