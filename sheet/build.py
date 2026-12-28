"""Builds the sheet-only version of Tally as an .xlsx file to upload to Google Sheets.

    python sheet/build.py tally.xlsx               the clean master
    python sheet/build.py test.xlsx cases.json 0   the same with made-up rows and a Test tab (see cases.mjs)
    python sheet/build.py finish 1000 Entries=123  the changes to send after uploading, given each tab's id

Needs openpyxl. docs/sheet.md says what to do after uploading. The formulas only work in Google Sheets.
"""
import datetime
import json
import sys
from openpyxl import Workbook
from openpyxl.chart import BarChart, Reference
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter as letter
from openpyxl.worksheet.datavalidation import DataValidation

ROWS = 5000
ACCOUNTS = ['Current', 'Savings', 'Cash']
GROUPS = {
    'Client receipt': ['Design fee', 'Execution fee', 'Project payment'],
    'Firm income': ['Other income'],
    'Labour': ['Carpenter', 'Painter', 'Electrician', 'False ceiling', 'Tiling', 'Civil and demolition',
               'Other labour', 'Transport', 'Hamali'],
    'Materials': ['Plywood', 'Laminate', 'Hardware', 'Electrical material', 'Paint', 'Tiles', 'Glass', 'Other material'],
    'Company': ['Fuel', 'Vehicle and Fastag', 'Office', 'Phone and internet', 'Software', 'Maintenance',
                'Registration', 'Site food', 'Miscellaneous'],
    'Personal': ['Owner drawings', 'Food and party', 'Personal travel', 'Medical', 'Other personal'],
}
# Which cells a type needs (r required, o optional, n must be blank), then what it adds to or takes from:
# Account, To account, client's funds, funds of Whose money, firm's funds, debt, received, spent.
NEEDS = ['Account', 'Project', 'Category', 'To account', 'Whose money']
EFFECTS = ['Account +/-', 'To account +/-', 'Client +/-', 'Whose money +/-', 'Firm +/-', 'Debt +/-', 'Received +/-', 'Spent +/-']
TYPES = {
    'Money in':            ('rornn', 1, 0, 1, 0, 0, 0, 1, 0),
    'Expense':             ('rorno', -1, 0, 0, -1, 0, 1, 0, 1),
    'Withdraw and pay':    ('rorno', -1, 0, 0, -1, 0, 1, 0, 1),
    'Transfer':            ('rnnrn', -1, 1, 0, 0, 0, 0, 0, 0),
    'Fee or margin taken': ('ornon', -1, 1, -1, 0, 1, 0, 0, 0),
    'Vendor refund':       ('rorno', 1, 0, 0, 1, 0, -1, 0, -1),
    'Client refund':       ('rrnnn', -1, 0, -1, 0, 0, 0, -1, 0),
    'Lend':                ('nonnr', 0, 0, 1, -1, 0, 1, 0, 0),
    'Repay':               ('nonnr', 0, 0, -1, 1, 0, -1, 0, 0),
    'Opening':             ('ronnn', 1, 0, 1, 0, 0, 0, 0, 0),
    'Opening loan':        ('nonnr', 0, 0, 0, 0, 0, 1, 0, 0),
}
ENTRY = ['Date', 'Type', 'Amount', 'Account', 'Project', 'Category', 'Whose money', 'To account', 'Paid to', 'Note',
         'Client name', 'Check', 'ID', 'Deleted', 'Changed by', 'Changed at']
PROJECT = ['Number', 'Client name', 'Status', 'Design quote', 'Execution quote', 'Project quote', 'Received before',
           'Spent before', 'Check']

INK, COVER, LINE, SOFT, TYPED = '1F2348', '262B5C', 'D3D6E5', '585D7D', 'FFF9E8'
DAY, MONTH = 'dd-mmm-yyyy', 'mmm yyyy'
# shortcut: only amounts above zero get lakh commas, a format allows two conditions; set File > Settings > Locale to India for the rest
MONEY = r'[>=10000000]##\,##\,##\,##0.00;[>=100000]##\,##\,##0.00;#,##0.00'
thin = Side(style='thin', color=LINE)


def choose(*steps, last):
    """IF(a,x,IF(b,y,...last))"""
    return ''.join(f'IF({test},{value},' for test, value in steps) + last + ')' * len(steps)


def column(heading, value, skip):
    """One formula in row 1 for a whole column, so new, moved and deleted rows never need a formula of their own."""
    return f'=ARRAYFORMULA(IF(ROW({skip})=1,"{heading}",{value}))'


def bad_amount(c):
    return f'IF({c}="",FALSE,IF(ISNUMBER({c}),({c}<0)+(ABS({c}-ROUND({c},2))>0.00001)>0,TRUE))'


def build(case=None):
    wb = Workbook()
    tabs = {name: wb.create_sheet(name) for name in
            ['Entries', 'Projects', 'Categories', 'Real balances', 'Summary', 'Project profit', 'Borrowing', 'Monthly',
             'Help', 'Workings', 'Lists']}
    del wb['Sheet']

    # ---- Lists: the type table and the fixed choices
    ws = tabs['Lists']
    ws.append(['Type'] + [f'{n} needed' for n in NEEDS] + EFFECTS + ['Accounts', 'Groups', 'Status'])
    for i, (name, (needs, *effects)) in enumerate(TYPES.items()):
        ws.append([name, *needs, *effects])
    for col, items in ((15, ACCOUNTS), (16, GROUPS), (17, ['Active', 'Closed'])):
        for r, item in enumerate(items, 2):
            ws.cell(r, col, item)
    n = len(TYPES) + 1

    w = lambda name: f'Workings!${W[name]}:${W[name]}'

    def of_type(i):
        c = letter(i)
        return f'XLOOKUP({w("Type")},Lists!$A$2:$A${n},Lists!${c}$2:${c}${n},"")'
    is_account = lambda c: f'ISNUMBER(XMATCH(TRIM({c}),Lists!$O$2:$O$4))'

    # ---- Workings: one column per step, each row beside the entry in the same row
    W = {}

    def step(name, formula):
        W[name] = letter(len(W) + 1)
        tabs['Workings'][f'{W[name]}1'] = formula

    def per_entry(name, value):
        # Workings may be longer than Entries once a row is deleted; the blank in $A stops the step there.
        step(name, column(name, f'IF($A:$A=0,,{value})', '$A:$A'))

    typed_cells = '&'.join(f'Entries!{c}:{c}' for c in 'ABCDEFGHIJ')
    step('Filled', column('Filled', f'IF(LEN(TRIM({typed_cells}))=0,0,1)', 'Entries!A:A'))
    for c, name in zip('BDEFGH', ('Type', 'From', 'Project', 'Category', 'Money of', 'To')):
        per_entry(name, f'TRIM(Entries!{c}:{c}&"")')
    per_entry('Date', 'Entries!A:A')
    per_entry('Typed amount', 'Entries!C:C')
    text = lambda c: w(dict(B='Type', D='From', E='Project', F='Category', G='Money of', H='To')[c])
    for i, need in enumerate(NEEDS):
        per_entry(f'Needs {need}', of_type(i + 2))
    per_entry('Client', f'IF({text("E")}="","Firm","#"&{text("E")})')
    per_entry('Whose', f'IF({text("G")}="",{w("Client")},IF({text("G")}="Firm","Firm","#"&{text("G")}))')
    per_entry('Same', f'TEXT({w("Date")},"0")&"|"&TEXT({w("Typed amount")},"0.00")&"|"&{text("E")}&"|"&{text("D")}')
    # lists of the projects, categories and months that may be used
    ok_project, ok_category = 'Projects!$I:$I="OK"', 'Categories!$D:$D="OK"'
    pick = lambda heading, what, test: f'={{"{heading}";IFERROR(FILTER({what},{test}),"")}}'
    step('Project list', pick('Project list', 'Projects!$A:$A', ok_project))
    step('Party list', '={"Party list";"Firm";IFERROR(FILTER(Projects!$A:$A,' + ok_project + '),"")}')
    step('Party', f'=ARRAYFORMULA(IF(ROW({w("Party list")})=1,"Party",IF({w("Party list")}="",,'
         f'IF(ROW({w("Party list")})=2,"Firm","#"&TRIM({w("Party list")}&"")))))')
    step('Party name', '={"Party name";"Firm";IFERROR(FILTER(TRIM(Projects!$A:$A&" "&Projects!$B:$B),' + ok_project + '),"")}')
    step('Party client', '={"Party client";"";IFERROR(FILTER(Projects!$B:$B&"",' + ok_project + '),"")}')
    step('Party status', '={"Party status";"";IFERROR(FILTER(TRIM(Projects!$C:$C&""),' + ok_project + '),"")}')
    step('Category list', pick('Category list', 'TRIM(Categories!$A:$A)', ok_category))
    step('Category group', pick('Category group', 'TRIM(Categories!$B:$B)', ok_category))
    per_entry('Client known', f'IF({w("Client")}="Firm",TRUE,ISNUMBER(XMATCH({w("Client")},{w("Party")})))')
    per_entry('Whose known', f'IF({w("Whose")}="Firm",TRUE,ISNUMBER(XMATCH({w("Whose")},{w("Party")})))')
    per_entry('Group', f'IF({text("F")}="","",XLOOKUP({text("F")},{w("Category list")},{w("Category group")},""))')
    # ---- the Check column
    need = lambda name, x: f'({w("Needs " + name)}="{x}")'
    t = {c: text(c) for c in 'BDEFGH'}
    group, client, whose = w('Group'), w('Client'), w('Whose')
    spending = f'({t["B"]}<>"Money in")'
    labour = f'(({group}="Labour")+({group}="Materials"))'
    fits = (f'IF({t["B"]}="Money in",{group}=IF({client}="Firm","Firm income","Client receipt"),'
            f'IF({client}="Firm",({group}="Company")+({group}="Personal"),{labour}+({group}="Company"))>0)')
    d, amt = w('Date'), w('Typed amount')
    per_entry('Cells to fix', choose(
        (f'{t["B"]}=""', '"Choose a type."'),
        (f'{w("Needs Account")}=""', '"Choose a type from the list."'),
        (f'{d}=""', '"Enter the date."'),
        (f'ISNUMBER({d})=FALSE', '"Enter a real date, such as 5-Dec-2026."'),
        (f'({d}<36526)+({d}>=100000)+({d}<>INT({d}))', '"Enter a real date, such as 5-Dec-2026."'),
        (f'{amt}=""', '"Enter the amount."'),
        (f'ISNUMBER({amt})=FALSE', '"Type the amount as a plain number."'),
        (f'{amt}<=0', '"Enter an amount above zero."'),
        (f'ABS({amt}-ROUND({amt},2))>0.00001', '"Use at most two decimals."'),
        (f'{need("Account", "r")}*({t["D"]}="")', '"Choose an account."'),
        (f'{need("Account", "n")}*({t["D"]}<>"")', '"Leave Account blank for this type."'),
        (f'({t["D"]}<>"")*NOT({is_account(t["D"])})', '"Choose Current, Savings or Cash."'),
        (f'{need("To account", "r")}*({t["H"]}="")', '"Choose the account the money goes to."'),
        (f'{need("To account", "n")}*({t["H"]}<>"")', '"Leave To account blank for this type."'),
        (f'({t["H"]}<>"")*NOT({is_account(t["H"])})', '"Choose Current, Savings or Cash in To account."'),
        (f'({t["B"]}="Fee or margin taken")*(({t["D"]}="")<>({t["H"]}=""))', '"Fill in both accounts or leave both blank."'),
        (f'({t["D"]}<>"")*({t["D"]}={t["H"]})', '"Choose two different accounts."'),
        (f'({t["B"]}="Withdraw and pay")*({t["D"]}="Cash")', '"Withdraw from a bank account. For cash, use Expense."'),
        last='""'))
    per_entry('Choices to fix', choose(
        (f'{need("Project", "r")}*({t["E"]}="")', '"Choose a project."'),
        (f'{need("Project", "n")}*({t["E"]}<>"")', '"Leave Project blank for this type."'),
        (f'NOT({w("Client known")})', '"Choose a project that is in the Projects tab and OK there."'),
        (f'{need("Whose money", "r")}*({t["G"]}="")', '"Choose whose money it is."'),
        (f'{need("Whose money", "n")}*({t["G"]}<>"")', '"Leave Whose money blank for this type."'),
        (f'NOT({w("Whose known")})', '"In Whose money, choose Firm or a project that is OK in the Projects tab."'),
        (f'{need("Whose money", "r")}*({client}={whose})', '"Project and Whose money must be different."'),
        (f'{need("Category", "r")}*({t["F"]}="")', '"Choose a category."'),
        (f'{need("Category", "n")}*({t["F"]}<>"")', '"Leave Category blank for this type."'),
        (f'{need("Category", "r")}*({group}="")', '"Choose a category that is in the Categories tab and OK there."'),
        (f'{need("Category", "r")}*({client}="Firm")*(1-{spending})*({group}="Client receipt")', '"Choose a project for a client receipt."'),
        (f'{need("Category", "r")}*({client}="Firm")*{spending}*{labour}', '"Choose a project for labour and material costs."'),
        (f'{need("Category", "r")}*NOT({fits})', '"This category does not fit this type and project."'),
        last='""'))
    # not COUNTIF: the upload cuts a column of COUNTIFs down to one cell
    per_entry('Times entered', f'SUMIF({w("Same")},{w("Same")},{w("Filled")})')
    per_entry('Check', choose(
        (f'{w("Cells to fix")}<>""', w('Cells to fix')),
        (f'{w("Choices to fix")}<>""', w('Choices to fix')),
        (f'{w("Times entered")}>1', '"OK, but looks like a duplicate."'),
        last='"OK"'))
    per_entry('OK', f'IF(LEFT({w("Check")},2)="OK",1,0)')
    # what each good entry does
    per_entry('Amount', f'IF({w("OK")}=1,ROUND({w("Typed amount")},2),0)')
    a = w('Amount')
    signed = lambda effect: f'IF({w("OK")}=1,{a}*{of_type(7 + EFFECTS.index(effect))},0)'
    for name in ('Account', 'To account', 'Client', 'Whose money', 'Firm', 'Debt', 'Received', 'Spent'):
        per_entry(f'{name} change', signed(f'{name} +/-'))
    for acc in ACCOUNTS:
        per_entry(acc, f'IF({text("D")}="{acc}",{w("Account change")},0)+IF({text("H")}="{acc}",{w("To account change")},0)')
    per_entry('Goes to', f'IF(({text("B")}="Money in")*(({text("F")}="Design fee")+({text("F")}="Execution fee")),"Firm",{w("Client")})')
    per_entry('Pair', f'IF(({w("Debt change")}=0)+({w("Client")}={w("Whose")}),"",'
              f'IF({w("Client")}<{w("Whose")},UPPER({w("Client")}&"|"&{w("Whose")}),UPPER({w("Whose")}&"|"&{w("Client")})))')  # UNIQUE minds case, SUMIF does not
    per_entry('Pair change', f'IF({w("Client")}<{w("Whose")},1,-1)*{w("Debt change")}')
    per_entry('Month', f'IF({w("OK")}=1,{w("Date")}-DAY({w("Date")})+1,"")')
    per_entry('Kind', f'IF({w("Spent change")}=0,"",IF({w("Client")}="Firm",{w("Group")},"Projects"))')
    per_entry('Project part', f'IF({w("Spent change")}=0,"",{w("Client")}&"|"&{w("Group")})')
    # totals that several tabs need
    step('Funds', f'=ARRAYFORMULA(IF(ROW({w("Party")})=1,"Funds",IF({w("Party")}="",,ROUND('
         f'SUMIF({w("Goes to")},{w("Party")},{w("Client change")})+SUMIF({w("Whose")},{w("Party")},{w("Whose money change")})'
         f'+IF({w("Party")}="Firm",SUM({w("Firm change")}),0),2))))')
    step('Pairs', f'={{"Pairs";IFERROR(UNIQUE(FILTER({w("Pair")},{w("Pair")}<>"",ROW({w("Pair")})>1)),"")}}')
    per_pair = lambda name, value: step(name, column(name, f'IF({w("Pairs")}="",,{value})', w('Pairs')))
    per_pair('Pair total', f'ROUND(SUMIF({w("Pair")},{w("Pairs")},{w("Pair change")}),2)')
    first, second = (f'REGEXEXTRACT({w("Pairs")},"{x}")' for x in ('^([^|]*)', '([^|]*)$'))
    per_pair('Owes', f'IF({w("Pair total")}>0,{first},{second})')
    per_pair('Owed', f'IF({w("Pair total")}>0,{second},{first})')
    per_pair('Counts', f'IF({w("Pair total")}=0,0,IF(({w("Owed")}="Firm")*(XLOOKUP({w("Owes")},{w("Party")},{w("Party status")},"")="Closed"),0,1))')
    step('Months', f'={{"Months";SORT(UNIQUE({{TODAY()-DAY(TODAY())+1;IFERROR(FILTER({w("Month")},ISNUMBER({w("Month")})),TODAY()-DAY(TODAY())+1)}}),1,FALSE)}}')
    for c in (W['Month'], W['Months']):
        for r in range(2, ROWS + 2 if c == W['Month'] else 200):
            tabs['Workings'][f'{c}{r}'].number_format = MONTH

    # ---- Entries
    ws = tabs['Entries']
    ws.append(ENTRY)
    # cut to the length of this tab, in case Workings is longer
    own = lambda formula: f'=ARRAY_CONSTRAIN({formula[1:]},ROWS(A:A),1)'
    ws['K1'] = own(column('Client name', f'IF({text("E")}="",,XLOOKUP({w("Client")},{w("Party")},{w("Party client")},""))', w('Filled')))
    ws['L1'] = own(column('Check', w('Check'), w('Filled')))
    # ---- Projects, Categories, Real balances
    ws = tabs['Projects']
    ws.append(PROJECT)
    num = 'TRIM(A:A&"")'
    ws['I1'] = column('Check', f'IF(LEN(TRIM({"&".join(f"{c}:{c}" for c in "ABCDEFGH")}))=0,,' + choose(
        (f'{num}=""', '"Enter a project number."'),
        (f'{num}="Firm"', '"A project cannot be called Firm."'),
        (f'REGEXMATCH({num},"[*?~|]")', '"Use only letters and digits in the number."'),
        (f'XMATCH({num},{num})<>ROW(A:A)', '"This number is already used above."'),
        ('(TRIM(C:C)<>"")*(TRIM(C:C)<>"Active")*(TRIM(C:C)<>"Closed")', '"Status must be Active or Closed."'),
        ('+'.join(f'IF({bad_amount(f"{c}:{c}")},1,0)' for c in 'DEFGH') + '>0', '"Type each amount as a plain number, not below zero."'),
        last='"OK"') + ')', 'A:A')
    ws = tabs['Categories']
    ws.append(['Name', 'Group', 'Archived', 'Check'])
    for g, names in GROUPS.items():
        for name in names:
            ws.append([name, g])
    receipts = '+'.join(f'(TRIM(A:A)="{x}")' for x in GROUPS['Client receipt'])
    ws['D1'] = column('Check', 'IF(LEN(TRIM(A:A&B:B))=0,,' + choose(
        ('TRIM(A:A)=""', '"Enter a name."'),
        ('REGEXMATCH(A:A&"","[*?~|]")', '"Use only letters, digits and spaces in the name."'),
        ('XMATCH(TRIM(A:A),TRIM(A:A))<>ROW(A:A)', '"This name is already used above."'),
        ('ISNA(XMATCH(TRIM(B:B),Lists!$P$2:$P$7))', '"Choose a group from the list."'),
        (f'(TRIM(B:B)="Client receipt")*(({receipts})=0)', '"Client receipts can only be Design fee, Execution fee or Project payment."'),
        last='"OK"') + ')', 'A:A')
    ws = tabs['Real balances']
    ws.append(['Account', 'Real balance', 'Date typed', 'Check'])
    for acc in ACCOUNTS:
        ws.append([acc])
    ws['D1'] = column('Check', 'IF(B:B&C:C="",,' + choose(
        (f'NOT({is_account("A:A")})', '"Choose Current, Savings or Cash."'),
        ('XMATCH(TRIM(A:A),TRIM(A:A))<>ROW(A:A)', '"This account is already used above."'),
        ('NOT(ISNUMBER(B:B))', '"Type the balance as a plain number."'),
        ('NOT(ISNUMBER(C:C))', '"Enter the date you checked it."'),
        last='"OK"') + ')', 'A:A')

    # ---- Summary
    ws = tabs['Summary']
    bad = {'Entries': f'(SUM({w("Filled")})-SUM({w("OK")}))'}
    for name, c in (('Projects', 'I'), ('Categories', 'D'), ('Real balances', 'D')):
        bad[name] = f"(COUNTIF('{name}'!{c}:{c},\"?*\")-1-COUNTIF('{name}'!{c}:{c},\"OK\"))"
    ws['A1'] = 'Summary'
    checks = ('Entries!K1', 'Entries!L1', 'Projects!I1', 'Categories!D1', "'Real balances'!D1")
    pasted = '+'.join(f'ISERROR({c})' for c in checks)
    ws['A2'] = (f'=IF({pasted}>0,"Totals are wrong: something was typed or pasted over a Check or Client name column. Clear those cells below the heading.",'
                'IF(SUM(B5:B8)=0,"Every row is OK.",SUM(B5:B8)&" rows need fixing and are left out of the totals. Look for the red rows."))')
    ws['A4'], ws['B4'] = 'Tab', 'Rows to fix'
    for r, (name, f) in enumerate(bad.items(), 5):
        ws[f'A{r}'], ws[f'B{r}'] = name, '=' + f
    for c, h in enumerate(['Account', 'Balance', 'Real balance', 'Checked on', 'Balance that day', 'Gap', 'What the gap means'], 1):
        ws.cell(10, c, h)
    for r, acc in enumerate(ACCOUNTS, 11):
        real = lambda c: f'IFERROR(FILTER(\'Real balances\'!{c}:{c},TRIM(\'Real balances\'!A:A)=A{r},\'Real balances\'!D:D="OK"),"")'
        ws[f'A{r}'] = acc
        ws[f'B{r}'] = f'=ROUND(SUM({w(acc)}),2)'
        ws[f'C{r}'], ws[f'D{r}'] = '=' + real('B'), '=' + real('C')
        ws[f'E{r}'] = f'=IF(D{r}="","",ROUND(SUMIFS({w(acc)},{w("Date")},"<="&D{r}),2))'
        ws[f'F{r}'] = f'=IF(D{r}="","",ROUND(E{r}-C{r},2))'
        ws[f'G{r}'] = (f'=IF(D{r}="","Type the real balance in the Real balances tab.",IF(F{r}=0,"Matches.",'
                       f'IF(F{r}>0,"The sheet shows more. A payment out may be missing.","The sheet shows less. Money in may be missing.")))')
    ws['A14'], ws['B14'] = 'All accounts', '=SUM(B11:B13)'
    ws['A15'], ws['B15'] = 'Total of the table below', '=SUM(B19:B1000)'
    ws['A16'], ws['B16'] = 'Difference (must be 0)', '=ROUND(B14-B15,2)'
    ws['A18'], ws['B18'], ws['C18'] = 'Whose money it is', 'Amount', 'Note'
    pn, fu = W['Party name'], W['Funds']
    ws['A19'] = f'=FILTER({{Workings!{pn}2:{pn}1000,Workings!{fu}2:{fu}1000}},Workings!{pn}2:{pn}1000<>"")'
    ws['C19'] = '=ARRAYFORMULA(IF(A19:A1000="",,IF(B19:B1000<0,"Has used more than it had. Record whose money was used.","")))'

    # ---- Project profit
    ws = tabs['Project profit']
    heads = ['Project', 'Client', 'Status', 'Quoted', 'Received', 'Still to come', 'Labour', 'Materials', 'Other', 'Total spent',
             'Profit so far', 'Expected profit', 'Funds left', 'Margin to take', 'Loss']
    ws['A1'], ws['A2'] = 'Project profit', '=Summary!A2'
    ws['A3'] = 'Expected profit is the quote minus what is spent so far. It falls as more is spent.'
    for c, h in enumerate(heads, 1):
        ws.cell(5, c, h)
    get = lambda what: f'=IFERROR(FILTER({what},{ok_project}))'
    number = lambda *cs: 'IFERROR(' + '+'.join(f'Projects!{c}:{c}' for c in cs) + ',0)'
    each = lambda value: f'=ARRAYFORMULA(IF(A6:A1000="",,ROUND({value},2)))'
    key = '"#"&TRIM(A6:A1000&"")'
    part = lambda g: f'SUMIF({w("Project part")},{key}&"|{g}",{w("Spent change")})'
    # before and after: amounts typed for work done before the sheet was started
    before = lambda c: f'SUMIF(ARRAYFORMULA("#"&TRIM(Projects!A:A&"")),{key},Projects!{c}:{c})'
    for c, f in zip('ABCDEFGHIJKLMNO', [
        get('Projects!A:A'), get('Projects!B:B'), get('IF(TRIM(Projects!C:C)="","Active",TRIM(Projects!C:C))'), get(number('D', 'E', 'F')),
        each(f'XLOOKUP({key},"#"&TRIM(Projects!A:A&""),Projects!G:G,0)+SUMIF({w("Client")},{key},{w("Received change")})'),
        each('D6:D1000-E6:E1000'), each(part('Labour')), each(part('Materials')), each('J6:J1000-G6:G1000-H6:H1000'),
        each(f'XLOOKUP({key},"#"&TRIM(Projects!A:A&""),Projects!H:H,0)+SUMIF({w("Client")},{key},{w("Spent change")})'),
        each('E6:E1000-J6:J1000'), each('D6:D1000-J6:J1000'), each(f'XLOOKUP({key},{w("Party")},{w("Funds")},0)'),
        each('IF((C6:C1000="Closed")*(M6:M1000>0),M6:M1000,0)'), each('IF((C6:C1000="Closed")*(K6:K1000<0),-K6:K1000,0)')]):
        ws[f'{c}6'] = f

    # ---- Borrowing
    ws = tabs['Borrowing']
    ws['A1'], ws['A2'] = 'Borrowing', '=Summary!A2'
    ws['A3'] = 'Money a closed project owes the firm is not listed. It shows as a loss in Project profit.'
    ws.cell(5, 1, 'Who owes'), ws.cell(5, 2, 'Who is owed'), ws.cell(5, 3, 'Amount')
    name_of = lambda x: f'XLOOKUP({w(x)},{w("Party")},{w("Party name")},"")'
    ws['A6'] = (f'=ARRAYFORMULA(IFERROR(SORT(FILTER({{{name_of("Owes")},{name_of("Owed")},ABS(IF(ISNUMBER({w("Pair total")}),{w("Pair total")},0))}},'
                f'{w("Counts")}=1),3,FALSE),"Nobody owes anyone."))')

    # ---- Monthly
    ws = tabs['Monthly']
    ws['A1'], ws['A2'] = 'Monthly', '=Summary!A2'
    ws['A4'], ws['C4'] = 'Month', 'Choose a month. Blank means this month.'
    ws['A5'], ws['B5'] = 'Showing', '=IF(B4="",TODAY()-DAY(TODAY())+1,B4-DAY(B4)+1)'
    kinds = ['Projects', 'Company', 'Personal']
    for c, h in enumerate(['Month', 'Money in', 'Money out', *kinds], 1):
        ws.cell(7, c, h)
    for r in range(8, 20):
        ws[f'A{r}'] = f'=EDATE($B$5,{r - 19})'
        ws[f'B{r}'] = f'=ROUND(SUMIFS({w("Received change")},{w("Month")},$A{r}),2)'
        ws[f'C{r}'] = f'=ROUND(SUMIFS({w("Spent change")},{w("Month")},$A{r}),2)'
        for c in 'DEF':
            ws[f'{c}{r}'] = f'=ROUND(SUMIFS({w("Spent change")},{w("Month")},$A{r},{w("Kind")},{c}$7),2)'
    ws['A21'], ws['B21'], ws['C21'] = 'Category', 'Group', 'Spent in the month'
    cat, grp = w('Category list'), w('Category group')
    step('Category month', f'=ARRAYFORMULA(IF(ROW({cat})=1,"Category month",IF({cat}="",0,ROUND('
         f'SUMIF(IF({w("Month")}=Monthly!$B$5,{text("F")},""),{cat},{w("Spent change")}),2))))')
    ws['A22'] = f'=IFERROR(FILTER({{{cat},{grp},{w("Category month")}}},ISNUMBER({w("Category month")}),{w("Category month")}<>0),"Nothing was spent in this month.")'

    help_tab(tabs['Help'])
    style(tabs, W)
    if case:
        fill(tabs, case)
        test_tab(wb.create_sheet('Test', 0), case, w)
    return wb


def help_tab(ws):
    ws.append(['How to use this sheet'])
    for line in ['Type only in the first four tabs: Entries, Projects, Categories and Real balances. The other tabs fill themselves in.',
                 'Enter each payment once, as one row in Entries. Leave no field out that the Check column asks for.',
                 'Check says OK or what to fix. A red row is left out of every total until it is fixed.',
                 "Leave Whose money blank when a client's own money pays for that client's work, or the firm's money pays for the firm.",
                 'To remove a payment, delete its row. File > Version history brings back a row deleted by mistake.',
                 'To copy a payment, copy only the cells from Date to Note. Pasting over Client name or Check stops the checks.',
                 'The Workings and Lists tabs hold the calculation steps and are hidden. View > Hidden sheets shows them.']:
        ws.append([line])
    ws.append([])
    ws.append(['Starting out'])
    for line in ['1. Projects: add each project with its quotes. For work already under way, fill in Received before and Spent before.',
                 '2. Categories: check the list. Keep the names Design fee, Execution fee and Project payment as they are.',
                 '3. Entries: add an Opening row for the money in each account today, one row for each owner of that money. Leave Project blank for the firm.',
                 '4. Entries: add an Opening loan row for each debt that already exists.',
                 '5. Summary: compare each balance with the bank and the cash box.']:
        ws.append([line])
    ws.append([])
    ws.append(['Which type to choose', 'Use it when', 'Fill in', 'Made-up example'])
    for row in [
        ('Money in', 'A client or anyone else pays you', 'Account, Category. Project for a client.', '1,00,000 into Current from project 1, Project payment'),
        ('Expense', 'You pay from a bank account or from cash', 'Account, Category. Project if it is for a client. Whose money if it belongs to someone else.', "12,000 from Current for project 1, Carpenter, using project 2's money"),
        ('Withdraw and pay', 'You take cash out of the bank and hand it to a vendor', 'The same as Expense. Account is the bank account.', '8,000 from Savings for project 1, Painter'),
        ('Transfer', 'You move your money between accounts', 'Account, To account', '20,000 from Current to Savings'),
        ('Fee or margin taken', "The firm takes its share out of a client's money", 'Project. Both accounts if the money moves, otherwise leave both blank.', '25,000 from project 1, Current to Savings'),
        ('Vendor refund', 'A vendor gives money back', 'The same as the expense it belongs to', '500 back into Current for project 1, Plywood'),
        ('Client refund', 'You give money back to a client', 'Account, Project', '5,000 from Current to project 2'),
        ('Lend', "One side's money covers another side, without a payment", 'Project is who receives it, blank for the firm. Whose money is who gives it.', '10,000 to project 1 from Firm'),
        ('Repay', 'A debt is paid back between projects or the firm', 'Project is who pays back, blank for the firm. Whose money is who gets it.', '12,000 from project 1 to project 2'),
        ('Opening', 'Money you already have on the first day', 'Account. Project if it belongs to a client.', '50,000 in Current for project 1'),
        ('Opening loan', 'A debt that already exists on the first day', 'Project is who owes, blank for the firm. Whose money is who is owed.', '7,000 owed by project 3 to project 2')]:
        ws.append(row)


def style(tabs, W):
    head = dict(font=Font(name='Arial', size=10, bold=True, color='FFFFFF'), fill=PatternFill('solid', fgColor=COVER),
                alignment=Alignment(vertical='center', wrap_text=True))
    plain, soft = Font(name='Arial', size=10, color=INK), Font(name='Arial', size=10, color=SOFT)

    def header(ws, row, first=1, last=None):
        ws.row_dimensions[row].height = 32
        for c in range(first, (last or ws.max_column) + 1):
            for k, v in head.items():
                setattr(ws.cell(row, c), k, v)

    def widths(ws, *sizes):
        for i, size in enumerate(sizes, 1):
            ws.column_dimensions[letter(i)].width = size

    def body(ws, rows, columns, formats={}, typed=()):
        for r in rows:
            for c in range(1, columns + 1):
                cell = ws.cell(r, c)
                cell.font, cell.border = plain, Border(bottom=thin)
                if c in typed:
                    cell.fill = PatternFill('solid', fgColor=TYPED)
                if c in formats:
                    cell.number_format = formats[c]

    def pick(ws, cells, source, message):
        rule = DataValidation(type='list', formula1=source, allow_blank=True, showErrorMessage=True, error=message)
        rule.add(cells)
        ws.add_data_validation(rule)
    red, amber = PatternFill('solid', bgColor='F9D6D3'), PatternFill('solid', bgColor='FFE9B0')
    last = ROWS + 1

    def mark(ws, cells, check):
        ws.conditional_formatting.add(cells, FormulaRule(formula=[f'AND(${check}2<>"",LEFT(${check}2,2)<>"OK")'], fill=red))
        ws.conditional_formatting.add(cells, FormulaRule(formula=[f'AND(LEFT(${check}2,2)="OK",LEN(${check}2)>2)'], fill=amber))

    ws = tabs['Entries']
    body(ws, range(2, last + 1), 12, {1: DAY, 3: MONEY}, range(1, 11))
    widths(ws, 13, 23, 14, 11, 10, 20, 13, 12, 18, 24, 20, 44, 10, 10, 12, 12)
    for c in 'MNOP':
        ws.column_dimensions[c].hidden = True
    pick(ws, f'B2:B{last}', f'Lists!$A$2:$A${len(TYPES) + 1}', 'Choose a type from the list.')
    pick(ws, f'D2:D{last}', 'Lists!$O$2:$O$4', 'Choose Current, Savings or Cash.')
    pick(ws, f'H2:H{last}', 'Lists!$O$2:$O$4', 'Choose Current, Savings or Cash.')
    pick(ws, f'E2:E{last}', f'Workings!${W["Project list"]}$2:${W["Project list"]}$1000', 'Add the project in the Projects tab first.')
    pick(ws, f'G2:G{last}', f'Workings!${W["Party list"]}$2:${W["Party list"]}$1000', 'Choose Firm or a project.')
    pick(ws, f'F2:F{last}', f'Workings!${W["Category list"]}$2:${W["Category list"]}$1000', 'Add the category in the Categories tab first.')
    mark(ws, f'A2:L{last}', 'L')
    header(ws, 1, last=16)
    ws.freeze_panes = 'A2'

    ws = tabs['Projects']
    body(ws, range(2, 201), 9, {c: MONEY for c in range(4, 9)}, range(1, 9))
    widths(ws, 10, 26, 11, 15, 15, 15, 16, 15, 44)
    pick(ws, 'C2:C200', 'Lists!$Q$2:$Q$3', 'Choose Active or Closed.')
    mark(ws, 'A2:I200', 'I')
    header(ws, 1)
    ws.freeze_panes = 'B2'

    ws = tabs['Categories']
    body(ws, range(2, 201), 4, {}, (1, 2))
    widths(ws, 26, 18, 10, 60)
    ws.column_dimensions['C'].hidden = True
    pick(ws, 'B2:B200', 'Lists!$P$2:$P$7', 'Choose a group from the list.')
    mark(ws, 'A2:D200', 'D')
    header(ws, 1)
    ws.freeze_panes = 'A2'

    ws = tabs['Real balances']
    body(ws, range(2, 5), 4, {2: MONEY, 3: DAY}, (2, 3))
    widths(ws, 14, 18, 16, 44)
    mark(ws, 'A2:D4', 'D')
    header(ws, 1)

    def report(ws, *sizes):
        widths(ws, *sizes)
        ws.sheet_view.showGridLines = False
        ws['A1'].font = Font(name='Arial', size=16, bold=True, color=INK)
        ws['A2'].font = ws['A3'].font = soft
        ws.conditional_formatting.add('A2:C2', FormulaRule(formula=['LEFT($A$2,5)<>"Every"'], fill=red))
        ws.row_dimensions[1].height = 28

    ws = tabs['Summary']
    report(ws, 28, 18, 18, 15, 18, 15, 52)
    body(ws, range(5, 9), 2)
    body(ws, range(11, 17), 7, {2: MONEY, 3: MONEY, 4: DAY, 5: MONEY, 6: MONEY})
    body(ws, range(19, 201), 3, {2: MONEY})
    for r in (14, 16):
        ws[f'A{r}'].font = ws[f'B{r}'].font = Font(name='Arial', size=10, bold=True, color=INK)
    ws.conditional_formatting.add('A16:B16', FormulaRule(formula=['$B$16<>0'], fill=red))
    ws.conditional_formatting.add('A19:C200', FormulaRule(formula=['AND(ISNUMBER($B19),$B19<0)'], fill=red))
    header(ws, 4, last=2), header(ws, 10, last=7), header(ws, 18, last=3)

    ws = tabs['Project profit']
    report(ws, 10, 24, 10, *[15] * 12)
    body(ws, range(6, 201), 15, {c: MONEY for c in range(4, 16)})
    header(ws, 5)
    ws.freeze_panes = 'B6'

    ws = tabs['Borrowing']
    report(ws, 30, 30, 18)
    body(ws, range(6, 201), 3, {3: MONEY})
    header(ws, 5)

    ws = tabs['Monthly']
    report(ws, 24, 18, 20, 16, 16, 16)
    body(ws, range(4, 6), 2, {2: MONTH})
    ws['B4'].fill = PatternFill('solid', fgColor=TYPED)
    ws['C4'].font = soft
    pick(ws, 'B4', f'Workings!${W["Months"]}$2:${W["Months"]}$199', 'Choose a month from the list.')
    body(ws, range(8, 20), 6, {1: MONTH, **{c: MONEY for c in range(2, 7)}})
    body(ws, range(22, 201), 3, {3: MONEY})
    header(ws, 7, last=6), header(ws, 21, last=3)
    chart = BarChart()
    chart.title, chart.height, chart.width = 'Money in and money out', 8.5, 18
    chart.add_data(Reference(ws, min_col=2, max_col=3, min_row=7, max_row=19), titles_from_data=True)
    chart.set_categories(Reference(ws, min_col=1, min_row=8, max_row=19))
    for s, colour in zip(chart.series, ('3A43A0', 'C98A00')):
        s.graphicalProperties.solidFill = colour
    chart.legend.position = 'b'
    ws.add_chart(chart, 'H4')

    ws = tabs['Help']
    widths(ws, 24, 48, 52, 56)
    for row in ws.iter_rows():
        for c in row:
            c.font, c.alignment = plain, Alignment(vertical='top', wrap_text=c.row > 17)
    for r in (1, 10):
        ws.cell(r, 1).font = Font(name='Arial', size=14, bold=True, color=INK)
    header(ws, 17)
    for name in ('Workings', 'Lists'):
        header(tabs[name], 1)
        tabs[name].freeze_panes = 'A2'
        tabs[name].sheet_state = 'hidden'
    for name in ('Entries', 'Projects', 'Categories', 'Real balances'):
        tabs[name].sheet_properties.tabColor = 'F0B323'
    for name in ('Summary', 'Project profit', 'Borrowing', 'Monthly'):
        tabs[name].sheet_properties.tabColor = '3A43A0'


# ---- made-up rows and a tab that compares the sheet with the app
def fill(tabs, case):
    dates = {'Entries': ['Date'], 'Real balances': ['Date typed']}
    for name, rows in case['tabs'].items():
        ws = tabs[name]
        heads = {'Entries': ENTRY, 'Projects': PROJECT, 'Real balances': ['Account', 'Real balance', 'Date typed']}[name]
        for r, row in enumerate(rows, 2):
            for key, value in row.items():
                if value in ('', None):
                    continue
                cell = ws.cell(r, heads.index(key) + 1)
                if key in dates.get(name, []) and isinstance(value, int):
                    value = datetime.datetime(1899, 12, 30) + datetime.timedelta(days=value)
                cell.value = value
    if case.get('month'):
        tabs['Monthly']['B4'] = datetime.datetime.strptime(case['month'] + '-01', '%Y-%m-%d')


def test_tab(ws, case, w):
    ws.append(['Differences', '=SUM(D3:D5500)', '=COUNT(B3:B5500)&" checks"'])
    ws.append(['What', 'App', 'Sheet', 'Different', 'Row says'])

    def check(what, app, sheet, extra=None):
        r = ws.max_row + 1
        ws.append([what, app, '=' + sheet, f'=IF(IFERROR(AND(C{r}<>"",ABS(B{r}-C{r})<0.005),FALSE),0,1)', extra])
    at = case['expected']
    for i, ok in enumerate(at['rowsOk'], 2):
        check(f'Entries row {i} counts', int(ok), f'IF(Entries!L{i}="","",IF(LEFT(Entries!L{i},2)="OK",1,0))', f'=Entries!L{i}')
    for name, value in at['accounts'].items():
        check(f'{name} balance', value, f'INDEX(Summary!B:B,XMATCH("{name}",Summary!A:A))')
    for party, value in at['funds'].items():
        check(f'Funds of {party}', value, f'XLOOKUP("{party}",Summary!A19:A1000,Summary!B19:B1000)')
    check('Accounts minus funds', 0, 'Summary!B16')
    check('Number of debts', len(at['debts']), "COUNT(Borrowing!C6:C1000)")
    for owes, to, amount in at['debts']:
        check(f'{owes} owes {to}', amount, f'SUMIFS(Borrowing!C6:C1000,Borrowing!A6:A1000,"{owes}",Borrowing!B6:B1000,"{to}")')
    columns = dict(quoted='D', received='E', balanceDue='F', labour='G', materials='H', other='I', spent='J', profitSoFar='K',
                   expectedProfit='L', fundsLeft='M', marginToTake='N', loss='O')
    for number, totals in at['projects'].items():
        for key, value in totals.items():
            c = columns[key]
            check(f'Project {number} {key}', value, f"XLOOKUP(\"{number}\",ARRAYFORMULA('Project profit'!A6:A1000&\"\"),'Project profit'!{c}6:{c}1000)")
    for r, month in enumerate(at['trend'], 8):
        for c, key in zip('BCDEF', ('moneyIn', 'moneyOut', 'projects', 'company', 'personal')):
            check(f'{month["month"]} {key}', month[key], f'Monthly!{c}{r}')
    check('Number of categories spent on', len(at['categories']), 'COUNT(Monthly!C22:C1000)')
    for name, value in at['categories'].items():
        check(f'Spent on {name}', value, f'XLOOKUP("{name}",Monthly!A22:A1000,Monthly!C22:C1000)')
    for name, gap in at['gaps'].items():
        check(f'{name} gap', gap, f'INDEX(Summary!F:F,XMATCH("{name}",Summary!A:A))')
    ws.column_dimensions['A'].width = 40
    ws['G1'], ws['G2'] = 'Where they differ', '=IFERROR(FILTER(A3:E5500,D3:D5500=1),"Nowhere")'


def finish(ids, rows):
    """What an upload cannot carry: day-first dates, the time zone, 5,000 rows (Google keeps 1,000 blank ones), the link to the next row and the edit warnings."""
    def area(name, first=None, last=None, left=None, right=None):
        box = dict(sheetId=ids[name], startRowIndex=first, endRowIndex=last, startColumnIndex=left, endColumnIndex=right)
        return {k: v for k, v in box.items() if v is not None}
    requests = [{'updateSpreadsheetProperties': {'properties': {'locale': 'en_GB', 'timeZone': 'Asia/Kolkata'}, 'fields': 'locale,timeZone'}}]
    if rows < ROWS + 1:
        for name in ('Entries', 'Workings'):
            requests.append({'appendDimension': {'sheetId': ids[name], 'dimension': 'ROWS', 'length': ROWS + 1 - rows}})
        for kind in ('FORMAT', 'DATA_VALIDATION'):
            requests.append({'copyPaste': {'source': area('Entries', 1, 2, 0, 12), 'pasteType': 'PASTE_' + kind,
                                           'destination': area('Entries', 2, ROWS + 1, 0, 12)}})
    link = ('=HYPERLINK("#gid=%d&range=A"&IFERROR(MATCH(0,Workings!$A:$A,0),2),"Go to the next empty row in Entries")'
            % ids['Entries'])
    requests.append({'updateCells': {'start': {'sheetId': ids['Summary'], 'rowIndex': 2, 'columnIndex': 0},
                                     'rows': [{'values': [{'userEnteredValue': {'formulaValue': link}}]}], 'fields': 'userEnteredValue'}})
    locked = [area('Entries', 0, 1), area('Entries', 1, None, 10), area('Projects', 0, 1), area('Projects', 1, None, 8, 9),
              area('Categories', 0, 1), area('Categories', 1, None, 3, 4), area('Real balances', 0, 1), area('Real balances', 1, None, 3, 4),
              *(area(name) for name in ('Summary', 'Project profit', 'Borrowing', 'Help', 'Workings', 'Lists'))]
    protect = [{'range': r} for r in locked]
    protect.append({'range': area('Monthly'), 'unprotectedRanges': [area('Monthly', 3, 4, 1, 2)]})
    requests += [{'addProtectedRange': {'protectedRange': {**p, 'warningOnly': True}}} for p in protect]
    return requests


if __name__ == '__main__':
    if sys.argv[1] == 'finish':  # finish 1000 Entries=123 Projects=456 ...
        print(json.dumps(finish({k: int(v) for k, v in (x.split('=') for x in sys.argv[3:])}, int(sys.argv[2])), separators=(',', ':')))
        sys.exit()
    out, *rest = sys.argv[1:]
    case = json.load(open(rest[0], encoding='utf-8'))[int(rest[1])] if rest else None
    build(case).save(out)
