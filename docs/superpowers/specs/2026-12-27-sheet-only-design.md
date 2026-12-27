# Tally sheet: design

Status: approved and built. How to make and check a master: `docs/sheet.md`.

This repository is public. No client names, figures or files belong here.

## Why

The app works, but needs a Google Cloud project, hosting and upkeep. A ready-made Google Sheet can do the same
calculations with nothing to host. The app stays in the repository for later.

## Goals

- Each payment is typed once, as one row.
- The sheet shows balances, whose money is in each account, who owes whom, project profit and the monthly tally.
- A wrong row never changes a total, and says what is wrong.
- It costs nothing and works in the normal Google Sheets app on a phone.

Not included: scripts, a Google Form, an entry form, importing the old workbook, a printable page per client.

## Approaches

| Approach | Trade-off |
|---|---|
| **Sheet with dropdowns and formulas (picked)** | Nothing to host or sign in to. Typing on a phone is slower than in a form, and rows can be overwritten by mistake. |
| Sheet with a Google Form | Easier to add from a phone, but new projects must be added to the form by hand and corrections still happen in the sheet. |
| The app | Best entry and most protection, but needs Google setup, testing and hosting. |

## Tabs

The client types in the first four. The rest are formulas and are not typed in.

| Tab | What it is for |
|---|---|
| Entries | One row per payment |
| Projects | Number, client name, status, three quotes, received before, spent before |
| Categories | Name and group. Starts with the app's list. |
| Real balances | What the bank and the cash box really hold, and the date |
| Summary | Account balances, whose money it is, the difference (should be 0), the gap to the real balances, and rows that need fixing |
| Project profit | For each project: quoted, received, still to come, labour, materials, other, profit, funds left, and margin or loss once closed |
| Borrowing | Who owes whom, and how much |
| Monthly | Choose a month: spending by category, split into projects, company and personal. Twelve-month table and chart. |
| Help | Which type to choose for what, with made-up examples |

## An entry

Columns, in the order they are filled in: Date, Type, Amount, Account, Project, Category, Whose money, To account,
Paid to, Note. Two more fill themselves in: the client's name, and **Check**.

- Type, Account, Project, Category, Whose money and To account are dropdowns. Whose money stays blank unless someone
  else's money was used.
- The eleven types and their effects are the same as in the [app design](2026-12-27-tally-app-design.md).
- **Check** says "OK" or what to fix, using the app's rules. A row that is not OK turns red and stays out of every
  total. Every formula tab shows how many rows need fixing.
- A likely duplicate says so but still counts.
- To remove a payment, delete its row. Google's version history can bring it back.
- A link on the Summary tab jumps to the next empty row.

## Protection and ownership

- Formula tabs and columns show a warning before anyone edits them.
- The client makes their own copy, so the sheet belongs to them. Nobody else can see it unless they share it.
- The master copy only ever holds made-up data.

## Moving to the app later

The four typed tabs use the app's headings, with the app's own extra columns kept hidden, so entries should not need
retyping. This is not promised until it has been tried with the real app.

## How it is built and checked

- The master is made in the developer's Google account, using only built-in formulas.
- The app's made-up entries, which cover every type, go into the sheet. Every balance, debt, profit and monthly
  figure must match the app's tested calculations to the paisa.
- The same comparison is run on a few hundred random entries.
- Each Check rule is tried with a row that breaks it.
- It is then opened on a phone: add a row, use the dropdowns, read the Summary.
- Afterwards the test rows are removed, leaving a clean master.

## Limits

- Google Sheets cannot stop someone overwriting a row, only warn or let them restore it.
- Dropdowns show every category, not only the ones that fit the type. Check catches a wrong one.
- Dropdowns and checks are set up for 5,000 entries.
- There is no agreed way yet to record a refunded design or execution fee.

## To confirm with the client

1. How should a refunded design or execution fee be recorded?
2. Is the category list right?
3. Do the design and execution quotes add up to the project quote, or overlap it?
