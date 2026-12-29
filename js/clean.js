// Turns the raw filings into data the page can trust.
// The source is never edited: every cleaned record keeps its `original`.
// Bad records are set aside with a reason, so one mistake can't break the page.

const LAKH_PER_UNIT = { rupees: 1 / 100000, lakhs: 1, crores: 100 };
const round = (n) => Math.round(n * 100) / 100;

/** The whole file is unusable. `message` is safe to show to the reader. */
export class FileProblem extends Error {}

/** Accepts 2019-10-29 or 29/10/2019 and returns 2019-10-29. Throws if it isn't a real date. */
export function toIso(text) {
  const s = String(text);
  const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const b = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (!a && !b) throw new Error(`the date “${s}” isn’t in a format we know`);
  const iso = a ? s : `${b[3]}-${b[2]}-${b[1]}`;
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) throw new Error(`“${s}” isn’t a real date`);
  const year = Number(iso.slice(0, 4));
  if (year < 1900 || year > 2100) throw new Error(`the year ${year} can’t be right`);
  return iso;
}

/** Company forms ask for DD/MM/YYYY, so the page shows dates that way. */
export const showDate = (iso) => iso.split('-').reverse().join('/');

export function toLakh(value, unit) {
  if (!Object.hasOwn(LAKH_PER_UNIT, unit)) throw new Error(`the money unit “${unit}” isn’t one we know`);
  return round(value * LAKH_PER_UNIT[unit]);
}

const yearLabel = (start) => `${start}-${String((start + 1) % 100).padStart(2, '0')}`;

/** The April-to-March financial year a date falls in, e.g. 2018-19. */
export function yearOf(iso) {
  const [y, m] = iso.split('-').map(Number);
  return yearLabel(m >= 4 ? y : y - 1);
}

const need = {
  number: (f, k) => { if (typeof f[k] !== 'number' || !Number.isFinite(f[k])) throw new Error(`“${k}” should be a number`); },
  positive: (f, k) => { need.number(f, k); if (f[k] < 0) throw new Error(`“${k}” can’t be below zero`); },
  text: (f, k) => { if (typeof f[k] !== 'string' || !f[k].trim()) throw new Error(`“${k}” is missing`); },
  year: (f) => {
    const y = String(f.financial_year);
    if (!/^(19|20)\d{2}-\d{2}$/.test(y) || yearLabel(Number(y.slice(0, 4))) !== y) throw new Error(`the financial year “${y}” isn’t valid`);
  },
};
const CHECKS = {
  Incorporation: (f) => {
    need.positive(f, 'capital_inr');
    if (!Array.isArray(f.directors) || !f.directors.length || f.directors.some((d) => typeof d !== 'string')) throw new Error('“directors” should be a list of names');
  },
  Accounts: (f) => { need.year(f); need.positive(f, 'revenue'); need.number(f, 'profit'); toLakh(0, f.unit); },
  'Annual return': (f) => { need.year(f); need.positive(f, 'shareholders'); },
  'Share allotment': (f) => { need.positive(f, 'shares'); need.positive(f, 'raised_inr'); },
  'Loan registered': (f) => { need.text(f, 'lender'); need.positive(f, 'amount_inr'); },
  'Loan repaid': (f) => { need.text(f, 'lender'); need.positive(f, 'amount_inr'); },
  'Director left': (f) => need.text(f, 'name'),
  'Director joined': (f) => need.text(f, 'name'),
};

function read(list) {
  const kept = new Map();
  const duplicates = [];
  const skipped = [];
  list.forEach((original, i) => {
    const name = original?.id ?? `Record ${i + 1}`;
    try {
      if (!original || typeof original !== 'object' || Array.isArray(original)) throw new Error('this isn’t a filing');
      need.text(original, 'form');
      if (original.id == null || original.id === '') throw new Error('it has no number');
      const record = { ...original, id: String(original.id), filed: toIso(original.filed), original };
      CHECKS[record.form]?.(record);
      record.year = record.financial_year ?? yearOf(record.filed);
      const first = kept.get(record.id);
      if (!first) return void kept.set(record.id, record);
      const same = (r) => JSON.stringify({ ...r, original: undefined });
      if (same(first) !== same(record)) throw new Error('its number is used twice with different details, so we used the first one');
      duplicates.push({ id: record.id, original, dates: [String(first.original.filed), String(original.filed)] });
    } catch (e) {
      skipped.push({ id: String(name), form: typeof original?.form === 'string' ? original.form : '', why: e.message, original });
    }
  });
  return { filings: [...kept.values()], duplicates, skipped };
}

/** One set of accounts per year. A "Revised" filing, or else the latest one, wins. */
function pickAccounts(filings) {
  const byYear = new Map();
  for (const f of filings.filter((f) => f.form === 'Accounts')) {
    const entry = { id: f.id, filed: f.filed, unit: f.unit, original: f.original, revised: f.note === 'Revised', revenue: toLakh(f.revenue, f.unit), profit: toLakh(f.profit, f.unit) };
    const current = byYear.get(f.year);
    if (!current) { byYear.set(f.year, entry); continue; }
    const wins = entry.revised === current.revised ? entry.filed >= current.filed : entry.revised;
    const [win, lose] = wins ? [entry, current] : [current, entry];
    byYear.set(f.year, { ...win, replaced: lose });
  }
  return new Map([...byYear].sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * Finds a year whose unit looks wrong: under a twentieth of both
 * neighbours as filed, but in line with them when read as crores.
 */
function correctUnits(accounts) {
  const list = [...accounts.values()];
  for (let i = 1; i < list.length - 1; i++) {
    const [before, year, after] = [list[i - 1], list[i], list[i + 1]];
    const low = Math.min(before.revenue, after.revenue);
    const high = Math.max(before.revenue, after.revenue);
    const asCrore = year.revenue * 100;
    if (year.unit === 'lakhs' && year.revenue * 20 < low && asCrore > low / 2 && asCrore < high * 2) {
      Object.assign(year, { asFiled: { revenue: year.revenue, profit: year.profit }, revenue: round(asCrore), profit: round(year.profit * 100), corrected: true });
    }
  }
}

/** Pairs each loan with its repayment. A repayment dated before the loan can't be trusted. */
function pairLoans(filings) {
  const repaid = filings.filter((f) => f.form === 'Loan repaid');
  return filings.filter((f) => f.form === 'Loan registered').map((registered) => {
    const at = repaid.findIndex((r) => r.lender === registered.lender && r.amount_inr === registered.amount_inr);
    const match = at < 0 ? null : repaid.splice(at, 1)[0];
    const doubtful = Boolean(match && match.filed < registered.filed);
    if (doubtful) match.dateDoubtful = true;
    return { registered, repaid: match, doubtful };
  });
}

export function clean(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.filings)) {
    throw new FileProblem('This file doesn’t have a list of filings in it.');
  }
  const { filings, duplicates, skipped } = read(raw.filings);
  const accounts = pickAccounts(filings);
  correctUnits(accounts);
  const loans = pairLoans(filings);
  const start = filings.filter((f) => f.form === 'Incorporation').sort((a, b) => a.filed.localeCompare(b.filed))[0] ?? null;
  const returns = new Map(filings.filter((f) => f.form === 'Annual return').map((f) => [f.year, f]));

  const years = [];
  const spans = filings.map((f) => Number(f.year.slice(0, 4)));
  if (spans.length) {
    for (let y = Math.min(...spans); y <= Math.max(...spans); y++) {
      const label = yearLabel(y);
      const born = start && yearOf(start.filed) === label;
      years.push({
        label,
        from: born ? start.filed : `${y}-04-01`,
        to: `${y + 1}-03-31`,
        partYear: Boolean(born && start.filed !== `${y}-04-01`),
        accounts: accounts.get(label) ?? null,
        annualReturn: returns.get(label) ?? null,
        events: filings.filter((f) => f.year === label && !['Accounts', 'Annual return'].includes(f.form) && !f.dateDoubtful).sort((a, b) => a.filed.localeCompare(b.filed)),
      });
    }
  }
  const name = typeof raw.company === 'string' && raw.company.trim() ? raw.company.trim() : 'This company';
  return {
    company: name,
    note: typeof raw.note === 'string' ? raw.note : '',
    rawCount: raw.filings.length,
    source: raw.filings,
    filings, duplicates, skipped, years, loans, start,
    missingAccounts: years.filter((y) => !y.accounts).map((y) => y.label),
    missingReturns: years.filter((y) => !y.annualReturn).map((y) => y.label),
  };
}
