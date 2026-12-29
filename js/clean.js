// Turns the raw filings into data the page can trust.
// Nothing here edits the source file: every cleaned record keeps its `original`.

const LAKH_PER_UNIT = { rupees: 1 / 100000, lakhs: 1, crores: 100 };
const round = (n) => Math.round(n * 100) / 100;

/** Accepts 2019-10-29 or 29/10/2019 and returns 2019-10-29. */
export function toIso(text) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!m) throw new Error(`Unknown date format: ${text}`);
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/** Company forms ask for DD/MM/YYYY, so the page shows dates that way. */
export const showDate = (iso) => iso.split('-').reverse().join('/');

export function toLakh(value, unit) {
  if (!(unit in LAKH_PER_UNIT)) throw new Error(`Unknown unit: ${unit}`);
  return round(value * LAKH_PER_UNIT[unit]);
}

/** The April-to-March financial year a date falls in, e.g. 2018-19. */
export function yearOf(iso) {
  const [y, m] = iso.split('-').map(Number);
  return yearLabel(m >= 4 ? y : y - 1);
}
const yearLabel = (start) => `${start}-${String(start + 1).slice(2)}`;

function removeDuplicates(filings) {
  const kept = new Map();
  const duplicates = [];
  for (const original of filings) {
    const record = { ...original, filed: toIso(original.filed), original };
    const first = kept.get(record.id);
    if (!first) {
      kept.set(record.id, record);
      continue;
    }
    const same = (r) => JSON.stringify({ ...r, original: undefined });
    if (same(first) !== same(record)) {
      throw new Error(`${record.id} appears twice with different contents`);
    }
    duplicates.push({ id: record.id, dates: [first.original.filed, original.filed] });
  }
  return { filings: [...kept.values()], duplicates };
}

/** One set of accounts per year. A later "Revised" filing replaces the first. */
function pickAccounts(filings) {
  const byYear = new Map();
  for (const f of filings.filter((f) => f.form === 'Accounts')) {
    const entry = {
      id: f.id,
      filed: f.filed,
      revenue: toLakh(f.revenue, f.unit),
      profit: toLakh(f.profit, f.unit),
      unit: f.unit,
      revised: f.note === 'Revised',
      original: f.original,
    };
    const current = byYear.get(f.financial_year);
    if (!current) byYear.set(f.financial_year, entry);
    else if (entry.revised && entry.filed > current.filed) {
      byYear.set(f.financial_year, { ...entry, replaced: current });
    } else throw new Error(`Two unrevised accounts for ${f.financial_year}`);
  }
  return byYear;
}

/**
 * Finds a year whose unit label looks wrong: under a twentieth of both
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
      year.asFiled = { revenue: year.revenue, profit: year.profit };
      year.revenue = round(asCrore);
      year.profit = round(year.profit * 100);
      year.corrected = true;
    }
  }
}

export function clean(raw) {
  const { filings, duplicates } = removeDuplicates(raw.filings);
  const accounts = pickAccounts(filings);
  correctUnits(accounts);

  const start = filings.find((f) => f.form === 'Incorporation');
  const loan = filings.find((f) => f.form === 'Loan registered');
  const repaid = filings.find((f) => f.form === 'Loan repaid');
  // A loan can't be repaid before it exists, so that date isn't used anywhere.
  const repaymentDateKnown = repaid.filed >= loan.filed;
  if (!repaymentDateKnown) repaid.dateDoubtful = true;

  const returns = new Map(
    filings.filter((f) => f.form === 'Annual return').map((f) => [f.financial_year, f]),
  );

  const first = Number(yearOf(start.filed).slice(0, 4));
  const last = Math.max(...[...accounts.keys()].map((y) => Number(y.slice(0, 4))));
  const years = [];
  for (let y = first; y <= last; y++) {
    const label = yearLabel(y);
    years.push({
      label,
      from: y === first ? start.filed : `${y}-04-01`,
      to: `${y + 1}-03-31`,
      partYear: y === first && start.filed !== `${y}-04-01`,
      accounts: accounts.get(label) ?? null,
      annualReturn: returns.get(label) ?? null,
    });
  }

  return {
    company: raw.company,
    rawCount: raw.filings.length,
    filings,
    duplicates,
    years,
    loan: { registered: loan, repaid, repaymentDateKnown },
    missingAccounts: years.filter((y) => !y.accounts).map((y) => y.label),
    missingReturns: years.filter((y) => !y.annualReturn).map((y) => y.label),
  };
}
