# FileSure: a company's filings as a story

One page that turns a made-up company's yearly filings into a story a business owner can follow in a minute. The company and every figure are made up.

## Run it

```bash
npm start
```

Then open http://localhost:8000. There is nothing to install or build; it needs Python 3 for the local server. Opening `index.html` directly won't work, because browsers block pages from reading data files that way.

```bash
npm test
```

## What's on the page

1. **Story:** sales as stacks of cartons (one carton is ₹100 lakh), year by year as you scroll
2. **Profit:** profit or loss each year, and how much of every ₹100 the company kept
3. **People and money:** directors, owners, shares and the loan
4. **Before you decide:** what looks good, what needs care, what to ask for
5. **Data fixes:** the figures as filed against the figures after cleaning
6. **All filings:** what each form is for, with every original record

## Problems found in the data

| Problem | Where | What we did |
|---|---|---|
| Same filing listed twice | S1081 | Counted once: 19 records, 18 filings |
| Two date formats | S1081 | Shown as DD/MM/YYYY throughout |
| Rupees, lakhs and crores mixed | S1014, S1204 | Converted to ₹ lakh |
| Probably the wrong unit: 8.91 "lakhs" | S1239 | Read as crores, and labelled as our correction |
| Two sets of accounts for 2021-22 | S1166, S1171 | Used the revised one, kept both visible |
| Loan repaid before it was registered | S1102, S1190 | Repayment date shown as unknown |

Also missing: accounts for 2020-21, and annual returns for 6 of 9 years. These are shown as gaps, never estimated.

## Where things are

- `data/filings.json`: the original file, unchanged
- `js/clean.js`: all the cleaning rules
- `js/app.js`: draws the page
- `test/clean.test.js`: checks the cleaning rules
- `fonts/`: Anek Latin, under the SIL Open Font License
