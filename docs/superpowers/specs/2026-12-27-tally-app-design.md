# Tally app: design

Status: draft, awaiting approval. The app stores everything in the client's own Google Sheet; the accounting rules are unchanged from the first version.

This repository is public. It holds design and code only. No client names, figures, workbooks or recordings belong here; all examples below are made up.

## Why

The owner of an interior design firm tracks money by hand in a workbook. One cash payment to a vendor needs three account entries plus one in the client's sheet. Money is often borrowed from one client's funds to pay for another's work, and the trail gets lost. Account balances then do not match what each client should have left, and he cannot say why.

## Goals

1. Each real-world payment is typed once, in one place.
2. He can see who owes whom, and how much, at any time.
3. Every account balance can be explained: how much belongs to each client and how much to the firm.
4. True profit or loss per project, including the variable part.
5. A monthly tally by category, with personal, company and client spending kept apart, and a cash flow trend.

## Non-goals

- No AI or chatbot.
- No app store release.
- No tax, GST or invoicing.
- No offline entry in the first version.
- No live two-way sync while the app is open; it reads the sheet on opening and on refresh.
- No import of past transactions (see Starting point).
- No attachments, payment reminders or bank connection.

## This fails if

- he ever has to type the same payment twice
- a wrong or incomplete entry changes a total
- a payment is lost or saved twice because of a bad connection
- anyone he has not shared the sheet with can see his finances
- a change made by hand in the sheet quietly breaks the totals
- adding a payment on a phone is slow enough that he goes back to the old sheet

## Approaches considered

| Approach | Trade-off |
|---|---|
| **Installable web app, Google Sheet as the database (picked)** | One codebase for phone and desktop, short entry form, and his data stays in a spreadsheet he owns. He must reconnect to Google from time to time, and hand edits in the sheet need checking. |
| Installable web app with its own database | Stronger data rules and longer logins, but his finances sit in a separate service with its own cost and backups. |
| Separate native apps | Work without signal, but need installers, syncing and much more upkeep. |
| AppSheet app over a Google Sheet | Least code and keeps the spreadsheet, but less control over the design and possible licence costs. |
| Google Sheet with formulas and no app | Approved first, then replaced when a desktop and mobile app became a requirement. |

## Screens

| Screen | What it does |
|---|---|
| Add entry | Opens first on a phone. The form asks only for what the chosen type needs. |
| Entries | All entries, newest first, with search and filters. Edit or delete here. |
| Accounts | Balance and running statement for Current, Savings and Cash, plus the reconciliation check |
| Projects | All projects: quoted, received, balance due, cost, profit. Tap one to open its page. |
| Borrowing | Who owes whom, with a button that starts a repayment |
| Monthly | Category tally for a chosen month, and the cash flow trend |
| Settings | Projects, categories, which sheet is connected, Update reports in sheet |

On a phone the main screens sit in a bottom bar. On a desktop they sit in a side menu and tables use the full width.

## An entry

| Field | Notes |
|---|---|
| Date | Today by default |
| Type | See below |
| Amount | Rupees, always positive, up to two decimals |
| Account | Current, Savings or Cash |
| Project | Blank means the firm |
| Category | Chosen from the list |
| Paid to | Optional; vendor or person |
| Note | Optional |
| To account | Transfers and Fee or margin taken only |
| Whose money | Hidden behind "Used someone else's money"; otherwise it is the money of whoever is in Project |

The app also records who added or last changed each entry, and when. In the rules below, "Client" means the project chosen on the entry.

## Types and what each one does

| Type | Accounts | Whose funds change |
|---|---|---|
| Opening | Account goes up | Client, or firm if blank |
| Money in | Account goes up | Design and execution fees: the firm. Any other client payment: that client. No client: the firm. |
| Expense | Account goes down | Whose money goes down |
| Withdraw and pay | Account goes down; cash goes up and straight down again | Whose money goes down |
| Transfer | Account goes down, To account goes up | None |
| Fee or margin taken | Account goes down, To account goes up; none if To account is blank | Client goes down, firm goes up |
| Vendor refund | Account goes up | Whose money goes up |
| Client refund | Account goes down | Client goes down |
| Lend | None | Whose money goes down, Client goes up |
| Repay | None | Client goes down, Whose money goes up |
| Opening loan | None | None; only the debt is recorded |

- **Money in** uses one of three client categories: Design fee, Execution fee or Project payment. Only the first two belong to the firm at once.
- **Fee or margin taken** moves the firm's share out of a client's funds, for a fee inside an instalment or for margin earned. He may take it at any time. It is not a cost, so it does not change profit. A fee received separately is Money in, and moving it to Savings is an ordinary Transfer.
- **Vendor refund** reduces the project's cost in that category, and any loan that paid for it. **Client refund** reduces the amount received. Neither counts as income or expense.
- **Lend** records borrowing after the fact, or the firm covering a project that is making a loss.
- **Repay** settles a loan between clients. Client is the one repaying, Whose money is the one being repaid.
- **Owner drawings** is an expense category in the personal group. It reduces the firm's funds and never counts in project profit.

## Borrowing

A spending entry is a loan when Whose money differs from Client.

- Client A's work paid with Client B's money: A owes B.
- A client's work paid with the firm's money: that client owes the firm.
- An office expense paid with a client's money: the firm owes that client.

"Firm" is therefore a choice in Whose money. The debt between two parties is loans (including Lend and Opening loan) minus vendor refunds and repayments, netted in both directions. The project cost always goes to Client, whoever funded it.

## Reconciliation

At any moment, the three account balances added together must equal all clients' funds plus the firm's funds. The firm's funds are calculated from the entries, not as the leftover, so the check can really fail. The Accounts screen shows this difference, which should be zero, and lists the funds held for each client.

He can also type the real bank and cash balance beside the calculated one, to see whether an entry was forgotten.

## Project profit

- **Profit so far** = everything received from the client, minus everything spent on that client's work.
- **Total quoted** = design + execution + project quote. The three are separate amounts and never overlap.
- **Expected profit** = total quoted, minus everything spent so far. It is labelled "so far" until the project is marked Closed, because more costs may come.
- **Balance due** = total quoted, minus everything received.

Materials and labour are shown separately, using category groups. The existing sheet calculates profit as fees received plus a typed margin. Here the margin comes from the entries instead of being typed.

When a project is marked Closed, funds still left are shown as margin to take. Any debt it still owes the firm is no longer shown as money to collect; Projects shows the actual loss, which can be smaller because the firm may already hold fees from that project.

"Received" counts Money in minus Client refunds, plus received-before. Opening entries never count as received.

## Projects and clients

Each project has its own number, client name, status and three quotes. A client with two jobs has two projects, and moving money between them counts as borrowing.

## Project page

It follows the layout of his existing client sheets: quote and instalments at the top, then two running ledgers, one for execution and labour and one for materials: side by side on a desktop, one above the other on a phone. Category group decides the side. It adds funds left, money owed to others and money owed by others.

## Mistakes

- An entry that breaks a rule cannot be saved from the app, and the form says what to fix.
- The same rules are checked every time the sheet is read, because rows can also be typed or changed in the sheet itself. A row that breaks a rule is left out of every total, and every screen shows how many are left out, with a link to the list and the reason for each. This includes a changed or duplicated ID and a date or amount stored as text that cannot be read safely.
- Rules: required fields present; amount above zero; a transfer uses two different accounts; a loan or repayment has two different parties; no withdrawal from Cash; labour and material costs need a project; personal spending cannot be charged to a project.
- A likely duplicate (same date, amount, project and account) gives a warning but can be saved.
- Overspending a client's funds is allowed but shown as a warning, because it means money was borrowed without being recorded.
- Deleted entries leave every total and can be restored.
- Projects and categories that have been used can be renamed or archived, not deleted.

## Starting point

He picks a start date and enters Opening entries: the money actually in each account today, split by whose it is. A client who has overspent gets no Opening entry. Existing debts are entered as Opening loan entries. The old workbook stays as the archive. Its dates are partly swapped or stored as text and its names are spelled several ways, so importing it would carry errors across.

For projects already under way, the project also holds received-before and spent-before amounts, so profit is right from the first day.

## The Google Sheet

The app creates one new Google Sheet in the client's own Drive. His old workbook is never touched.

| Tab | Contents |
|---|---|
| Entries | One row per entry: ID, the fields above, deleted mark, changed by, changed at |
| Projects | Number, client name, status, three quotes, received-before, spent-before |
| Categories | Name, group, archived mark |
| Real balances | Account, real balance, date typed |
| Report tabs | Accounts, Projects, Borrowing, Monthly: plain values written by the app |

- The first four tabs are the database. The app reads them on opening and on refresh, and writes to them on every save.
- He may add or correct rows by hand. The app gives an ID to a row that has none.
- Entries refer to projects by number, so a client can be renamed safely.
- **Update reports in sheet** rewrites the report tabs and stamps the time on each. They are a printout, not a source: the app never reads them. He can download the whole file as Excel from Google Sheets.
- The app finds tabs and columns by their headings, so moving a column does no harm. If a heading is missing, it stops and says which one instead of guessing.

## Login, ownership and privacy

- People sign in with Google. Whoever the sheet is shared with can use the app with it; removing them from the sheet removes their access. Editors can change everything; viewers can only look.
- The app runs in the browser and talks directly to Google. There is no server or database of ours, so the developer never holds his data.
- The app asks only for Google's per-file permission, `drive.file`: it can reach only sheets it created or that he picks, not the rest of his Drive.
- Each other person picks the shared sheet once on each device.
- The Google Cloud project and hosting belong to the client. The developer's access can be removed.
- Development and testing use a separate sheet with made-up data. The client enters real data himself.
- No analytics or third-party tracking. Entries are not kept on the device, except the one form being typed.

## Connection

- Google's access runs out after a short time. The app then shows a Reconnect button and keeps what was typed. No data is lost, but he will tap this about once per session.
- If saving fails, the form says it was not saved. Every entry gets its ID before the first attempt, and a retry looks for that ID in the sheet first, so it can never create a second copy.
- Before changing an entry, the app finds its row by ID again and checks that nobody changed it since it was opened. If someone did, it shows the newer version instead of overwriting it.
- Without a connection the app opens and says it is offline. It never shows old balances as if they were current.
- A change made on one device appears on the other when the app is opened or refreshed.

## Backup

- Google Sheets keeps version history, which covers mistakes inside the file.
- **Make a backup copy** in Settings saves a dated copy in his Drive, and the app reminds him when the last one is over a month old.

## How it is built

- One web app in TypeScript with React, installable from the browser, served as static files.
- Google Identity Services for sign-in, the Google Sheets API for data, and Google Picker to choose a shared sheet.
- One small storage module is the only part that knows about Google Sheets.
- All balances, debts and profits come from one calculation module with no screen or storage code in it. Every screen and report tab uses it, so they cannot disagree. Totals are never stored as a source.
- The app calculates in whole paise, so there are no rounding errors. The sheet shows rupees.
- Text is written so the sheet never treats it as a formula.

## How we know it works

- A made-up set of entries covers every type, each borrowing direction, both refunds, a repayment and a project closed at a loss. Expected balances, debts and profits are worked out by hand first and compared with the calculation module.
- Randomly generated valid entries must always reconcile to zero.
- Each rule under Mistakes is tested both in the form and on rows typed straight into the sheet.
- Tested against a stand-in for Google: a repeated save leaves one entry, a changed row is not overwritten, access running out loses nothing, and rows and columns can be moved.
- The full flow is then run on a real Google Sheet with made-up data, in a browser at phone and desktop size, and on a real phone.

## Left to the builder

Visual design, component library, hosting provider, and the starting category list, which should be based on the masked sample and confirmed with the client.
