// Writes the story from the cleaned data. Every sentence comes from a filing;
// nothing here is specific to one company.
import { showDate } from './clean.js';

export const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const num = (n, d = 1) => Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
/** Lakh, moving to crore once the lakh figure is too long to read. */
export const money = (n) => (Math.abs(n) >= 10000 ? `₹${num(n / 100, 0)} crore` : `₹${num(n, Number.isInteger(n) ? 0 : 1)} lakh`);
const rupees = (n) => money(Math.round(n / 1000) / 100);
const list = (names) => (names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} others` : names.join(', ').replace(/, ([^,]*)$/, ' and $1'));
const times = (n) => (n >= 10 ? Math.round(n) : n.toFixed(1).replace('.0', ''));

const stats = (y) => {
  const { revenue, profit } = y.accounts;
  return `<dl class="stats"><div><dt><i style="--c:var(--main)"></i>Sales</dt><dd>${money(revenue)}</dd></div><div><dt><i style="--c:var(--${profit < 0 ? 'loss' : 'gain'})"></i>${profit < 0 ? 'Loss' : 'Profit'}</dt><dd>${money(Math.abs(profit))}</dd></div></dl>`;
};
const fix = (title, text) => `<div class="fix"><b>${title}</b><p>${text}</p></div>`;
export const yearPanel = (y) => `<p class="when"><b>${y.label}</b></p>${y.accounts ? stats(y) : '<p>No accounts in the file</p>'}`;

function happened(y) {
  const of = (form) => y.events.filter((f) => f.form === form);
  const out = [];
  for (const f of of('Incorporation')) out.push(`${esc(list(f.directors))} registered the company with ${rupees(f.capital_inr)}.`);
  for (const f of of('Share allotment')) out.push(`It sold ${f.shares.toLocaleString('en-IN')} new shares for ${rupees(f.raised_inr)}. That is owners’ money, so it isn’t repaid like a loan.`);
  for (const f of of('Loan registered')) out.push(`It borrowed ${rupees(f.amount_inr)} from ${esc(f.lender)}.`);
  for (const f of of('Loan repaid')) out.push(`It repaid ${rupees(f.amount_inr)} to ${esc(f.lender)}.`);
  const [left, joined] = [of('Director left'), of('Director joined')].map((l) => l.map((f) => f.name));
  if (left.length && joined.length) out.push(`${esc(list(left))} left as director and ${esc(list(joined))} joined.`);
  else if (left.length) out.push(`${esc(list(left))} left as director.`);
  else if (joined.length) out.push(`${esc(list(joined))} joined as director.`);
  return out;
}

function chapter(data, i) {
  const y = data.years[i];
  const a = y.accounts;
  const when = `<p class="when">${showDate(y.from)} to ${showDate(y.to)}</p>`;
  const events = happened(y);
  const has = (form) => y.events.some((f) => f.form === form);
  const owners = y.annualReturn?.shareholders;
  const before = data.years.slice(0, i).filter((v) => v.annualReturn).at(-1);
  if (owners != null && before && before.annualReturn.shareholders !== owners) {
    events.push(`The yearly return lists ${owners} ${owners === 1 ? 'owner' : 'owners'}. In ${before.label} there ${before.annualReturn.shareholders === 1 ? 'was' : 'were'} ${before.annualReturn.shareholders}.`);
  }
  const loan = data.loans.find((l) => l.doubtful && l.registered.year === y.label);
  const loanNote = loan ? fix('Repaid before it was borrowed?', `A filing says this loan was repaid on ${showDate(loan.repaid.filed)}. It was only registered on ${showDate(loan.registered.filed)}. We show the repayment date as unknown.`) : '';

  if (!a) {
    return [{ y: i, html: `<h2>A year we can’t see</h2>${when}<p>No accounts for this year are in the file. We leave the space empty and don’t guess.</p>${events.length ? `<p>${events.join(' ')}</p>` : ''}${loanNote}` }];
  }

  const known = data.years.slice(0, i).filter((v) => v.accounts);
  const last = known.at(-1);
  const next = data.years.slice(i + 1).find((v) => v.accounts);
  const gap = last && data.years[i - 1] !== last;
  const ratio = last?.accounts.revenue ? a.revenue / last.accounts.revenue : null;
  const pct = ratio === null ? null : Math.round(Math.abs(ratio - 1) * 100);
  const says = [];

  if (a.corrected) {
    const fall = Math.round((1 - a.asFiled.revenue / last.accounts.revenue) * 100);
    return [
      { y: i, filed: true, html: `<h2>Did sales really collapse?</h2>${when}<p>The filing says sales were ${a.asFiled.revenue} lakh. That would be a ${fall}% fall, followed by a jump to ${money(next.accounts.revenue)}.</p>` },
      { y: i, html: `<h2>No. The unit looks wrong</h2>${when}${stats(y)}${events.length ? `<p>${events.join(' ')}</p>` : ''}${fix('Our correction, not the company’s', `We read ${a.asFiled.revenue} “lakhs” as ${a.asFiled.revenue} crores. The years on both sides support it, but only the original accounts can prove it.`)}${loanNote}` },
    ];
  }

  const best = i === data.years.length - 1 && known.length > 1 && known.every((v) => v.accounts.revenue < a.revenue);
  let title;
  if (!last) title = a.profit < 0 ? 'It starts with a small loss' : 'The first accounts';
  else if (a.profit < 0) title = 'A loss';
  else if (best) title = 'Its biggest year so far';
  else if (last.accounts.profit < 0) title = known.some((v) => v.accounts.profit > 0) ? 'Back in profit' : 'The first profit';
  else if (ratio >= 2) title = 'Sales more than double';
  else if (ratio !== null && pct >= 10) title = `Sales ${ratio > 1 ? 'grow' : 'fall'} ${pct}%`;
  else title = 'A steady year';
  if (!last && a.profit < 0 && -a.profit > a.revenue) title = 'It starts with a loss';
  if (has('Loan registered')) title += a.profit < 0 ? ', and a new loan' : ', and it borrows';
  else if (has('Share allotment')) title += ', and new money comes in';

  if (y.partYear) says.push('This first year was a short one.');
  if (ratio !== null) {
    if (gap) says.push(`Sales were ${times(ratio)} times those of ${last.label}, the last year we can see.`);
    else if (ratio >= 2) says.push(`Sales were ${times(ratio)} times the year before.`);
    else if (pct && !title.includes('%')) says.push(`Sales ${ratio > 1 ? 'grew' : 'fell'} ${pct}%.`);
  }
  if (a.profit < 0) says.push('It spent more than it earned.');
  if (best && a.profit > 0) says.push(`It kept about ₹${Math.round((a.profit / a.revenue) * 100)} of every ₹100 it sold.`);

  let notes = '';
  if (a.replaced) notes += fix('Filed twice', `We use the ${a.revised ? 'version marked “Revised”' : 'later version'}. Sales moved from ${money(a.replaced.revenue)} to ${money(a.revenue)}, and profit from ${a.replaced.profit < 0 ? '−' : ''}${money(a.replaced.profit)} to ${a.profit < 0 ? '−' : ''}${money(a.profit)}.`);
  else if (a.unit !== 'lakhs') notes += fix(`Filed in ${a.unit}`, `The filing says ${a.original.revenue} ${a.unit}. We show ${money(a.revenue)}, so every year can be compared.`);
  return [{ y: i, html: `<h2>${title}</h2>${when}${stats(y)}<p>${[...says, ...events].join(' ')}</p>${notes}${loanNote}` }];
}

export function buildStory(data) {
  const n = data.rawCount;
  const extra = data.duplicates.length;
  const sorted = [];
  if (extra) sorted.push(`${extra === 1 ? 'One was' : `${extra} were`} in the pile twice, so ${n} papers are really ${n - extra} filings.`);
  const bad = data.skipped.length;
  const steps = [
    { html: `<h1>${n} ${n === 1 ? 'filing' : 'filings'}. One company’s story.</h1><p class="lead">Every company sends the government forms like these. On their own, they are hard to read.</p><p>Scroll to put them in order. ${esc(data.note)}</p>${bad ? `<p class="fix">${bad} ${bad === 1 ? 'record' : 'records'} couldn’t be used, so ${bad === 1 ? 'it is' : 'they are'} left out. <a href="#fixed">See why</a></p>` : ''}` },
    { html: `<h2>First, we sort them by year</h2><p>${sorted.join(' ')} Tap any paper to read it.</p><p class="when">Accounts sit with the year they describe, not the year they were sent.</p>` },
    ...data.years.flatMap((_, i) => chapter(data, i)),
  ];
  const any = data.years.some((y) => y.accounts);
  steps.push({
    end: true,
    html: any
      ? '<h2>The whole picture</h2><div class="seg" role="group" aria-label="What the columns show"><button type="button" data-m="0" aria-pressed="true">Sales</button><button type="button" data-m="1" aria-pressed="false">Profit</button></div><div id="pick" aria-live="polite"></div><p id="scale"></p><p>Tap a column for its figures. Drag to look around.</p>'
      : '<h2>No sales to show yet</h2><p>This file has no accounts we can use, so there is nothing to chart.</p>',
  });
  return steps;
}

export function questions(data) {
  const q = [];
  for (const l of data.loans) {
    if (l.doubtful) q.push(['Is the loan cleared?', `The repayment date for ${esc(l.registered.lender)}’s ${rupees(l.registered.amount_inr)} loan can’t be right. Ask the bank for proof.`]);
    else if (!l.repaid) q.push(['Is the loan still owed?', `No filing shows that ${esc(l.registered.lender)}’s ${rupees(l.registered.amount_inr)} loan was repaid.`]);
  }
  const m = data.missingAccounts;
  if (m.length) q.push([`What happened in ${m.length > 2 ? `${m.length} missing years` : m.join(' and ')}?`, m.length > 1 ? 'The accounts for those years aren’t in the file.' : 'That year’s accounts aren’t in the file.']);
  for (const y of data.years.filter((y) => y.accounts?.corrected)) q.push([`Was ${y.label} really in crore?`, 'We think so. The original accounts would settle it.']);
  q.push(['What does it sell, and to whom?', 'No filing describes its products or customers.']);
  q.push(['How much cash does it have?', 'These filings don’t show cash, total debts or assets.']);
  return q.slice(0, 8);
}

export function fixesMade(data) {
  const rows = [];
  for (const d of data.duplicates) rows.push(['Listed twice', `${d.id} appears two times`, 'Counted once']);
  const mixed = data.duplicates.find((d) => d.dates[0] !== d.dates[1]);
  const slashes = data.filings.find((f) => String(f.original.filed).includes('/'));
  if (slashes && data.filings.some((f) => !String(f.original.filed).includes('/'))) rows.push(['Mixed dates', mixed ? mixed.dates.join(' and ') : `Some like ${slashes.original.filed}, some not`, 'Shown as day/month/year']);
  const units = [...new Set(data.filings.filter((f) => f.form === 'Accounts').map((f) => f.unit))];
  if (units.length > 1) rows.push(['Mixed units', `Money in ${list(units)}`, 'Everything in ₹ lakh']);
  for (const y of data.years) {
    if (y.accounts?.corrected) rows.push(['Wrong unit', `${y.label} sales: ${y.accounts.asFiled.revenue} lakhs`, `Read as ${y.accounts.asFiled.revenue} crores. This is our judgement`]);
    if (y.accounts?.replaced) rows.push(['Two versions', `${y.label} accounts filed twice`, y.accounts.revised ? 'Used the revised one' : 'Used the later one']);
  }
  for (const l of data.loans.filter((l) => l.doubtful)) rows.push(['Impossible date', `Loan repaid ${showDate(l.repaid.filed)}, registered ${showDate(l.registered.filed)}`, 'Repayment date shown as unknown']);
  if (data.missingAccounts.length) rows.push(['Missing accounts', data.missingAccounts.join(', '), 'Left as a gap']);
  if (data.missingReturns.length) rows.push(['Missing annual returns', data.missingReturns.join(', '), 'We don’t say who owned it in those years']);
  for (const s of data.skipped) rows.push(['Couldn’t be used', `${s.id}${s.form ? `, ${s.form}` : ''}: ${s.why}`, 'Left out of the story']);
  return rows;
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
