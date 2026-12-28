# The sheet-only version

A Google Sheet that does the app's calculations with formulas alone: no script, no app, nothing to host, no cost.
The designs are in `docs/superpowers/specs`: `2026-12-27-sheet-only-design.md`, and `2026-12-28-sheet-pages-design.md` for
the account and project pages. The sheet itself is never committed here.

## Make a new master

1. `python sheet/build.py tally.xlsx` (needs `openpyxl`). Spreadsheet files are git-ignored.
2. Upload it to Google Drive and open it as a Google Sheet. The formulas do not work in Excel.
3. Send the changes that an upload cannot carry, through the Sheets API's `batchUpdate`. This prints them:
   `python sheet/build.py finish 1000 Entries=<tab id> Projects=<tab id> ...` with every tab, `Workings` and `Lists` included.
   A tab's id is the number after `gid=` in its address.
4. File > Settings > Locale > India shows every amount with lakh commas. The API refuses that locale, so it is done by hand.

## Check it against the app

`node sheet/cases.mjs cases.json` makes up entries and has the app's own code work out the answers.
`python sheet/build.py test.xlsx cases.json 0` builds a test copy with those rows and a Test tab.
Upload it: "Differences" at the top of the Test tab must be 0. Do this for case 0 (the example), 1 (600 rows) and 2 (5,000 rows)
after any change to `sheet/build.py` or to the rules in `src/domain`.

## What an upload changes

- Ranges with an open end, such as `A2:A`, become errors. Use `A:A` or a fixed end.
- `COUNTIF` with a whole column of conditions is cut down to one cell. `SUMIF` is not.
- Blank rows past 1,000 are dropped, which is why step 3 adds them.
