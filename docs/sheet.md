# The sheet-only version

A Google Sheet that keeps the accounts with formulas: no app, nothing to host, no cost.
One small script makes a new client's tab and saves a payment from the Home tab when a box is ticked. Everything else works without it.
The design is [linked client tabs](superpowers/specs/2026-12-29-linked-client-tabs-design.md). It replaces the two earlier
sheet designs. The sheet itself is never committed here.

## Make a new master

1. `python sheet/build.py tally.xlsx` (needs `openpyxl`). Spreadsheet files are git-ignored.
2. Upload it to Google Drive and open it as a Google Sheet. The formulas do not work in Excel.
3. Send the changes that an upload cannot carry, through the Sheets API's `batchUpdate`. `python sheet/build.py finish ids.json`
   prints them. `ids.json` lists every tab with its id (the number after `gid=` in its address) and the rows it has now:
   `{"Entries": [123, 1000], "Current": [456, 1000], ...}`, with `Workings` and `Lists` included.
4. Extensions > Apps Script: replace what is there with `sheet/buttons.gs` and save. It asks for no permission. A copy of the
   sheet keeps the script; a new upload does not.
   The first tab, Home, is added the same way after the script is in: `python sheet/build.py home ids.json` prints its changes.
   It needs only the ids from step 3, so it also works on a sheet already in use (once; it stops if Home is there). There,
   first check that column U of Project Information is empty: Home takes it for the tab ids, under the heading `Tab id` in row 8. Then reload
   the sheet, so that the script fills in the links to the client tabs. A sheet in use also needs the new script, and keeps its old Help text.
5. File > Settings > Locale > India shows every amount with lakh commas. The API refuses that locale, so it is done by hand.
6. Real balance: type the opening balance and date of each account. Then add the clients: type a name in
   Project Information B3 and tick the box beside it.

## Check it

`python sheet/cases.py cases.json` makes up rows and works out the answers in Python, without the sheet's formulas.
`python sheet/build.py test.xlsx cases.json 0` builds a test copy with those rows and a Test tab. Upload it: "Differences" at
the top of the Test tab must be 0. After any change to `sheet/`, do this for all five cases: 0 (one example of each pattern),
1 (nothing typed), 2 (random rows), 3 (the same rows typed in Entries) and 4 (10,505 rows). Case 4 needs a few seconds to
calculate after the upload; read it again if it shows differences at first.

[The hand-typed test cases](sheet-test-cases.md) cover what those copies cannot: the tick box, and typing the way the client does.

## How it is put together

- `Workings` gathers the rows of every client tab named in Project Information, joins them to Entries, and keeps only the good
  ones. Every page reads that one list. Rows are never copied, so the tabs cannot disagree.
- A long formula sits in the heading row of its column, so deleting or sorting rows cannot remove it.
- A tab is found by the name written in Project Information. A project is known by its number, so a client can be renamed.

## What an upload changes

- Ranges with an open end, such as `A2:A`, become errors. Use `A:A` or a fixed end.
- Blank rows past 1,000 are dropped, which is why step 3 adds them.
- `LET`, `LAMBDA`, `REDUCE`, `SCAN`, `MAP`, `VSTACK` and `INDIRECT` work when written without Excel's `_xlfn.` prefix.
- `IFERROR` inside `ARRAYFORMULA` works cell by cell. It does not replace a failed `FILTER` with a whole blank row; use `or_blank`.
