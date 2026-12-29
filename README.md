# FileSure: a company's filings as a story

One page that turns a made-up company's filings into a 3D story a business owner can follow as they scroll. The 19 filings start as a loose pile of paper, sort themselves into years, and a column of sales and profit rises for each year. Problems in the data are fixed in view.

The company and every figure are made up.

## Run it

```bash
npm start
```

Then open http://localhost:8000. There is nothing to install or build; it needs Python 3 for the local server. Opening `index.html` directly won't work, because browsers block pages from reading data files that way.

```bash
npm test
```

## Problems found in the data

| Problem | Where | What we did |
|---|---|---|
| Same filing listed twice | S1081 | Counted once: 19 records, 18 filings |
| Two date formats | S1081 | Shown as DD/MM/YYYY throughout |
| Rupees, lakhs and crores mixed | S1014, S1204 | Converted to ₹ lakh |
| Probably the wrong unit: 8.91 "lakhs" | S1239 | Read as crores, and labelled as our correction |
| Two sets of accounts for 2021-22 | S1166, S1171 | Used the revised one |
| Loan repaid before it was registered | S1102, S1190 | Repayment date shown as unknown |

Also missing: accounts for 2020-21, and annual returns for 6 of 9 years. These are shown as gaps, never estimated. The original record of every filing can be opened on the page, exactly as filed.

## Empty, wrong or very long input

"Open another filings file" at the bottom of the page loads any file with the same layout. The file stays in the browser. Try the ones in `test/samples/`:

- `empty.json`: says there are no filings yet
- `wrong.json`: leaves out the records it can't use, says why, and tells the rest of the story
- `long.json`: 35 years, 73 filings, very long names and very large amounts

A damaged file, a failed download, or a device that can't show 3D each get their own message. The text tells the whole story without the 3D view.

## Where things are

- `data/filings.json`: the original file, unchanged
- `js/clean.js`: all the cleaning rules
- `js/story.js`: writes the story from the cleaned data
- `js/scene.js`: the 3D view
- `js/app.js`: loads the file and connects the parts
- `css/theme.css`: all the page's colours, in one place
- `js/vendor/`: three.js 0.170.0 (MIT)
- `fonts/`: Anek Latin (SIL Open Font License)
