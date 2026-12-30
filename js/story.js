// Writes the story from the cleaned data. Every sentence comes from a filing;
// nothing here is specific to one company.
import { showDate } from './clean.js';

/** How many papers the 3D pile can hold before it gets slow and crowded. */
export const MOST_PAPERS = 80;

export const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const num = (n, d = 1) => Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
/** Lakh, moving to crore once the lakh figure is too long to read. */
export const money = (n) => (Math.abs(n) >= 10000 ? `₹${num(n / 100, 0)} crore` : `₹${tidy(n)} lakh`);
/** One decimal, but only when it says something: 11, not 11.0. */
const tidy = (n) => num(n, 1).replace(/\.0$/, '');
/** For headlines: ₹18 lakh, ₹11 crore. */
const about = (n) => (Math.abs(n) >= 100 ? `₹${num(n / 100, Math.abs(n) < 1000 && Math.round(n / 10) % 10 ? 1 : 0)} crore` : `₹${Math.abs(n) < 10 ? tidy(n) : num(n, 0)} lakh`);
const rupees = (n) => money(Math.round(n / 1000) / 100);
const list = (names) => (names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} others` : names.join(', ').replace(/, ([^,]*)$/, ' and $1'));
const kept = (a) => Math.round((a.profit / a.revenue) * 100);
const total = (filings, key) => rupees(filings.reduce((sum, f) => sum + f[key], 0));
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const span = (years) => (years.length === 1 ? years[0].label : `${years[0].label} to ${years.at(-1).label}`);

const knownBefore = (data, i) => data.years.slice(0, i).filter((y) => y.accounts);

/** Sales growth on the year before, in percent. Null when that year can't be seen. */
function growth(data, i) {
  const [now, before] = [data.years[i]?.accounts, data.years[i - 1]?.accounts];
  return now && before?.revenue ? Math.round((now.revenue / before.revenue - 1) * 100) : null;
}

/* ---------- One line about one year ---------- */
function yearLine(data, i, most = 3) {
  const y = data.years[i];
  const a = y.accounts;
  const of = (form) => y.events.filter((f) => f.form === form);
  const bits = [];
  if (!a) bits.push('No accounts in the file');
  else {
    const before = knownBefore(data, i);
    const g = growth(data, i);
    const best = before.length > 1 && before.every((v) => v.accounts.revenue < a.revenue);
    if (a.profit < 0) bits.push(`${y.partYear ? 'A short first year, with a' : 'A'} loss of ${money(-a.profit)}`);
    else if (before.length && !before.some((v) => v.accounts.profit > 0)) bits.push(`First profit: ${money(a.profit)}`);
    else if (before.length && before.at(-1).accounts.profit < 0) bits.push(`Back in profit: ${money(a.profit)}`);
    else if (g >= 100) bits.push('Sales more than doubled');
    else if (best && i === data.years.length - 1) bits.push(`Best year yet: ${money(a.revenue)} in sales`);
    else if (g) bits.push(`Sales ${g > 0 ? 'up' : 'down'} ${Math.abs(g)}%`);
    else bits.push(`${money(a.revenue)} in sales`);
  }
  const [shares, loans, repaid] = ['Share allotment', 'Loan registered', 'Loan repaid'].map(of);
  if (shares.length) bits.push(`New shares brought in ${total(shares, 'raised_inr')}`);
  if (loans.length) bits.push(`Borrowed ${total(loans, 'amount_inr')}${loans.length > 1 ? ` in ${loans.length} loans` : ''}`);
  if (repaid.length) bits.push(`Repaid ${total(repaid, 'amount_inr')}`);
  const [left, joined] = [of('Director left').length, of('Director joined').length];
  if (left && joined) bits.push(left + joined === 2 ? 'One director left, another joined' : 'Several directors changed');
  else if (left) bits.push(`${plural(left, 'director')} left`);
  else if (joined) bits.push(`${plural(joined, 'director')} joined`);
  const owners = y.annualReturn?.shareholders;
  const before = data.years.slice(0, i).findLast((v) => v.annualReturn);
  if (owners != null && before && before.annualReturn.shareholders !== owners) bits.push(`${plural(owners, 'owner')}, ${owners > before.annualReturn.shareholders ? 'up' : 'down'} from ${before.annualReturn.shareholders} in ${before.label}`);
  return `${bits.slice(0, most).join('. ')}.`;
}

/* ---------- Everything about one year, for its pop-up ---------- */
export function yearDetails(data, i) {
  const y = data.years[i];
  const a = y.accounts;
  const out = [];
  if (a) {
    out.push(`<dl class="stats"><div><dt>Sales</dt><dd>${money(a.revenue)}</dd></div><div><dt>${a.profit < 0 ? 'Loss' : 'Profit'}</dt><dd>${money(Math.abs(a.profit))}</dd></div></dl>`);
    if (a.revenue) out.push(`<p>It ${a.profit < 0 ? 'lost' : 'kept'} about ₹${Math.abs(kept(a))} for every ₹100 it sold.</p>`);
  } else out.push('<p>No accounts for this year are in the file, so we leave a gap.</p>');
  const says = [];
  for (const f of y.events) {
    if (f.form === 'Incorporation') says.push(`${esc(list(f.directors))} registered the company with ${rupees(f.capital_inr)}.`);
    if (f.form === 'Share allotment') says.push(`It sold ${f.shares.toLocaleString('en-IN')} new shares for ${rupees(f.raised_inr)}. That is owners’ money, so it isn’t repaid like a loan.`);
    if (f.form === 'Loan registered') says.push(`It borrowed ${rupees(f.amount_inr)} from ${esc(f.lender)}.`);
    if (f.form === 'Loan repaid') says.push(`It repaid ${rupees(f.amount_inr)} to ${esc(f.lender)}.`);
    if (f.form === 'Director left') says.push(`${esc(f.name)} left as director.`);
    if (f.form === 'Director joined') says.push(`${esc(f.name)} joined as director.`);
  }
  if (y.annualReturn) says.push(`The yearly return lists ${plural(y.annualReturn.shareholders, 'owner')}.`);
  for (const l of data.loans.filter((l) => l.doubtful && l.repaid.year === y.label)) says.push(`A filing says the ${rupees(l.repaid.amount_inr)} loan was repaid on ${showDate(l.repaid.filed)}. That is before it was registered, so we treat the date as unknown.`);
  if (says.length) out.push(`<ul class="plain">${says.map((s) => `<li>${s}</li>`).join('')}</ul>`);
  if (a?.corrected) out.push(note('Our correction', `The filing says ${a.asFiled.revenue} lakhs. We read it as ${a.asFiled.revenue} crores.`));
  if (a?.replaced) out.push(note('Filed twice', `We use the ${a.revised ? 'version marked “Revised”' : 'later version'}. Sales went from ${money(a.replaced.revenue)} to ${money(a.revenue)}, and profit from ${signed(a.replaced.profit)} to ${signed(a.profit)}.`));
  if (a && a.unit !== 'lakhs') out.push(note(`Filed in ${a.unit}`, `The filing says ${a.original.revenue} ${a.unit}, which is ${money(a.revenue)}.`));
  return out.join('');
}
/** Two sets of accounts for one year need telling apart. */
export function filingName(data, f) {
  const a = data.years.find((y) => y.label === f.year)?.accounts;
  if (a?.replaced?.id === f.id) return `${f.form} (first version)`;
  if (a?.replaced && a.id === f.id) return `${f.form} (${a.revised ? 'revised' : 'later version'})`;
  return f.form;
}

/** Whether the story uses a filing as it stands, and what we changed if not. */
export function howUsed(data, f) {
  const out = [];
  const a = f.form === 'Accounts' ? data.years.find((y) => y.label === f.year)?.accounts : null;
  if (a?.replaced?.id === f.id) return { changed: true, text: `Not used. The company filed a ${a.revised ? 'revised' : 'later'} version, ${esc(a.id)}, so we use that one.` };
  if (a) {
    const figures = `sales of ${money(a.revenue)} and ${a.profit < 0 ? 'a loss' : 'a profit'} of ${money(Math.abs(a.profit))}`;
    if (a.corrected) out.push(`We read the unit as crores, giving ${figures}. This is our correction, not the company’s.`);
    else if (a.unit !== 'lakhs') out.push(`Converted to ${figures}, so every year can be compared.`);
    if (a.replaced) out.push(`Used in place of ${esc(a.replaced.id)}, which was filed first.`);
  }
  if (f.dateDoubtful) out.push('We don’t use this date. It is before the loan was registered, so both can’t be right.');
  const twice = data.duplicates.find((d) => d.id === f.id);
  if (twice) out.push(`This filing is in the file twice${twice.dates[0] !== twice.dates[1] ? `, dated ${twice.dates.map(esc).join(' and ')}` : ''}. We count it once.`);
  return out.length ? { changed: true, text: out.join(' ') } : { changed: false, text: 'Used as filed. Nothing was changed.' };
}

const signed = (n) => (n < 0 ? `a loss of ${money(-n)}` : money(n));
const note = (title, text, filings = []) => `<div class="fix"><b>${title}</b><p>${text}</p>${filings.length ? `<div class="read">${filings.map((f) => `<button type="button" data-open="${esc(f.id)}">Read the ${f.what}</button>`).join('')}</div>` : ''}</div>`;

/* ---------- Splitting the years into chapters ---------- */
/** Good stretches and hard ones. Early losses belong to starting up. */
function phases(data) {
  const out = [];
  let earned = false;
  data.years.forEach((y, i) => {
    const hard = earned && (!y.accounts || y.accounts.profit < 0);
    if (y.accounts?.profit > 0) earned = true;
    if (!out.length || out.at(-1).hard !== hard) out.push({ hard, from: i, to: i });
    else out.at(-1).to = i;
  });
  if (out.length <= 5) return out;
  // Too many ups and downs to give each a chapter: use five equal stretches.
  const n = data.years.length;
  return Array.from({ length: 5 }, (_, k) => ({ even: true, from: Math.floor((k * n) / 5), to: Math.floor(((k + 1) * n) / 5) - 1 }));
}

function phaseTitle(data, p, k) {
  const years = data.years.slice(p.from, p.to + 1);
  if (p.even) return span(years);
  if (p.hard) return years.every((y) => !y.accounts) ? (years.length === 1 ? 'A year we can’t see' : 'Years we can’t see') : years.length === 1 ? 'A hard year' : 'The hard years';
  if (k === 0) return data.start ? 'Starting up' : 'The early years';
  const peak = Math.max(...knownBefore(data, p.from).map((y) => y.accounts.revenue));
  return years.some((y) => y.accounts?.revenue > peak) ? 'The comeback' : 'Back in profit';
}

const row = (data, i, most) => `<li><button type="button" data-year="${i}"><b>${data.years[i].label}</b><span>${yearLine(data, i, most)}</span></button></li>`;
function rows(data, indexes) {
  if (indexes.length <= 4) return `<ul class="years">${indexes.map((i) => row(data, i)).join('')}</ul>`;
  return `<ul class="years">${row(data, indexes[0], 2)}<li class="more">${indexes.length - 2} more years between. Tap a column to see one.</li>${row(data, indexes.at(-1), 2)}</ul>`;
}

/** The largest of 1, 2, 5, 10, 20, 50… that is not above n. */
export function roundDown(n) {
  if (!(n >= 1)) return 1;
  const power = 10 ** Math.floor(Math.log10(n));
  return [5, 2, 1].map((k) => k * power).find((k) => k <= n);
}

/** Early years of a company that grew a lot would look flat, so draw that chapter taller. */
function zoomFor(data, from, to) {
  const top = (years) => Math.max(0, ...years.map((y) => y.accounts?.revenue ?? 0));
  const share = top(data.years.slice(from, to + 1)) / top(data.years);
  return share > 0 && share < 0.15 ? roundDown(0.6 / share) : 1;
}

function chapters(data) {
  return phases(data).flatMap((p, k) => {
    const all = Array.from({ length: p.to - p.from + 1 }, (_, n) => p.from + n);
    const title = phaseTitle(data, p, k);
    const focus = [p.hard && p.from ? p.from - 1 : p.from, p.to];
    const zoom = zoomFor(data, p.from, p.to);
    const zoomNote = zoom > 1 ? `<p class="small">These columns are drawn ${zoom.toLocaleString('en-IN')} times taller, so you can see them.</p>` : '';
    const odd = data.loans.filter((l) => l.doubtful && all.some((i) => data.years[i].label === l.registered.year));
    const loan = odd[0];
    const loanNote = odd.length > 1 ? note('Were these loans repaid?', `${odd.length} loans were repaid, on paper, before they were even registered. We can’t be sure they are cleared.`) : loan ? note('Was the loan repaid?', `The filing says so, on ${showDate(loan.repaid.filed)}. But the loan was only registered on ${showDate(loan.registered.filed)}, so we can’t be sure.`, [{ id: loan.registered.id, what: 'loan' }, { id: loan.repaid.id, what: 'repayment' }]) : '';
    const loanPapers = loan ? [loan.registered, loan.repaid].map((f, n) => ({ id: f.id, year: data.years.findIndex((y) => y.label === loan.registered.year) + n })) : [];
    const wrong = all.find((i) => data.years[i].accounts?.corrected);
    if (wrong === undefined) return [{ years: [p.from, p.to], focus, zoom, papers: loanPapers, html: `<h2>${title}</h2>${rows(data, all)}${loanNote}${zoomNote}` }];
    const { asFiled } = data.years[wrong].accounts;
    const fall = Math.round((1 - asFiled.revenue / knownBefore(data, wrong).at(-1).accounts.revenue) * 100);
    const [before, after] = [all.filter((i) => i < wrong), all.filter((i) => i >= wrong)];
    return [
      { years: [p.from, p.to], focus, zoom, wrong, papers: [{ id: data.years[wrong].accounts.id, year: wrong }], html: `<h2>${title}</h2>${before.length ? rows(data, before) : ''}${note(`Then a ${fall}% collapse?`, `The ${data.years[wrong].label} filing says sales were only ${asFiled.revenue} lakh.`, [{ id: data.years[wrong].accounts.id, what: 'filing' }])}${zoomNote}` },
      { years: [p.from, p.to], focus, zoom, papers: [], html: `<h2>It was the unit, not the sales</h2><p>Read as ${asFiled.revenue} crore, it fits the years around it. This is our correction, not the company’s.</p>${rows(data, after)}${loanNote}${zoomNote}` },
    ];
  });
}

/* ---------- The short answer ---------- */
function headline(data) {
  const known = data.years.filter((y) => y.accounts);
  if (!known.length) return `${plural(data.rawCount, 'filing')}, but no accounts yet`;
  const [first, last] = [known[0].accounts, known.at(-1).accounts];
  if (known.length === 1) return `It sold ${about(last.revenue)} in ${known[0].label}`;
  const [a, b] = [about(first.revenue), about(last.revenue)];
  const now = last.profit < 0 ? 'but it is losing money' : 'and it makes a profit';
  return a === b ? `Sales are steady at ${b}, ${now}` : `Sales ${last.revenue > first.revenue ? 'grew' : 'fell'} from ${a} to ${b} a year, ${now}`;
}

function worries(data) {
  const out = [];
  const doubtful = data.loans.filter((l) => l.doubtful).map((l) => l.registered);
  const unpaid = data.loans.filter((l) => !l.repaid).map((l) => l.registered);
  if (doubtful.length === 1) out.push([`The ${total(doubtful, 'amount_inr')} loan may still be owed`, 'Its repayment is dated before the loan began.']);
  if (doubtful.length > 1) out.push([`${doubtful.length} loans may still be owed`, `They add up to ${total(doubtful, 'amount_inr')}. Each repayment is dated before its loan began.`]);
  if (unpaid.length === 1) out.push([`A ${total(unpaid, 'amount_inr')} loan is still open`, `No filing shows it was repaid to ${esc(unpaid[0].lender)}.`]);
  if (unpaid.length > 1) out.push([`${unpaid.length} loans are still open`, `They add up to ${total(unpaid, 'amount_inr')}. No filing shows they were repaid.`]);
  const m = data.missingAccounts;
  if (m.length) out.push([m.length === 1 ? `The ${m[0]} accounts are missing` : `Accounts for ${m.length} years are missing`, 'Nothing in the file shows how it did then.']);
  const fixed = data.years.filter((y) => y.accounts?.corrected).map((y) => y.label);
  if (fixed.length) out.push([fixed.length > 2 ? `Figures for ${fixed.length} years rely on our correction` : `The ${list(fixed)} figures rely on our correction`, 'Only the original accounts can confirm the unit.']);
  const last = data.years.length - 1;
  if (data.years[last]?.accounts?.profit < 0) out.unshift(['It lost money in its latest year', `The loss was ${money(-data.years[last].accounts.profit)}.`]);
  const g = [last - 2, last - 1, last].map((i) => growth(data, i));
  if (g.every((v) => v !== null) && g[0] > g[1] && g[1] > g[2]) out.push([g[2] > 0 ? 'Growth is slowing' : 'Sales have stopped growing', `Sales changed by ${g.join('%, ').replace(/, ([^,]*)$/, ' and then $1')}% over the last three years.`]);
  return out.slice(0, 5);
}

export function verdict(data) {
  const good = [];
  const last = data.years.length - 1;
  let from = last;
  while (from > 0 && growth(data, from) > 0) from--;
  if (last - from >= 2) good.push([`Sales have grown ${last - from} years in a row`, `From ${money(data.years[from].accounts.revenue)} to ${money(data.years[last].accounts.revenue)}.`]);
  else if (last - from === 1) good.push([`Sales grew ${growth(data, last)}% in its latest year`, `From ${money(data.years[from].accounts.revenue)} to ${money(data.years[last].accounts.revenue)}.`]);
  const known = data.years.filter((y) => y.accounts);
  let p = known.length;
  while (p > 0 && known[p - 1].accounts.profit > 0) p--;
  const run = known.slice(p);
  if (run.length >= 2) {
    good.push(['It keeps making a profit', `Every set of accounts since ${run[0].label} shows one.`]);
    const [a, b] = [kept(run[0].accounts), kept(run.at(-1).accounts)];
    if (b > a) good.push(['It keeps more of each sale', `About ₹${b} of every ₹100 now, up from ₹${a} in ${run[0].label}.`]);
  }
  if (run.length === 1) good.push(['It made a profit in its latest accounts', `${money(run[0].accounts.profit)} in ${run[0].label}.`]);
  const ask = [];
  if (data.loans.some((l) => l.doubtful || !l.repaid)) ask.push(['Proof from the bank', data.loans.filter((l) => l.doubtful || !l.repaid).length > 1 ? 'Are the loans fully repaid?' : 'Is the loan fully repaid?']);
  if (data.missingAccounts.length) ask.push(['The missing accounts', data.missingAccounts.length > 3 ? `For ${data.missingAccounts.length} years.` : `For ${list(data.missingAccounts)}.`]);
  if (known.some((y) => y.accounts.corrected)) ask.push(['The original accounts', `For ${list(known.filter((y) => y.accounts.corrected).map((y) => y.label))}, to confirm the unit.`]);
  ask.push(['Cash, debts and assets today', 'These filings don’t show them.']);
  ask.push(['What it sells, and to whom', 'No filing describes its products or customers.']);
  return { good, worry: worries(data), ask };
}

export function buildStory(data) {
  const n = data.rawCount;
  const extra = data.duplicates.length;
  const bad = data.skipped.length;
  const checks = worries(data).slice(0, 3);
  const everyone = [0, data.years.length - 1];
  const any = data.years.some((y) => y.accounts);
  return [
    { kind: 'answer', focus: everyone, papers: [], html: `<h1>${headline(data)}</h1>${checks.length ? `<p class="lead">Before you trust it with money, check:</p><ul class="checks">${checks.map(([t]) => `<li>${t}</li>`).join('')}</ul>` : ''}<button type="button" class="go" data-next>See how it got here</button>${data.note ? `<p class="small">${esc(data.note)}</p>` : ''}${bad ? `<p class="small">${plural(bad, 'record')} couldn’t be used. <a href="#fixed">See why</a></p>` : ''}` },
    { kind: 'pile', focus: everyone, papers: [], html: `<h2>It all comes from ${plural(n, 'filing')}</h2><p>Companies send forms like these to the government. On their own, they are hard to read.</p>${n > MOST_PAPERS ? `<p class="small">You are seeing ${MOST_PAPERS} of them here. The story uses them all.</p>` : ''}` },
    { kind: 'sort', focus: everyone, papers: [], html: `<h2>So we sorted them by year</h2><p>${extra ? `${extra === 1 ? 'One paper was' : `${extra} papers were`} in the pile twice, so there are really ${n - extra}. ` : ''}${bad ? `${bad} couldn’t be used. ` : ''}</p><div id="shelf"></div>` },
    ...chapters(data).map((c) => ({ kind: 'years', ...c })),
    { kind: 'whole', focus: everyone, papers: [], html: any
      ? '<h2>The whole picture</h2><div class="seg" role="group" aria-label="What the columns show"><button type="button" data-m="0" aria-pressed="true">Sales</button><button type="button" data-m="1" aria-pressed="false">Profit</button></div><p id="scale" aria-live="polite"></p><p>Tap a column for that year’s details.</p>'
      : '<h2>No sales to show yet</h2><p>This file has no accounts we can use, so there is nothing to chart.</p>' },
  ];
}

export function fixesMade(data) {
  const out = [];
  const twice = data.duplicates.map((d) => d.id);
  if (twice.length > 3) out.push(['Listed twice', `${twice.length} filings: ${twice.join(', ')}`, 'Each counted once']);
  else for (const id of twice) out.push(['Listed twice', `${id} appears two times`, 'Counted once']);
  const mixed = data.duplicates.find((d) => d.dates[0] !== d.dates[1]);
  const dates = data.source.map((f) => String(f?.filed ?? ''));
  const slash = dates.find((d) => d.includes('/'));
  if (slash && dates.some((d) => d.includes('-'))) out.push(['Mixed dates', mixed ? mixed.dates.join(' and ') : `Some like ${slash}, some not`, 'Shown as day/month/year']);
  const units = [...new Set(data.filings.filter((f) => f.form === 'Accounts').map((f) => f.unit))];
  if (units.length > 1) out.push(['Mixed units', `Money in ${list(units)}`, 'Everything in ₹ lakh']);
  for (const y of data.years) {
    if (y.accounts?.corrected) out.push(['Wrong unit', `${y.label} sales: ${y.accounts.asFiled.revenue} lakhs`, `Read as ${y.accounts.asFiled.revenue} crores. This is our judgement`]);
    if (y.accounts?.replaced) out.push(['Two versions', `${y.label} accounts filed twice`, y.accounts.revised ? 'Used the revised one' : 'Used the later one']);
  }
  const odd = data.loans.filter((l) => l.doubtful);
  if (odd.length > 3) out.push(['Impossible dates', `${odd.length} loans repaid before they were registered: ${odd.map((l) => l.repaid.id).join(', ')}`, 'Repayment dates shown as unknown']);
  else for (const l of odd) out.push(['Impossible date', `Loan repaid ${showDate(l.repaid.filed)}, registered ${showDate(l.registered.filed)}`, 'Repayment date shown as unknown']);
  if (data.missingAccounts.length) out.push(['Missing accounts', data.missingAccounts.join(', '), 'Left as a gap']);
  if (data.missingReturns.length) out.push(['Missing annual returns', data.missingReturns.join(', '), 'We don’t say who owned it in those years']);
  for (const s of data.skipped) out.push(['Couldn’t be used', `${s.id}${s.form ? `, ${s.form}` : ''}: ${s.why}`, 'Left out of the story']);
  return out;
}

export const KINDS = {
  Incorporation: 'Its birth certificate: when it began, who started it and with how much.',
  Accounts: 'Its yearly report card: what it sold and what it kept.',
  'Annual return': 'A yearly check on who owns it.',
  'Share allotment': 'Filed when it creates new shares, with the money raised.',
  'Loan registered': 'Tells the public that a lender has a claim on it.',
  'Loan repaid': 'Tells the public that the claim is over.',
  'Director left': 'Filed when someone stops running it.',
  'Director joined': 'Filed when someone starts running it.',
};
