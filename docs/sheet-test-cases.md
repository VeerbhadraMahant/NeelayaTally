# Test cases for the sheet

Typed by hand (or by an agent) in a copy of the master, the way the client would. All data is made up.
Each group starts from its own fresh copy and its steps run in order, because the figures add up from step to step.
After each step, wait until the sheet has finished calculating, then compare.

"Accounts" are the figures in Project Information row 5. "Money left", "Margin" and "Received" are the client's own columns there.

## A. A new client (the New client button on Project Information)

| Step | Do | Expect |
|---|---|---|
| A1 | Press New client, leave the name empty, press Create | "Type the name first." No new tab |
| A2 | New client `Asha Sample`, Create | A tab `P01 Asha Sample` opens. Its B3 is `P01 Asha Sample` and its A2 says "Every row is OK." Project Information row 9: P01, Asha Sample, Active, P01 Asha Sample, Check OK |
| A3 | New client `Ravi / Sample [2]` | A tab `P02 Ravi Sample 2`. Row 10 keeps the name as typed, Check OK |
| A4 | New client `asha sample` | The box says the client already has a tab. No new tab |
| A5 | Row 11, by hand: `P07` and `Meena Sample`, no tab name. Then New client `Meena Sample` | A tab `P07 Meena Sample`, linked in row 11. No second row for Meena |
| A6 | New client `Kiran Sample` | P08, in row 12, tab `P08 Kiran Sample` |
| A7 | In Kiran's tab, row 16: 5-Dec-2026, First payment, Project payment, Credit 10000, Paid from Current | Current 10,000. Kiran's Money left 10,000. The row shows on the right side of Entries and in Current |
| A8 | Rename Kiran's tab to `Kiran`, look, then rename it back | While renamed, row 12 is red and says no tab has that name. Afterwards everything is as in A7 |

## B. Typing in a client's tab

Start: make the client `Test Client B` with New client. Labour rows start at A16, material rows at L16.

| Step | Do | Expect |
|---|---|---|
| B1 | A16: 1-Dec-2026, First payment, Project payment, Credit 50000, Current | Current 50,000. Money left 50,000 |
| B2 | A17: 2-Dec-2026, Carpenter work, Carpenter, Debit 12000, Cash | Cash -12,000. Money left 38,000 |
| B3 | L16: 3-Dec-2026, Laminate sheets, Laminate, Debit 10000, Current, Actually paid 9000 | Current 41,000. Money left 28,000. Margin 1,000 |
| B4 | A18: 4-Dec-2026, Our fee, Fee or margin taken, Debit 5000, Current to Savings | Current 36,000. Savings 5,000. Money left 23,000. Fee taken 5,000 |
| B5 | A19: 5-Dec-2026, Salary share, Salary, Debit 2000, No payment | Accounts unchanged. Money left 21,000 |
| B6 | A20: 6-Dec-2026, Tempo, Transport, Debit 700, Paid from left blank | The row counts, in orange. Money left 20,300, accounts unchanged. A2 counts the rows with no Paid from: 1 |
| B7 | Choose Cash in that row | Cash -12,700. A2 says "Every row is OK." |
| B8 | Change the carpenter's 12000 to 11000 | Cash -11,700. Money left 21,300. Firm's own money 8,000 |
| B9 | Clear the carpenter's own cells (A17:E17 and G17:I17) | Cash -700. Money left 32,300. Firm's own money still 8,000 |
| B10 | Project Information K9 (Project Fees, Quote): 90000 | Balance beside it 40,000, and the same in the client's tab (F8) |

## C. Typing in Entries, their own way

Start: make the client `Test Client C` with New client.

| Step | Do | Expect |
|---|---|---|
| C1 | Row 2: 1-Dec-2026, Advance, the client, Project payment, Money in 30000, Current | Current 30,000. Money left 30,000. The row shows in the client's tab, in the list at AQ16 |
| C2 | Row 3: 2-Dec-2026, Office rent, no client, Office, Money out 8000, Current | Current 22,000. Money left still 30,000. Firm's own money -8,000 |
| C3 | Row 4: 3-Dec-2026, To savings, no client, no category, Money out 4500, Current, To account Savings | Current 17,500. Savings 4,500 |
| C4 | Row 5: 4-Dec-2026, Ply, the client, Plywood, Money out 9000, Current, Charged to client 10000 | Current 8,500. Money left 20,000. Margin 1,000 |
| C5 | Row 6: 5-Dec-2026, Tea, no client, Category `Chai pani` (their own word), Money out 150, Cash | Accepted. Check starts with OK and says it counts as Not sorted. Cash -150 |
| C6 | Row 7: 6-Dec-2026, Small things, no client, no category, Money out 500, Cash | Check OK. Cash -650. Monthly shows 650 under Not sorted for December 2026 |
| C7 | Row 8: 7-Dec-2026, Cash from client, the client, no category, Money in 5000, Cash | Check says it is counted as Project payment. Cash 4,350. Money left 25,000. Received 35,000 |
| C8 | Row 9: 8-Dec-2026, Mistake, no client, no category, Money in 100 and Money out 100, Cash | Red: "Fill in Money in or Money out, not both." No figure changes |
| C9 | Clear Money in on that row | Check OK. Cash 4,250 |
| C10 | In the client's tab, A16: 4-Dec-2026, Ply, Plywood, Debit 10000, Current, Actually paid 9000 | Entries row 5 asks "Typed twice?" and still counts. Current -500 |
| C11 | Clear those cells again (A16:E16, G16:I16) | Current 8,500. The question is gone |
| C12 | In Entries, delete the whole of row 3 (Office rent) | Current 16,500. Every other row still has its Check |
| C13 | Next free row: 9-Dec-2026, Part payment, the client, Category `Advance` (their own word), Money in 2000, Cash | Check says it counts as Project payment. Cash and Received rise by 2,000. Monthly: Money in rises, Money out does not change |

## D. Real balance, old rows and mistakes

Start: make the client `Test Client D` with New client.

| Step | Do | Expect |
|---|---|---|
| D1 | Real balance, Current: Opening balance 100000, Opening date 1-Dec-2026 | Current 100,000 |
| D2 | Client's tab, A16: 30-Nov-2026, Old payment, Project payment, Credit 20000, Current | Red: the date is before the opening balance. No figure changes |
| D3 | Change Paid from to Before start | Check OK. Money left 20,000. Current still 100,000 |
| D4 | A17: 5-Dec-2026, New payment, Project payment, Credit 15000, Current | Current 115,000. Money left 35,000 |
| D5 | Real balance, Current: Real balance 114000, Date checked 5-Dec-2026 | Balance here that day 115,000. Difference 1,000. It says a payment out may be missing |
| D6 | Entries row 2: 5-Dec-2026, Lunch at site, no client, Site food, Money out 1000, Current | Difference 0, "Matches." Current 114,000 |
| D7 | Client's tab, A18: 6-Dec-2026, Wrong amount, Carpenter, Debit `abc`, Cash | Red: type the amount as a plain number. No figure changes |
| D8 | Clear A18:I18's typed cells. A18: `31-Feb-2026`, Wrong date, Carpenter, Debit 100, Cash | Red: enter a real date. No figure changes |
| D9 | Try to type `5` over the automatic Balance in F16 | Google Sheets warns first. Cancel, and nothing changes |

## M. New client from the menu

Start: a copy that has the script, reloaded, on a computer. Use a name that is not there yet; the project numbers depend on
what is already in the copy.

| Step | Do | Expect |
|---|---|---|
| M1 | Reload the sheet and wait a few seconds | A `Tally` menu appears beside Help |
| M2 | Open Entries, then Tally > New client | A box asks for the name. It opens from any tab |
| M3 | Leave the name empty, Create | "Type the name first." No new tab |
| M4 | Type `Meera Test`, Create, close the box | "Made the tab ..." with the next project number. That tab is open, its B3 shows the number and name, and it says "Every row is OK." |
| M5 | Open Project Information and Home | A new row with the number, the name, Active and the tab name. Home lists Meera Test as a link |
| M6 | Tally > New client, `meera test`, Create | It says the client already has a tab. No new tab |
| M7 | Tally > New client, `  Ravi   / Test [2]  `, Create | A new tab without `/ [ ]` in its name. The row keeps the name as typed, with single spaces |
| M8 | Tally > New client, `Twice Test`, click Create twice quickly | Exactly one new tab |
| M9 | In Meera Test's tab, add a payment in: date today, Project payment, Credit 1000, Current | Home's Current rises by 1,000 and Meera Test's Money left is 1,000 |

## H. Home and its buttons

Start: a fresh copy with Home added and the script in, reloaded, on a computer. The master has no money in it. "Current" and the
rest are the balances at the top of Home. "Today" is the day of the test.

| Step | Do | Expect |
|---|---|---|
| H1 | Tally > Set up buttons, allow the script, run it again | Large Add payment, New client, Open client, Entries and Monthly buttons, smaller ones for the other tabs, each with its name written on it. No tick box anywhere. Running Set up buttons once more leaves one of each |
| H2 | Look at Home, press Entries, come back, press each other tab button | No gridlines. Every balance 0.00, "Every row is OK." Each button opens its tab |
| H3 | Press New client, type `Test Client H`, Create | "Made the tab ..." and the tab is open behind the box. On Home the list shows Test Client H, underlined, Money left 0.00, Balance to come 0.00 |
| H4 | New client `test client h` | It says the client already has a tab. No new tab |
| H5 | New client `=1+1`, Create | The name in Project Information is the text `=1+1`, not 2. Delete that tab and row |
| H6 | Press Add payment, press Save at once | Date is today. "Not saved. Choose Money in or Money out." Nothing in Entries |
| H7 | In, 30000, Current, `Advance`, the client, Project payment, Save | "Saved in Entries row 2." The box empties, the date is today. Current 30,000.00, client line 30,000.00 and -30,000.00 |
| H8 | Out, 9,000, Current, `=Ply + glue`, the client, Plywood, Charged to client 10000 | Row 3. The description is the text `=Ply + glue`. Current 21,000.00, money left 20,000.00, firm's own 1,000.00 |
| H9 | Date 5-Dec-2026, Out, 150, Cash, `Tea`, no client, Category `Chai pani` | Row 4 dated 05-Dec-2026, no "needs a look". Cash -150.00, all accounts 20,850.00 |
| H10 | Out, 4500, Current, `To savings`, To account Savings | Row 5. Current 16,500.00, Savings 4,500.00 |
| H11 | Choose In | To account and Charged to client empty and grey out |
| H12 | Out, amount `abc`, Cash, Save | "Not saved. Type the amount as a number above zero." The box keeps what was typed. No new row |
| H13 | Out, 200, Cash, To account Cash | "Entries row 6 needs a look: Choose two different accounts." Home's status turns red |
| H14 | Out, 10, Cash. Click Save twice quickly, and press Enter | Exactly one new row |
| H15 | Out, 11, Cash. Turn the network off, Save, turn it on, Save | A message says to press Save again. Exactly one new row |
| H16 | Press Open client, type part of a name, choose it | The list narrows; the client's tab opens and the box closes |
| H17 | Project Information: press New client, `Test Client PI` | Its tab opens, and Home lists it with a link |
| H18 | New client `Test Client Two`, click Create twice quickly | Exactly one new tab |

## I. Entries rows in the labour and material lists

Start: a client with a tab, and nothing typed for it yet. All rows are Money out from Current for that client, typed in Entries.

| Step | Do | Expect |
|---|---|---|
| I1 | 1000, Carpenter, Part blank | On the client's tab: a row under "Labour and execution from Entries" and under all rows. Nothing under Material. Spent on labour 1,000.00 |
| I2 | 2000, Plywood, Part blank | A row under "Material from Entries". Spent on material 2,000.00 |
| I3 | 500, category `Glass work`, Part Material | Under Material from Entries, although the word is not in Categories |
| I4 | 5000, Carpenter, Part Both, Material amount 2000 | Labour from Entries shows 3,000.00, Material from Entries 2,000.00, all rows 5,000.00. Current fell by 5,000 once |
| I5 | 700, Carpenter, Part Both, no Material amount | Orange "OK. For Both, type a Material amount below the total..." and all 700 under Labour |
| I6 | Add payment: choose a client, Part Both, Material amount 100, amount 300 | Saved. 200 under Labour, 100 under Material |
| I7 | Add payment with no client | Part is grey and empty |
| I8 | 800, Plywood, Part Both, Material amount 800 | Orange, as I5: the amount must be below the total. All 800 under Labour |
| I9 | 600, Carpenter, Part blank, Material amount 100 | Orange "OK. Material amount is used only when Part is Both." All 600 under Labour |
| I10 | Money in 20000, Project payment, into Current | Only under all rows, not under Labour or Material |
| I11 | 450, Office, no client, Part Material | OK. Nothing changes on the client's tab |
| I12 | Money out 800, Charged to client 1000, Carpenter, Part Both, Material amount 400 | Labour 600, Material 400. Current fell by 800 |
| I13 | New client button, then type 100, Carpenter for them in Entries | The new tab has the three from-Entries headings. 100 shows under Labour |
| I14 | 1500 from Current to Savings for the client, Fee or margin taken, Part Material | Not under Labour or Material. Under all rows. Fee taken 1,500.00 |
| I15 | In Entries, type `Labor` in the Part column | The sheet refuses the word or marks it. Only the three choices count |

After I1 to I12 and I14, the client's tab reads: Spent on labour 6,900.00, Spent on material 5,000.00, Money left 6,600.00,
Margin so far 200.00, Fee taken 1,500.00, with 7 rows under Labour, 5 under Material and 11 under all rows.

| Step | Do | Expect |
|---|---|---|
| I16 | Then a return: Money in 300, Plywood, Part blank, into Current | A row under "Material from Entries" with 300 under Credit. Spent on material 4,700.00, Money left 6,900.00 |

## J. Job plan

Start: make the client `Test Client J` with New client. The payments are made with Add payment, for this client.

| Step | Do | Expect |
|---|---|---|
| J1 | Project Information, in the client's row: Design quote 40000, Execution quote 30000, Project quote 300000 | The client's tab says "No job plan yet." |
| J2 | Job plan, three lines for the client: Carpenter, `Carpenter A`, 100000; Plywood, `Vendor A`, 90000; Electrician, no name, 60000 | Check OK on each. Still to pay, all jobs 2,50,000.00 |
| J3 | Add payment, all with Current: In 200000, Project payment; Out 60000, Carpenter, `Carpenter A`; Out 95000, Plywood, `Vendor A`; Out 20000, Electrician, no name | The client's tab: planned cost 2,50,000.00, expected cost 2,55,000.00, planned profit 50,000.00, expected profit 45,000.00, with fees 1,15,000.00, still to pay 80,000.00, Short by 55,000.00. Home: Short by 55,000.00 |
| J4 | Open Add payment again, type `Car` in Paid to | `Carpenter A` is offered |
| J5 | Out 1000, Carpenter, Current, Paid to `carpenter  a` | Counts on Carpenter A's line: Paid 61,000.00. People has no new person |
| J6 | Out 500, Painter, Current, Paid to `Someone New` | People lists it under the payments not in the plan. Expected cost rises by 500, to 2,55,500.00 |
| J7 | Tick Done on Carpenter A's line, then untick it | Still to pay on it 0.00, then 39,000.00 |
| J8 | Clear the Electrician's plan amount, then type 60000 again | The line turns orange, planned profit is blank, and the message names 1 line. Then all as before |
| J9 | A second line for the client: Carpenter, `CARPENTER A` | Red. No figure changes |
| J10 | Money in 2000, Plywood, Current, Paid to `Vendor A` | Paid on the Plywood line 93,000.00. Spent on material falls by 2,000.00 |
| J11 | Filter Paid to on Job plan by `Vendor A`, then clear the filter | One line shows. People is complete throughout |
| J12 | Change the client's name in Project Information | Every figure stays |

## K. Payments due

Start: make the client `Test & Client K # सुनीता` with New client, on a copy with Home and the script. "Today" is the day of the test.

| Step | Do | Expect |
|---|---|---|
| K1 | Due tab: for the client, Project payment, 30000, due ten days ago; then 40000, due two days ago; then 30000, due in three days | Every line is OK. Received 0 on each. Overdue, Overdue, Due this week. Overdue 70,000.00, Due this week 30,000.00. Home: "Overdue from clients: 70,000.00" |
| K2 | Add payment: In 45000, Project payment, into Current | Received 30,000, 15,000 and 0. The first line says Paid and has no message. Overdue 25,000.00 |
| K3 | Project Information, Phone in the client's row: `98765 43210`. On Due, click WhatsApp on the second line | WhatsApp opens for 919876543210 with "Hello Test & Client K # सुनीता, a gentle reminder: Project payment of Rs 25,000 for your project was due on (the date). Thank you." Nothing is sent |
| K4 | Clear the phone, click WhatsApp again | WhatsApp asks whom to send to, with the same words |
| K5 | A fourth line: the client, Design fee, 150000.50, no date | No date. The message says "Rs 1,50,000.50 for your project is due." |
| K6 | A fifth line with For left blank | Red. No total changes, and the top says 1 red line is left out |
| K7 | Add payment: Out 5000 from Current, Project payment, the client | Received on the second line falls to 10,000. Balances fall by 5,000 once |
| K8 | On Home press Due | The Due tab opens |

## L. Client statement

Start: as at the end of K, with a quote of 200000 for the project and a cost typed for the client: Out 9000, Plywood, `Secret shop` under Paid to, Charged to client 10000, description `Secret margin`.

| Step | Do | Expect |
|---|---|---|
| L1 | Press Statement on Home, type the firm's name in B1, choose the client in B3 | Quoted 200,000.00 for Project payment, received as in the client's tab. The payments by date, the refund with a minus, then the lines of Due that are not Paid, in order of date |
| L2 | Look for the cost: 9,000, 10,000, `Secret`, the shop, any account | None of them is on the tab |
| L3 | Choose no client (clear B3) | "Choose the client." and nothing below it |
| L4 | Select columns A to D, File > Download > PDF, Selected cells, Fit to width | One page wide, no gridlines, without the note in F |

## L2. Payments entered on site

Start: a fresh copy with Home and the script, a client with a tab, and the form made as in [site-form.md](site-form.md).

| Step | Do | Expect |
|---|---|---|
| L2.1 | Before the form is made, press Add site payments | "There is no Site tab yet. Help says how to make the form." |
| L2.2 | On a phone, answer three times: Money out 500 Cash with the client's number and a photo; Money out 700 for a client that does not exist; Money in 900 | Three rows in Site. No balance changes |
| L2.3 | Press Add site payments | "3 left", the first answer filled in, the client chosen, and a link that opens the photo |
| L2.4 | Press Save | "Saved in Entries row ...", the second answer appears. Site says `Added, Entries row ...`, and the description in Entries has a note with the link |
| L2.5 | Look at the second, press Save at once | Client says Choose, the message names what was typed, and it is not saved. Choose the client or None, Save |
| L2.6 | Press Skip | "Skipped. No answer is left to add." Site says `Skipped`, and Cash has not changed for it |
| L2.7 | Delete the first answer's row in Entries, clear its Status, open the box in two browsers, press Save in one, then in the other | One new row. The second says it was already added |

## M2. Bank check

Start: a copy with the script and a few rows in Current, one of them on 5-Dec-2026 for 500 out.

| Step | Do | Expect |
|---|---|---|
| M2.1 | On Bank check press Check the statement with B3 empty | "Choose Current or Savings in B3 first." |
| M2.2 | Choose Current. Paste from row 6: 05/12/2026, anything, 500, blank; the same line again; 31/02/2026, anything, 5, blank | "Found: 05-Dec-2026 ...", "Not in the sheet", "Cannot read this line." |
| M2.3 | Type a deposit of an amount the sheet has, three days later than its row, as `1,50,000.00` | "Found, but the date is 3 days away" |
| M2.4 | Look at G to J | The rows of Current between the first and last date that no line matched, and no opening line |
| M2.5 | Delete the lines from row 7 down, press again | Only one result, and the list on the right is new. No balance and no other tab has changed |

## N. Monthly limits

Start: a fresh copy with Home, and a client. "This month" is the month of the test.

| Step | Do | Expect |
|---|---|---|
| N1 | Categories: Monthly limit 1000 beside Fuel and 500 beside Site food | Both Check OK |
| N2 | Entries, dated today, from Current: Fuel 1300, Site food 1700 | Monthly: Over by 300.00 and 1,200.00, red. Home: "Over this month's limit: Site food by 1,200.00, Fuel by 300.00" |
| N3 | Choose last month on Monthly | Home still says the same |
| N4 | Type `ten` as the limit of Fuel | Its Check turns orange and says there is no limit until it is a plain number. Fuel is no longer over, and every other figure stays |
