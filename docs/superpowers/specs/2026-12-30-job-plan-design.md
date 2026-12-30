# Job plan and money still to pay: design

Status: approved 30 December 2026; the People tab was split from the Job plan tab while planning the build. Adds to the [linked client tabs](2026-12-29-linked-client-tabs-design.md) design; everything
there still holds unless this page says otherwise.

This repository is public. No client names, figures or files belong here. Every example below is made up.

## Why

The sheet records what happened. The firm also needs to know what to do next. Two questions have no answer today:

- **Will this job make a profit?** "Margin so far" counts only payments where the client was charged more than was paid. A job
  quoted at 3,00,000 that should cost 2,50,000 shows nothing about that until it is over.
- **Is this client's money really free?** "Money left 25,000" looks safe. If 80,000 is still owed to the carpenter and others,
  the job will soon use another client's money. Seeing it early is better than tracing it afterwards.

## Goals

- For each job: the planned cost, the expected cost, the expected profit, and a warning when a trade goes over its plan.
- For each job: how much is still to be paid, and how much the client's money falls short of it.
- For each carpenter, vendor or other person: what they have been paid and are still owed, over all jobs.
- It works whether amounts are agreed at the start or become known as the work goes on.

## Not included

- Attendance, daily wages, measurements, purchase orders, GST or TDS.
- Due dates for payments to vendors.
- Ready-made plans for a new job. The client types the lines each job needs.
- The other approved ideas, listed under [Later](#later).

## This fails if

- a payment has to be typed a second time for the plan
- a mistake in the plan changes an account balance or a client's Money left
- a payment disappears from the job's cost because it matches no line of the plan
- the sheet becomes noticeably slower to use

## Approaches

| Approach | Trade-off |
|---|---|
| **One Job plan tab for all clients (picked by the user)** | One place to type, and one person's total over all jobs is easy to see. The plan is on a different tab from the job. |
| A plan section in each client's tab | A job is all in one place, but the tabs are already wide, every existing tab must change, and totals per person need another page anyway. |
| A separate app | More freedom, but the client wants to stay in a sheet. |

## Paid to

A new optional column, **Paid to**: the person or shop a payment went to, or a return came from.

- It is the last typed column before Check in Entries, and in both typed lists of a client's tab. The automatic lists show it too.
- The Add payment box has it as well.
- Any word can be typed. The names already used in payments and in the Job plan are offered as suggestions.
- Names are compared without regard to capitals and extra spaces. A different spelling is a different person.
- Blank is always fine. It never makes a row red. A Paid to that shows an error (typed with + or = in front) does.

## The Job plan tab

One line per client, trade and person. Yellow columns are typed, the rest are automatic.

| Client | Trade | Paid to | Plan | Done | Notes | Paid | Still to pay | Over plan | Check |
|---|---|---|---|---|---|---|---|---|---|
| P01 Client One | Carpenter | Carpenter A | 1,00,000 | | | 60,000 | 40,000 | | OK |
| P01 Client One | Plywood | Vendor A | 90,000 | | | 95,000 | | 5,000 | OK |
| P01 Client One | Electrician | | 60,000 | | | 20,000 | 40,000 | | OK |

- **Trade** is a category from the Categories tab, from any spending group: Labour, Materials, Company, Personal or Not sorted.
- **Paid to** may be blank, for "anyone in this trade".
- **Plan** is what the firm expects to pay in total, not what the client is charged. It can be changed at any time. It may be
  blank until known: the line then counts what has been paid, and Check says in orange that the plan amount is missing.
- **Done** is a tick box: nothing more will be paid on this line. Still to pay becomes 0, and the line costs what was paid.
- **Still to pay** is Plan less Paid, never below 0. **Over plan** is Paid less Plan when that is above 0.

A line is red, and left out of every plan figure, when: the client is unknown, the trade is missing or not a spending category,
the plan is not a plain number of 0 or more, or the same client, trade and person is already on a line above.
A red plan line never affects a payment, an account or Money left.

There is room for 1,000 lines. The heading row has filter buttons. A closed project's lines stay, and count until they are Done.

**Above the list:** the total still to pay over all jobs, and how many payments are not in the plan.

## The People tab

All automatic. It is a tab of its own because a filter on the Job plan hides whole rows, and would hide lists beside it too.

1. **People:** each name used, with Paid and Still to pay over all jobs. Paid includes payments to them that are in no plan.
   A payment with no name that counts on a plan line counts for the name on that line. A No payment row never takes that
   name; one that names a person itself counts for them, so a share should leave Paid to blank.
2. **Payments not in the plan:** date, description, client, category, paid to and amount, for clients that have at least one good
   plan line. It tells the client which line to add, or which name to correct.

## Which payments count

A row counts for a job when it has that client and is counted as a spending category.

| Row | In Paid |
|---|---|
| Money out from an account | Yes, the amount **actually paid**, not the amount charged |
| Money back from a vendor: money in with a spending category | Yes, as a minus |
| Before start, with a spending category | Yes: Actually paid if filled in, or else the debit. A credit is a minus |
| A debit in a client's tab with no Paid from | Yes: Actually paid if filled in, or else the debit. The cost is real even though the account is not chosen yet |
| No payment, with a spending category (shares and corrections) | Yes: a debit adds, a credit is a minus. So a cost moved to another job or trade moves in the plan too, and a share of a salary is a cost of the job |
| Client receipts, and Fee or margin taken | No |
| A red row | No |

Part and Material amount play no role here. A payment for both labour and material counts whole, under its category.

Each payment goes to exactly one place, by the first rule that fits. All rules look only at good lines of the same client and trade.

1. The line with the same Paid to.
2. The line with a blank Paid to.
3. If the payment has no Paid to and there is only one line, that line.
4. Otherwise, "not in the plan".

## A job's figures

| Figure | How |
|---|---|
| Planned cost | The sum of Plan |
| Expected cost | For each line, the larger of Plan and Paid (only Paid if it is Done or has no Plan), plus payments not in the plan |
| Planned profit | Project quote less planned cost |
| Expected profit | Project quote less expected cost |
| Expected profit with fees | Expected profit plus the design and execution quotes |
| Still to pay | The sum of Still to pay |
| Fees not taken yet | Design and execution fees received, less Fee taken, never below 0 |
| Free after paying | Money left, less fees not taken yet, less still to pay |

- With no good plan line, every figure except fees not taken yet is blank and the tab says "No job plan yet". Costs so far alone
  would make the profit look too good.
- While any good line has no plan amount, planned cost and planned profit are blank. The other figures are shown with an orange
  note: "Plan amounts are missing on 2 lines, so the real profit and free money will be lower."
- With no project quote, the three profit figures are blank and the tab says to add the quote.
- When Free after paying is below 0 it is shown in red as "Short by", with the amount. The firm then knows to ask the client for
  the next payment before ordering.

**Worked example.** Quotes: design 40,000, execution 30,000, project 3,00,000. Received: 2,00,000 as project payment. The three
lines are those in the table above, and nothing was charged above what was paid.

```
Planned cost    2,50,000      Planned profit              50,000
Expected cost   2,55,000      Expected profit             45,000
Paid            1,75,000      Expected profit with fees 1,15,000
Money left        25,000      Still to pay                80,000
                              Short by                    55,000
```

## Where the figures show

- **Client's tab**, at the top: all of them.
- **Project Information**: expected profit, still to pay, and free after paying, one column each.
- **Home**: the client list gets one more column, Short by, filled only when a job is short. Job plan and People buttons join
  the others.
- **Help**: how to use the plan, with one example.

## Spent on labour and Spent on material

Today these add up only debits, so a return does not lower them and a correction between the two lists counts wrongly.

New rule: debits less credits in that list, for rows counted as a spending category. Client receipts and fees stay out.

- A return typed as a credit with a category such as Plywood lowers Spent on material.
- A correction of 650 from material to labour (No payment, debit in one list and credit in the other) raises labour by 650 and
  lowers material by 650.
- A credit with no category still counts as a client's payment, as now. A No payment credit does not: it lowers the list it is in.

These two figures stay in terms of what the client is charged. The Job plan is in terms of what the firm pays.

## Constraints

- Everything is free. No new Google permission is needed.
- Formulas do the work, as in the rest of the sheet. The script only gets the new field in the Add payment box and the two buttons.
- Payments stay in one place each. The plan reads the same list of good rows as every other page.
- A client's tab made from the template by hand, without the script, gets all of this too.
- The large made-up case (10,506 rows) with 1,000 plan lines must still calculate. Time a saved payment on the test sheet before
  and after the change. If it takes over 3 seconds longer, stop and tell the user.

## How it is checked

- The worked example above, by hand, on the test sheet.
- `cases.py` works out every new figure in Python on its own, and the Test tab compares them, for all the existing cases and one
  new hand-worked case. That case has each matching rule, a return, a Before start row, a No payment row, a payment charged above
  what was paid, a debit with no Paid from, a Done line, a line without a plan amount, a red line, and a job with no plan.
- For every client with a plan, Paid over its lines plus payments not in the plan equals the job's spending in the ledger.
- Adding, changing or removing plan lines changes no account balance and no Money left.
- The script tests cover the new field. New hand-typed steps cover the box, the suggestions, the tick box and the filter.
- The earlier hand steps for the buttons are run once more, because columns move.

## Delivery

Built and tried on a test sheet only. The master and the client's copy change when the user says so. A sheet that already has
rows is changed in place and never rebuilt; how to do that is planned then.

When old records are loaded, design and execution fees already moved to the firm need a Fee or margin taken row with Before
start. Without it, those fees look not taken yet and the job shows a false Short by. Help says this too.

## Calls made here, open to change

- Paid to is optional, with suggestions and not a fixed list, so typing stays quick.
- One plan amount per line. The sheet does not keep the first amount when it is changed.
- Fees received but not yet moved out are not counted as free for the job, because the firm treats them as its own.
- A share or correction (No payment) counts as a cost of the job, in the plan and in the Spent figures alike.
- A payment without a name goes to the only line of its trade. With two lines it is listed as not in the plan, not guessed.

## Left to the builder

Exact column positions, colours and widths, where the figures sit at the top of a client's tab, the wording of messages, and how
the formulas are split over Workings.

## Later

Approved by the client. Each gets its own short design when its turn comes.

| Step | What |
|---|---|
| B | Who to ask for money, with a WhatsApp message ready to send. A client statement that never shows the margin. Monthly spending limits. |
| C | Entry from site by phone through a Google Form, with a photo of the bill |
| D | Bank check: paste the statement and see which payments were never entered |
