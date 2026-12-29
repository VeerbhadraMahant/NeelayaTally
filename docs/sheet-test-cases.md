# Test cases for the sheet

Typed by hand (or by an agent) in a copy of the master, the way the client would. All data is made up.
Each group starts from its own fresh copy and its steps run in order, because the figures add up from step to step.
After each step, wait until the sheet has finished calculating, then compare.

"Accounts" are the figures in Project Information row 5. "Money left", "Margin" and "Received" are the client's own columns there.

## A. A new client with one tap (Project Information, B3 and the box in C3)

| Step | Do | Expect |
|---|---|---|
| A1 | Leave B3 empty and tick the box | The box unticks. D3 asks for the name first. No new tab |
| A2 | Type `Asha Sample` in B3, tick | A tab `P01 Asha Sample` opens. Its B3 is `P01 Asha Sample` and its A2 says "Every row is OK." Project Information row 9: P01, Asha Sample, Active, P01 Asha Sample, Check OK |
| A3 | Type `Ravi / Sample [2]`, tick at once | A tab `P02 Ravi Sample 2`. Row 10 keeps the name as typed, Check OK |
| A4 | Type `asha sample`, tick | D3 says the client already has a tab. No new tab |
| A5 | Row 11, by hand: `P07` and `Meena Sample`, no tab name. Then type `Meena Sample` in B3, tick | A tab `P07 Meena Sample`, linked in row 11. No second row for Meena |
| A6 | Type `Kiran Sample`, tick | P08, in row 12, tab `P08 Kiran Sample` |
| A7 | In Kiran's tab, row 16: 5-Dec-2026, First payment, Project payment, Credit 10000, Paid from Current | Current 10,000. Kiran's Money left 10,000. The row shows on the right side of Entries and in Current |
| A8 | Rename Kiran's tab to `Kiran`, look, then rename it back | While renamed, row 12 is red and says no tab has that name. Afterwards everything is as in A7 |

## B. Typing in a client's tab

Start: make the client `Test Client B` with the box. Labour rows start at A16, material rows at K16.

| Step | Do | Expect |
|---|---|---|
| B1 | A16: 1-Dec-2026, First payment, Project payment, Credit 50000, Current | Current 50,000. Money left 50,000 |
| B2 | A17: 2-Dec-2026, Carpenter work, Carpenter, Debit 12000, Cash | Cash -12,000. Money left 38,000 |
| B3 | K16: 3-Dec-2026, Laminate sheets, Laminate, Debit 10000, Current, Actually paid 9000 | Current 41,000. Money left 28,000. Margin 1,000 |
| B4 | A18: 4-Dec-2026, Our fee, Fee or margin taken, Debit 5000, Current to Savings | Current 36,000. Savings 5,000. Money left 23,000. Fee taken 5,000 |
| B5 | A19: 5-Dec-2026, Salary share, Salary, Debit 2000, No payment | Accounts unchanged. Money left 21,000 |
| B6 | A20: 6-Dec-2026, Tempo, Transport, Debit 700, Paid from left blank | The row counts, in orange. Money left 20,300, accounts unchanged. A2 counts the rows with no Paid from: 1 |
| B7 | Choose Cash in that row | Cash -12,700. A2 says "Every row is OK." |
| B8 | Change the carpenter's 12000 to 11000 | Cash -11,700. Money left 21,300. Firm's own money 8,000 |
| B9 | Clear the carpenter's own cells (A17:E17 and G17:H17) | Cash -700. Money left 32,300. Firm's own money still 8,000 |
| B10 | Project Information K9 (Project Fees, Quote): 90000 | Balance beside it 40,000, and the same in the client's tab (F8) |

## C. Typing in Entries, their own way

Start: make the client `Test Client C` with the box.

| Step | Do | Expect |
|---|---|---|
| C1 | Row 2: 1-Dec-2026, Advance, the client, Project payment, Money in 30000, Current | Current 30,000. Money left 30,000. The row shows in the client's tab, in the list at U16 |
| C2 | Row 3: 2-Dec-2026, Office rent, no client, Office, Money out 8000, Current | Current 22,000. Money left still 30,000. Firm's own money -8,000 |
| C3 | Row 4: 3-Dec-2026, To savings, no client, no category, Money out 4500, Current, To account Savings | Current 17,500. Savings 4,500 |
| C4 | Row 5: 4-Dec-2026, Ply, the client, Plywood, Money out 9000, Current, Charged to client 10000 | Current 8,500. Money left 20,000. Margin 1,000 |
| C5 | Row 6: 5-Dec-2026, Tea, no client, Category `Chai pani` (their own word), Money out 150, Cash | Accepted. Check starts with OK and says it counts as Not sorted. Cash -150 |
| C6 | Row 7: 6-Dec-2026, Small things, no client, no category, Money out 500, Cash | Check OK. Cash -650. Monthly shows 650 under Not sorted for December 2026 |
| C7 | Row 8: 7-Dec-2026, Cash from client, the client, no category, Money in 5000, Cash | Check says it is counted as Project payment. Cash 4,350. Money left 25,000. Received 35,000 |
| C8 | Row 9: 8-Dec-2026, Mistake, no client, no category, Money in 100 and Money out 100, Cash | Red: "Fill in Money in or Money out, not both." No figure changes |
| C9 | Clear Money in on that row | Check OK. Cash 4,250 |
| C10 | In the client's tab, A16: 4-Dec-2026, Ply, Plywood, Debit 10000, Current, Actually paid 9000 | Entries row 5 asks "Typed twice?" and still counts. Current -500 |
| C11 | Clear those cells again (A16:E16, G16:H16) | Current 8,500. The question is gone |
| C12 | In Entries, delete the whole of row 3 (Office rent) | Current 16,500. Every other row still has its Check |
| C13 | Next free row: 9-Dec-2026, Part payment, the client, Category `Advance` (their own word), Money in 2000, Cash | Check says it counts as Project payment. Cash and Received rise by 2,000. Monthly: Money in rises, Money out does not change |

## D. Real balance, old rows and mistakes

Start: make the client `Test Client D` with the box.

| Step | Do | Expect |
|---|---|---|
| D1 | Real balance, Current: Opening balance 100000, Opening date 1-Dec-2026 | Current 100,000 |
| D2 | Client's tab, A16: 30-Nov-2026, Old payment, Project payment, Credit 20000, Current | Red: the date is before the opening balance. No figure changes |
| D3 | Change Paid from to Before start | Check OK. Money left 20,000. Current still 100,000 |
| D4 | A17: 5-Dec-2026, New payment, Project payment, Credit 15000, Current | Current 115,000. Money left 35,000 |
| D5 | Real balance, Current: Real balance 114000, Date checked 5-Dec-2026 | Balance here that day 115,000. Difference 1,000. It says a payment out may be missing |
| D6 | Entries row 2: 5-Dec-2026, Lunch at site, no client, Site food, Money out 1000, Current | Difference 0, "Matches." Current 114,000 |
| D7 | Client's tab, A18: 6-Dec-2026, Wrong amount, Carpenter, Debit `abc`, Cash | Red: type the amount as a plain number. No figure changes |
| D8 | Clear A18:H18's typed cells. A18: `31-Feb-2026`, Wrong date, Carpenter, Debit 100, Cash | Red: enter a real date. No figure changes |
| D9 | Try to type `5` over the automatic Balance in F16 | Google Sheets warns first. Cancel, and nothing changes |

## H. The Home tab

Start: a fresh copy with Home added and the script in, reloaded. The master has no money in it. "Current" and the rest are the
balances at the top of Home. "Today" is the day of the test.

| Step | Do | Expect |
|---|---|---|
| H1 | Open Home | Every balance 0.00. Status "Every row is OK." Date is today. Tap Entries, then the link that appears: Entries opens |
| H2 | Name `Test Client H`, tick Make the tab | A tab with the next number opens. On Home: the answer names it, the name cell is empty, and the list shows Test Client H, underlined, Money left 0.00, Balance to come 0.00 |
| H3 | Tick Save with the form empty | "Not saved. Choose Money in or Money out." Nothing in Entries |
| H4 | Money in, 30000, Current, `Advance`, the client, Project payment. Tick Save | "Saved in Entries row 2." The form is empty, the date is today. Current 30,000.00, money left 30,000.00, firm's own 0.00. Client line: 30,000.00 and -30,000.00 |
| H5 | Money out, 9000, Current, `=Ply + glue`, the client, Plywood, Charged to client 10000. Tick Save | Row 3. The description is the text `=Ply + glue`, not a formula. Current 21,000.00, money left 20,000.00, firm's own 1,000.00 |
| H6 | Date 5-Dec-2026, Money out, 150, Cash, `Tea`, no client, Category `Chai pani`. Tick Save | Row 4 dated 05-Dec-2026, no "needs a look". Cash -150.00, all accounts 20,850.00, firm's own 850.00 |
| H7 | Money out, 4500, Current, `To savings`, To account Savings. Tick Save | Row 5. Current 16,500.00, Savings 4,500.00, all accounts 20,850.00 |
| H8 | Money in, 100, Cash, To account Savings. Tick Save. Then clear To account, type `abc` as the amount, tick | "Not saved. To account is only for Money out." and then "Not saved. Type the amount as a number above zero." The form keeps what was typed. No new row |
| H9 | Money out, 200, Cash, To account Cash. Tick Save | "Entries row 6 needs a look: Choose two different accounts." Home's status turns red. Balances as in H7 |
| H10 | Name `test client h`, tick Make the tab | It says the client already has a tab. No new tab |
| H11 | Type the payment of H4 again. In the answer cell type `Saving in Entries row 2.`, then tick Save | As after a run that was stopped: "Saved in Entries row 2.", the form empties, no new row |
| H12 | Project Information: type `Test Client PI` in B3, tick C3 | Its tab opens, and Home lists it with a link |
| H13 | Money out, 10, Cash. Tap Save twice quickly | Exactly one new row. The answer is "Saved in Entries row N." |
| H14 | Money out, 11, Cash. Tap Save, and again 3 seconds later | Exactly one new row. The answer stays "Saved in Entries row N." |
| H15 | Name `Test Client Two` on Home, tap Make the tab twice quickly | Exactly one new tab |
| H16 | Reload, then tap Save with the form empty | Before the tap the answer is "Tick the box to save." again. Then "Not saved. Choose Money in or Money out." |
