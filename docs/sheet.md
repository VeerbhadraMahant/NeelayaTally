# The sheet-only version

A Google Sheet that keeps the accounts with formulas: no app, nothing to host, no cost.
A small script puts buttons on the Home tab that add a payment, make a new client's tab and open a tab. The formulas work without it.
The buttons are for a computer: they do not work in the Sheets phone app, and only someone signed in to Google can use them.
The design is [linked client tabs](superpowers/specs/2026-12-29-linked-client-tabs-design.md). It replaces the two earlier
sheet designs. The [job plan](superpowers/specs/2026-12-30-job-plan-design.md) design and
[payments due, statement, limits, site entry and bank check](superpowers/specs/2026-12-31-due-site-bank-design.md) add to it. The sheet itself is never committed here.

## Make a new master

1. `python sheet/build.py tally.xlsx` (needs `openpyxl`). Spreadsheet files are git-ignored.
2. Upload it to Google Drive and open it as a Google Sheet. The formulas do not work in Excel.
3. Send the changes that an upload cannot carry, through the Sheets API's `batchUpdate`. `python sheet/build.py finish ids.json`
   prints them. `ids.json` lists every tab with its id (the number after `gid=` in its address) and the rows it has now:
   `{"Entries": [123, 1000], "Current": [456, 1000], ...}`, with `Workings` and `Lists` included.
4. Extensions > Apps Script: replace what is in `Code.gs` with `sheet/buttons.gs`, add a second script file named `images`
   with `sheet/images.gs`, and save. A copy of the sheet keeps the script; a new upload does not.
   Then add the first tab, Home: `python sheet/build.py home ids.json` prints its changes, sent the same way as step 3. It needs
   only the ids from step 3, so it also works on a sheet already in use, if that sheet already has the new columns (Paid to,
   the Job plan, People, Due and Statement tabs, and the three job figures and Phone in Project Information). An older sheet needs its columns moved
   first; nothing here does that. One such column is Monthly limit in Categories, before Check.
   Before replacing the script on a sheet in use, finish any Add payment that did not finish
   saving: open the box and press Save. If the sheet has a Home tab, list it in `ids.json`
   too: it is replaced (finish any save that is waiting on it first; what is typed in its boxes is lost), and no other tab's
   data is touched. Home takes column X of Project Information for the tab ids, under the heading `Tab id` in row 8, so on a
   sheet that never had Home check that the column is empty. A sheet in use keeps its old Help text.
   Reload the sheet. A `Tally` menu appears beside Help; choose Tally > Set up buttons. It puts the buttons on Home and a
   New client button on Project Information (where the old tick box was). It can be run again at any time.
   For payments typed on a phone at the site, make [the form](site-form.md) once.
   **Google permission:** the first time each person uses the menu or a button, Google asks them to allow the script to work
   with this spreadsheet and to show boxes over it. They choose their account and Allow, then press again. If Google says the
   app is not verified, it is this sheet's own script: Advanced, then continue. This cannot be skipped. A browser signed in
   to several Google accounts at once can stop the boxes from loading; use a window with one account.
5. Leave File > Settings > Locale as United Kingdom. Plain "India" in that list is the Hindi locale: month names turn Hindi.
   Amounts above zero still get lakh commas from the sheet's own format; a negative lakh shows as -150,000.00.
6. Real balance: type the opening balance and date of each account. Then add the clients with the New client button.

## Check it

`python sheet/cases.py cases.json` makes up rows and works out the answers in Python, without the sheet's formulas.
`python sheet/build.py test.xlsx cases.json 0` builds a test copy with those rows and a Test tab. Upload it: "Differences" at
the top of the Test tab must be 0. Due dates are counted from the day `cases.py` runs, so build and upload the same day, and
set the copy's time zone to India (File > Settings), or a line due around today reads differently.
After any change to `sheet/`, do this for all eight cases: 0 (one example of each pattern),
1 (nothing typed), 2 (random rows), 3 (the same rows typed in Entries), 4 (10,506 rows and 990 plan lines), 5 (Part and Material amount), 6 (Job plan) and 7 (Payments due). Case 4 needs a few seconds to
calculate after the upload; read it again if it shows differences at first.

`node sheet/check.mjs` runs the script's code (saving, new client, site payments, bank check) against a stand-in for Google Sheets.
[The hand-typed test cases](sheet-test-cases.md) cover what those cannot: the buttons, and typing the way the client does.

The buttons are pictures kept inside `sheet/images.gs`. To change one, edit `BUTTONS` in `build.py`, run
`python sheet/build.py images` (needs `Pillow`), paste the new file into the script and run Set up buttons again.

## How it is put together

- `Workings` gathers the rows of every client tab named in Project Information, joins them to Entries, and keeps only the good
  ones. Every page reads that one list. Rows are never copied, so the tabs cannot disagree.
- A long formula sits in the heading row of its column, so deleting or sorting rows cannot remove it.
- A tab is found by the name written in Project Information. A project is known by its number, so a client can be renamed.

- The Job plan has one line per client, trade and person. A payment counts for a job when it has that client and a spending
  category, and goes to one line of the same client and trade: the line with the same Paid to; else the line with a blank
  Paid to; else, if the payment has no Paid to and there is only one line, that line. Otherwise it is listed on People as not
  in the plan, and still counts in the job's cost. Names compare without regard to capitals and extra spaces.
  On People, a payment with no name that counts on a named line counts for that name; a No payment row does not.
- Adding or deleting rows is safe in Job plan, Due and Project Information.
- The Due tab has one line per expected client payment. What the client has paid for a purpose, less refunds, fills that
  purpose's lines by due date and then line order; a line with no date comes last. Money beyond all lines is not shown there.
  The WhatsApp link only opens with the words filled in; the sheet sends nothing. A line in Due changes no balance.
- A Monthly limit in Categories counts all spending of that category in a month. A bad limit, or one on a payment or fee category, is ignored and never turns
  the row red. It only warns: on Monthly, and on Home for
  the current month (that line is kept in `Lists`, cell H2).
- The Statement tab is what a client may see: quotes, their payments and what is still due. It reads no cost, charge, margin,
  payee, account, note or description; keep it that way. The PDF is made by hand, from columns A to D.
- Answers of the site form wait in the tab `Site`. Add site payments saves them through the same code as Add payment, and marks
  each in that tab's Status column, under the same lock, so two people cannot add one twice.
- Bank check holds a pasted bank statement. The button writes a result beside each line and lists the account's rows the bank
  does not have, from the rows the Current or Savings tab shows. It changes no other tab.
- A row typed in Entries for a client also shows on the client's tab in "Labour and execution from Entries" or "Material
  from Entries". Part (column J) decides which; blank follows the category's group. Both divides it: Material amount (column
  K) goes to the material list and the rest to the labour list. The accounts count the payment once.

## What an upload changes

- Ranges with an open end, such as `A2:A`, become errors. Use `A:A` or a fixed end.
- Blank rows past 1,000 are dropped, which is why step 3 adds them.
- Plain text on a blank typed column (Phone, Notes, Paid to, Description) keeps a leading + from being read as a formula.
  A Drive upload keeps it on the rows it keeps; `finish` sets it again for the whole column, for File > Import.
- `LET`, `LAMBDA`, `REDUCE`, `SCAN`, `MAP`, `VSTACK` and `INDIRECT` work when written without Excel's `_xlfn.` prefix.
- `IFERROR` inside `ARRAYFORMULA` works cell by cell. It does not replace a failed `FILTER` with a whole blank row; use `or_blank`.
