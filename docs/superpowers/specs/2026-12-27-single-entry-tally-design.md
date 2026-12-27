# Single-entry tally: design

Status: draft, awaiting approval.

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

- No AI, chatbot, form, script or separate app.
- No tax, GST or invoicing.
- No cleaning or import of past transactions (see Starting point).

## This fails if

- he ever has to type the same payment twice
- a wrong or incomplete row silently changes a total
- entering a payment on a phone is slow enough that he goes back to the old sheet

## Approaches considered

| Approach | Trade-off |
|---|---|
| **Entry sheet only (picked)** | Closest to what he knows, and corrections are made in the row itself. Some sideways scrolling on a phone. |
| Google Form feeding the sheet | Cleaner on a phone, but corrections still happen in the sheet and new clients must be added to the form by hand. |
| AppSheet phone app | Best on a phone, but the most setup and an app to maintain. |

The developer chose Google Sheets. The entry-sheet approach was the recommendation and he has not objected to it. A form or app can be added later on top of the same entry sheet.

## Tabs

| Tab | Purpose | Typed or calculated |
|---|---|---|
| Entries | Every transaction, one row each | Typed |
| Clients | Project number, name, status, design quote, execution quote, project quote | Typed |
| Lists | Categories with their group, and accounts | Typed, rarely |
| Accounts | Current, Savings and Cash: running statement for one chosen account | Calculated |
| Client view | One client, chosen from a dropdown | Calculated |
| Borrowing | Who owes whom | Calculated |
| Projects | All projects: quoted, received, balance due, cost, profit | Calculated |
| Monthly | Category tally for a chosen month, and the trend chart | Calculated |

Calculated tabs are protected, except for their dropdown cells.

## The Entries row

Essential columns come first so they fit on a phone.

| Column | Notes |
|---|---|
| Date | Real date, validated |
| Type | Dropdown, see below |
| Amount | Always positive |
| Account | Current, Savings or Cash |
| Client | Dropdown; blank means the firm |
| Category | Dropdown |
| Note | Free text, including the vendor |
| To account | Transfers only |
| Whose money | Only when borrowing; blank means the money of whoever is in Client |
| Check | Calculated; says what is missing or wrong |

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

A spending row is a loan when Whose money differs from Client.

- Client A's work paid with Client B's money: A owes B.
- A client's work paid with the firm's money: that client owes the firm.
- An office expense paid with a client's money: the firm owes that client.

"Firm" is therefore a choice in Whose money. The debt between two parties is loans (including Lend and Opening loan) minus vendor refunds and repayments, netted in both directions. The project cost always goes to Client, whoever funded it.

## Reconciliation

At any moment, the three account balances added together must equal all clients' funds plus the firm's funds. The firm's funds are calculated from the entries, not as the leftover, so the check can really fail. The Accounts tab shows this difference, which should be zero, and lists the funds held for each client.

He also types each real bank and cash balance beside the calculated one, to see any entry he forgot.

## Project profit

- **Profit so far** = everything received from the client, minus everything spent on that client's work.
- **Total quoted** = design + execution + project quote. The three are separate amounts and never overlap.
- **Expected profit** = total quoted, minus everything spent so far. It is labelled "so far" until the project is marked Closed, because more costs may come.
- **Balance due** = total quoted, minus everything received.

Materials and labour are shown separately, using category groups. The existing sheet calculates profit as fees received plus a typed margin. Here the margin comes from the entries instead of being typed.

When a project is marked Closed, funds still left are shown as margin to take. Any debt it still owes the firm is no longer shown as money to collect; Projects shows the actual loss, which can be smaller because the firm may already hold fees from that project.

"Received" counts Money in minus Client refunds, plus received-before. Opening rows never count as received.

## One row per project

Each row in Clients is one project with its own number. A client with two projects has two rows, and moving money between them counts as borrowing.

## Client view

It follows the layout of his existing client sheets: quote and instalments at the top, then two running ledgers side by side, one for execution and labour and one for materials. Category group decides the side. It adds funds left, money owed to others and money owed by others.

## Mistakes

- Dropdowns reject values that are not in the lists.
- The Check column flags missing fields, a transfer to the same account, a loan or repayment with the same party on both sides, a withdrawal from Cash, and a non-positive amount. Flagged rows are highlighted.
- Flagged rows are left out of every total, and each calculated tab shows how many are being left out.
- A client overspending their own funds is not an error, but shows as a warning in Borrowing, because it means money was borrowed without being recorded.

## Starting point

He picks a start date and enters Opening rows: the money actually in each account today, split by whose it is. A client who has overspent gets no Opening row. Existing debts are entered as Opening loan rows. The old workbook stays as the archive. Its dates are partly swapped or stored as text and its names are spelled several ways, so importing it would carry errors across.

For projects already under way, the Clients tab also holds received-before and spent-before amounts, so profit is right from the first day.

## Ownership and privacy

The live sheet belongs to the client's own Google account and is shared only with people he chooses. Development uses made-up data. The client enters real data himself.

## How we know it works

A made-up set of entries covers every type, each borrowing direction, both refunds, a repayment, a project closed at a loss and one deliberately broken row. Expected balances, debts and profits are worked out by hand first and compared with what the sheet shows. The reconciliation difference must be zero. Entry is also tried on a real phone.

## Left to the builder

Exact formulas, colours, column widths, how the sheet is generated, and the starting category list, which should be based on the masked sample and confirmed with the client.
