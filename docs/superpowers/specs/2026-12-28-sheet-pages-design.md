# Project tabs and account pages: design

Status: built. Approved with one addition: the account balances also show at the top of Projects overview. Adds to the [sheet-only design](2026-12-27-sheet-only-design.md).

This repository is public. No client names, figures or files belong here.

## Why

The sheet has the right totals, but not the pages the client works from: one tab per project, and a running list for
each account. Today the client types a payment into each of those by hand. Here they fill themselves from Entries, so a
payment is still typed once.

## Approaches

| Approach | Trade-off |
|---|---|
| One tab per project | What the client is used to. Many tabs, and one more to make for each project. |
| One tab with a dropdown | Nothing to make. Shows one project at a time. |
| **Both, from the same tab (picked)** | The dropdown tab is also the one to duplicate, so there is only one layout to build and look after. |

## New tabs

All are formulas. The only cells to fill in are the dropdowns at the top.

### Project page

Choose a project at the top. For a project's own tab: duplicate this tab, choose the project, rename the tab.
Deleting such a tab loses nothing, because the payments are in Entries.

- **Top:** number, client and status, then quoted, received and still to come, for each of design, execution and
  project, and in total. Amounts typed as "Received before" are a line of their own.
- **Result:** labour, materials, other costs with spent before, total spent, profit so far, margin taken, funds left, and what the project owes or is owed.
- **Money received:** date, category, account, note, amount.
- **Labour and other costs** and **Materials**, side by side: date, category, paid to, note, whose money paid, amount,
  running total. Spent before has no date, so it is in the result and not in these lists.
- **Fees, margin and borrowing:** entries that move money without being a receipt or a cost.

### Current, Savings and Cash

One tab each, all with the same layout.

- **Top:** a month dropdown (blank means this month), balance now, then the month's opening balance, money in, money out,
  closing balance and what was spent on costs.
- **Spending from this account in the month:** by category, with its group.
- **List:** date, what it was, project, paid to, note, other account, money out, money in, running balance.
  Sorted by date, and by row in Entries within a day.
- A transfer is one entry and shows on both accounts' pages.
- "Withdraw and pay" shows on the bank's page as money out, and on the Cash page both in and out, as in the app.

### Projects overview

The balance of Current, Savings and Cash and their total, then one row per project: quoted, received and still to come for
design, execution and project fees, then margin taken, profit so far and funds left.

## Changes to what is there

- Add a **Salary** category in the Company group.
- Put the new tabs in the existing master, so its link stays the same. It has no entries in it.
- Add the new tabs to the Help tab and the client guide.

## Calls made until the client answers

| Question | What is built | If the answer differs |
|---|---|---|
| Is client money set aside for labour or for material? | One balance per client. Only spending is split. | Two more receipt categories, and a balance over each list |
| Is the execution fee inside the project quote? | Each quote is typed without the others, and the tabs add them. The heading's note says so. | Nothing to rebuild. Quotes are typed differently. |
| Are salaries a company cost? | Yes. "Paid to" holds the person. | Change the category's group to Personal |
| Is margin tracked per supplier? | One margin total per project. | A small table for supplier quotes |

Not included: totals per person, supplier quotes, copying the old workbook in.

## How it is checked

- With the made-up cases (the example, 600 and 5,000 entries), the new pages must match the app's code to the paisa:
  every account's closing balance for a month, spending by category, and every project's received, spent and funds left.
- The last running balance on each page must equal its closing balance, and the Summary's for the latest month.
- Project page is duplicated in Google Sheets and set to another project. Both must be right.
- With 5,000 entries and ten project tabs, the sheet must still respond after a payment is typed.
- Dropdowns, duplicating a tab and typing a payment are tried on a phone. The developer has to do this one.

## Risks

- Each project tab adds formulas, so a file with very many tabs will slow down. Advice: keep tabs for active projects only.
- Running totals stop at row 1,000 of a tab, so a month or a project with more payments than that would need a longer range.
- A tab duplicated through the Sheets API has no edit warning, so typing over its formulas gives no notice.
- A client who has already copied the master does not get the new tabs. They would copy the new one and paste their entries over.
