# Linked client tabs: design

Status: built. The old records are not loaded yet. Replaces the layout in the [sheet-only](2026-12-27-sheet-only-design.md) and
[sheet pages](2026-12-28-sheet-pages-design.md) designs.

This repository is public. No client names, figures or files belong here.

## Why

The client works from one tab per project, in a layout they know. Our first sheet made them type everything in one
Entries tab and gave them pages they did not recognise. Their own workbook has the right pages, but nothing is linked:
about three in four project rows are typed again in an account.

## Goals

- The client can type a payment in the project's tab or in Entries. It shows in both, and in the right account.
- The tabs look like the client's own workbook.
- A payment is typed once. Typing it in both places by mistake is pointed out.
- An account shows what was really paid. A project shows what the client was charged. The difference is the margin.

Not included: scripts (except the one for the buttons, below), a separate borrowing page, supplier quotes.

## Tabs

| Tab | Typed or automatic |
|---|---|
| Home | First tab. Balances, buttons, and one line per client. |
| Entries | Typed on the left. Rows from the client tabs appear on the right. |
| One tab per client | Typed: labour and execution on the left, material beside it. Rows typed in Entries appear in a third list. |
| Current, Savings, Cash | Automatic. The client's columns, by date, with a running balance. |
| Project Information | Client, quotes and status are typed. Everything else is automatic. One row per project. |
| Categories | Typed |
| Real balance | Typed: what the bank and cash box really hold. Shows the difference. |
| Monthly | Automatic: spending by category for a chosen month. The client asked for this on the call. |

Project Information replaces Projects, Projects overview, Project page, Project profit and Borrowing.

## Home

Changed from link cells and tick boxes for a phone: the client uses a computer only and asked for a screen like an app's.
Gridlines are hidden; three large cards show Current, Savings and Cash, then the other totals, the buttons and the clients.
Buttons are pictures over the grid with a script assigned, kept inside the script, so nothing is hosted or paid for. Google
does not run them in the phone app, and asks each person once to allow the script (this spreadsheet only). A `Tally` menu
has every action too.

Add payment opens a box whose lists are the ones Entries has. It is written to the next free row of Entries, so it is still
typed once and lives in one place. Missing date, direction, amount or account keeps the box as typed. The script notes the row
before writing it, so a double press or a run stopped halfway finds that row instead of writing it again, and the next opening
of the box brings the unfinished payment back with its date. New client asks for a name. Open client searches the clients that
have a tab. Each client tab's id is kept in a hidden column of Project Information (U) for the links in the list. Without the
script, the balances and those links still work.

## A client tab

**Top:** quoted amount, each instalment received, total received, balance to come, as in the client's workbook.
Then money left for this client, and margin so far. Both include rows typed in Entries.

**Both lists:** Date, Description, Category, Credit, Debit, Balance, Paid from, Actually paid.

- **Debit** is what the client is charged. **Actually paid** is filled in only when it differs.
- **Paid from** is a dropdown: Current, Savings, Cash, Current to Savings, Cash to Savings, No payment, Before start.
  For a credit it means where the money arrived.
- **Current to Savings** is for a fee being taken. One row lowers the client's money, lowers Current and raises Savings.
- **No payment** is for shares and corrections that move no money. It changes the project and no account.
- A payment shared by two clients is one row in each tab, with each client's share.
- A list's running balance covers that list only. The figure at the top covers everything.

**New client:** press New client on Home or Project Information and type the name. The script gives the client
the next number, copies the Client template tab and links it. The money never depends on the script: without it, duplicate
the template, choose the project, and write the tab's name in Project Information.

## Entries

Columns: Date, Description, Client, Category, Money in, Money out, Account, To account, Charged to client.

- Client is blank for office costs, salaries and transfers between accounts.
- Moving margin to Savings is a transfer with no client: the client's money already fell when they were charged.
- If a client is chosen, the row appears in that client's tab.
- A row that matches one in the client's tab on date, amount and direction is marked "Typed twice?". It still counts,
  because two equal payments can be real.
- A row turns red, says what is wrong and stays out of every total only when the sheet cannot know the money: no real date or
  amount, no account in Entries, an unknown client or account, or a date before the opening balance.
- Their own way of writing never keeps a row out. A blank category, or a word that is not in Categories, counts as Not
  sorted when money goes out. Money in counts as a project payment, or as other income when no client is chosen. In a client's tab, a row without Paid from
  counts for the client only, and the pages say that the accounts are not complete.

## How the money adds up

- Money left for a client = credits - debits.
- Account balance = opening + received - actually paid, plus or minus transfers.
- Firm's own money = all accounts - money left for all clients.
- A client whose figure is below zero is being paid for with someone else's money. Project Information shows it in red.

## Approaches

| Approach | Trade-off |
|---|---|
| **Formulas (chosen)** | A row exists in one place, so the tabs cannot disagree, and correcting or deleting it is enough. Nothing to authorise. Linked rows sit in their own list, not mixed in with typed ones. |
| Apps Script copying rows | Linked rows appear in the same list. Two copies of each payment exist, and deleted, sorted or pasted rows can leave them different. |

**First step of the build:** a made-up sheet must show that Google Sheets can gather rows from tabs named in a list,
in both directions, without a circular reference, and pick up a new tab. If it cannot, stop and return to the choice above.

## Old records

The rows in the client's existing project tabs are copied in as **Before start**. They keep each project's history and
balance but touch no account. Accounts begin from the real balances on an agreed day. No old row has to be matched to a
bank row. The old workbook stays as it is, for reference.

Copying is done by a script on the developer's computer. The filled-in sheet is never committed.

## How it is checked

- Made-up cases for each pattern found in the workbook: margin, shared payment, split receipt, fee to Savings, no payment.
- Every account and client balance must match totals worked out separately in Python.
- The same payment typed in either place must give the same balances.
- Correct, delete and sort rows, then add a new client tab. All totals must stay right.
- After copying the old records, each client tab must match the sum of its old rows. Known errors in the old running
  balances are listed for the client, not copied.
- Typing and dropdowns are tried on a phone by the developer.

## Calls made here, open to change

- Clients with payments but no tab get one only if they are active.
- Office costs and salaries stay in Entries. A share charged to a client is a No payment row in that client's tab.
- Existing calculation code is reused where the rules are the same. The app is not changed.

## To confirm with the client

1. The day the new sheet starts, and the real balance of each account on that day.
2. Which clients are active and need a tab.
3. That costs of other projects recorded in one client's tab should move to the right client.
