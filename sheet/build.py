"""Builds the linked client tabs as an .xlsx file to upload to Google Sheets.

    python sheet/build.py tally.xlsx               the clean master
    python sheet/build.py test.xlsx cases.json 0   the same with made-up rows and a Test tab (see cases.py)
    python sheet/build.py finish ids.json          the changes to send after uploading (docs/sheet.md says what ids.json holds)
    python sheet/build.py home ids.json            the Home tab; replaces one that ids.json lists
    python sheet/build.py images                   rewrites sheet/images.gs, the buttons on Home (needs Pillow)

Needs openpyxl. The formulas only work in Google Sheets.
"""
import base64
import datetime
import io
import json
import os
import sys
from copy import copy
from openpyxl import Workbook
from openpyxl.chart import BarChart, Reference
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter as letter
from openpyxl.worksheet.datavalidation import DataValidation

ROWS = 5000  # rows to type in Entries
STEPS = 12000  # rows in Workings: everything in Entries and in the client tabs together
ACCOUNTS = ['Current', 'Savings', 'Cash']
RECEIPTS = ['Design fee', 'Execution fee', 'Project payment']
FEE = 'Fee or margin taken'
UNSORTED = 'Not sorted'
GROUPS = {
    'Client receipt': RECEIPTS,
    'Firm income': ['Other income'],
    'Fee': [FEE],
    'Labour': ['Carpenter', 'Painter', 'Electrician', 'False ceiling', 'Tiling', 'Civil and demolition',
               'Other labour', 'Transport', 'Hamali'],
    'Materials': ['Plywood', 'Laminate', 'Hardware', 'Electrical material', 'Paint', 'Tiles', 'Glass', 'Other material'],
    'Company': ['Salary', 'Fuel', 'Vehicle and Fastag', 'Office', 'Phone and internet', 'Software', 'Maintenance',
                'Registration', 'Site food', 'Miscellaneous'],
    'Personal': ['Owner drawings', 'Food and party', 'Personal travel', 'Medical', 'Other personal'],
    UNSORTED: [UNSORTED],
}
# Paid from: the account the money leaves (or, for a credit, reaches) and the account it moves to
PAID = {'Current': ('Current', None), 'Savings': ('Savings', None), 'Cash': ('Cash', None),
        'Current to Savings': ('Current', 'Savings'), 'Cash to Savings': ('Cash', 'Savings'),
        'No payment': (None, None), 'Before start': (None, None)}
SHOWN = ['Date', 'Description', 'Client', 'Category', 'Money in', 'Money out', 'Account', 'To account', 'Charged to client']
ENTRY = [*SHOWN, 'Part', 'Material amount', 'Paid to']  # Part and Material amount say which list of the client's tab a row also shows in
PARTS = ['Labour and execution', 'Material', 'Both']
LIST = ['Date', 'Description', 'Category', 'Credit', 'Debit', 'Balance', 'Paid from', 'Actually paid', 'Paid to']
LISTS = (1, 12, 23, 33, 43)  # the first column of each list of a client tab: two typed, each with a Check after it, then three from Entries
INFO = 'Project Information'
TEMPLATE = 'Client template'
HOME, HOME_ID, TAB_ID = 'Home', 1700000001, 'X'  # TAB_ID: a hidden column of Project Information that buttons.gs fills
HOME_CLIENTS = 100  # projects listed on Home
HOME_HEAD = 18  # the heading row of that list
PLAN, PEOPLE = 'Job plan', 'People'
PLAN_HEAD, PLAN_END = 5, 1005  # its heading row and last row: 1,000 lines
# shortcut: the rows of Workings read back for the plan, Due, the projects and the names of People. Past about 1,000 rows inserted
# in the plan, Due or the projects the totals break; raise it then
ROOM = 2001
PLANNED = ['Client', 'Trade', 'Paid to', 'Plan', 'Done', 'Notes']  # the typed columns, A to F
DUE = 'Due'
DUE_HEAD, DUE_END = 5, 1005  # its heading row and last row: 1,000 lines
DUE_TYPED = ['Client', 'For', 'Amount', 'Due date', 'Notes']  # A to E
STATEMENT = 'Statement'  # goes to the firm's own clients: no cost, charge, margin, vendor, account or typed description, ever
STATEMENT_END = 500  # rows given a look; a longer statement still spills
BANK = 'Bank check'  # A to D are pasted from the bank; checkBank in buttons.gs writes E and G to J
# the buttons on Home (Check the statement: on Bank check): the function in buttons.gs, its words, column, row, width, height, look
BUTTONS = [
    ('showAddPayment', 'Add payment', 2, 11, 240, 56, 'main'), ('showNewClient', 'New client', 4, 11, 240, 56, 'main'),
    ('showOpenClient', 'Open client', 6, 11, 240, 56, 'main'),
    ('goEntries', 'Entries', 2, 12, 240, 56, 'next'), ('goMonthly', 'Monthly', 4, 12, 240, 56, 'next'),
    ('showSitePayments', 'Add site payments', 6, 12, 240, 56, 'next'),
    ('goCurrent', 'Current account', 2, 13, 240, 34, 'small'), ('goSavings', 'Savings account', 4, 13, 240, 34, 'small'),
    ('goCash', 'Cash account', 6, 13, 240, 34, 'small'),
    ('goProjects', INFO, 2, 14, 240, 34, 'small'), ('goRealBalance', 'Real balance', 4, 14, 240, 34, 'small'),
    ('goCategories', 'Categories', 6, 14, 240, 34, 'small'), ('goHelp', 'Help', 2, 15, 240, 34, 'small'),
    ('goJobPlan', 'Job plan', 4, 15, 240, 34, 'small'), ('goPeople', 'People', 6, 15, 240, 34, 'small'),
    ('goDue', 'Due', 2, 16, 240, 34, 'small'), ('goStatement', 'Statement', 4, 16, 240, 34, 'small'),
    ('goBankCheck', 'Bank check', 6, 16, 240, 34, 'small'), ('checkBank', 'Check the statement', 3, 3, 200, 35, 'next')]
LOOKS = {'main': ('1F5F68', 'FFFFFF', 19), 'next': ('D7E9EA', '143C42', 19), 'small': ('ECEFF1', '24333D', 14)}  # fill, words, size
HEAD, INFO_HEAD, END = 15, 8, 1000  # the heading row of a client tab's lists, of Project Information, and the last row of both

PLAIN = '@'  # plain text, for typed words that may begin with +: Sheets reads a typed +91 as a formula
INK, PEACH, LINE, SOFT, TYPED = '000000', 'F9CB9C', 'D9D9D9', '666666', 'FFF9E8'
DAY, MONTH = 'dd-mmm-yyyy', 'mmm yyyy'
# shortcut: only amounts above zero get lakh commas, a format allows two conditions; the India locale would give the rest but is Hindi
MONEY = r'[>=10000000]##\,##\,##\,##0.00;[>=100000]##\,##\,##0.00;#,##0.00'
WHOLE = MONEY.replace('.00', '')  # in a message, paise show only when there are any
thin = Side(style='thin', color=LINE)


def choose(*steps, last):
    """IF(a,x,IF(b,y,...last))"""
    return ''.join(f'IF({test},{value},' for test, value in steps) + last + ')' * len(steps)


def in_list(n, heading):
    """The column of a heading, or of Check, in list n of a client tab."""
    return letter(LISTS[n] + [*LIST, 'Check'].index(heading))


def column(heading, value, skip):
    """One formula in the heading row for a whole column, so new, moved and deleted rows never need a formula of their own."""
    return f'=ARRAYFORMULA(IF(ROW({skip})=MIN(ROW({skip})),"{heading}",{value}))'


def text(c):
    return f'TRIM({c}&"")'


def bad_amount(c):
    return f'IF({c}="",FALSE,IF(ISNUMBER({c}),({c}<0)+(ABS({c}-ROUND({c},2))>0.00001)>0,TRUE))'


def key(c):
    """'P01 Sample client' -> '#P01'. Only the number counts, so renaming a client breaks nothing."""
    return f'IF({text(c)}="","","#"&UPPER(REGEXEXTRACT({text(c)}&" ","^(\\S*)")))'


def zero(c):
    return f'IF({c}="",0,{c})'


def number(c):
    """What a typed amount counts as when its row is in order; blank is 0."""
    return f'IF(ISNUMBER({c}),ROUND({c},2),0)'


def or_blank(rows, n, says=''):
    """The rows, or one blank row (beginning with says) if there are none. Inside ARRAYFORMULA, IFERROR would swap in only one cell."""
    cells = [f'"{says}"', *['""'] * (n - 1)]
    return f'LET(found,{rows},IF(ISERROR(INDEX(found,1,1)),{{{",".join(cells)}}},found))'


def money_rules(credit, debit, one, other):
    return [
        (f'({credit}="")*({debit}="")', '"Enter the amount."'),
        (f'({credit}<>"")*({debit}<>"")', f'"Fill in {one} or {other}, not both."'),
        (f'NOT(ISNUMBER(IF({credit}="",{debit},{credit})))', '"Type the amount as a plain number."'),
        (f'{zero(credit)}+{zero(debit)}<=0', '"Enter an amount above zero."'),
        (f'ABS({zero(credit)}+{zero(debit)}-ROUND({zero(credit)}+{zero(debit)},2))>0.00001', '"Use at most two decimals."')]


def date_rules(day):
    wrong = '"Enter a real date, such as 5-Dec-2026."'
    return [(f'{day}=""', '"Enter the date."'), (f'NOT(ISNUMBER({day}))', wrong),
            (f'({day}<36526)+({day}>=100000)+({day}<>INT({day}))', wrong)]


def opened(account):
    """The day an account's opening balance was taken, 0 if there is none."""
    day = f"XLOOKUP({account},'Real balance'!$A$2:$A$4,'Real balance'!$C$2:$C$4,0)"
    return f'IF({account}="",0,IF(ISNUMBER({day}),{day},0))'


def counts_instead(client, came):
    """Where a row goes when its category is blank, their own word, or does not fit. Money in must never lower the spending."""
    return f'IF({came},IF({client},"Project payment","Other income"),"{UNSORTED}")'


def counts_as(category, kind, came, client, into):
    """The category a row counts under: theirs, if it is in the list and fits. No category ever keeps a row out."""
    fits = (f'({kind}<>"")*({kind}<>"{UNSORTED}")*IF({client},{kind}<>"Firm income",({kind}<>"Client receipt")*({kind}<>"Fee"))')
    return f'IF({into}<>"",IF({client},"{FEE}",""),IF({fits},{category},{counts_instead(client, came)}))'


def remark(reason, client, came):
    return f'"OK. {reason}, so it counts as "&{counts_instead(client, came)}&"."'


NOT_LISTED, NOT_FIT = 'This category is not in the Categories tab', 'This category does not fit here'
IGNORED = '"OK. Money moved between two accounts, so the category is ignored."'
AS_RECEIPT = '"OK. Counted as Project payment. Choose a category if it is something else."'
NO_SHARE = '"OK. For Both, type a Material amount below the total. Until then it all shows under Labour and execution."'
NO_ACCOUNT = 'OK for this client. Choose Paid from too, or the account stays wrong.'
STRAY_FEE = '"A fee stays with the firm. Choose the account it moves to, or No payment in the client\'s tab."'
BROKEN = '"A cell here shows an error. Type it again, without + or = in front."'
# remarks: a phone or a note never leaves its row out
BAD_PHONE = '"OK. The phone shows an error. Type it again with \' in front, such as \'+91 98765 43210."'
BAD_NOTE = '"OK. The note shows an error. Type it again with \' in front."'


def readable(c):
    """A cell that is free text: an error in it (a note that begins with +) still counts as something typed."""
    return f'IFERROR({c}&"","?")'


def checked(cells, free, rest, also=None):
    """One row's Check. An error in a cell that matters is red, not an error that no count sees; one in free text changes nothing."""
    empty = f'LEN(TRIM({"&".join([*cells, *map(readable, free)])}))=0'
    if also:
        empty = f'({empty})*{also}'
    return f'IF(ISERROR({"&".join(cells)}),{BROKEN},IF({empty},,{rest}))'


def build(case=None):
    wb = Workbook()
    clients = {}  # tab name: project number. The first project to name a tab has it
    for row in case['projects'] if case else ():
        if row.get('Tab name') in case['tabs']:
            clients.setdefault(row['Tab name'], row['Project No'])
    names = ['Entries', *clients, TEMPLATE, PLAN, PEOPLE, DUE, STATEMENT, BANK, *ACCOUNTS, INFO, 'Categories', 'Real balance', 'Monthly', 'Help', 'Workings', 'Lists']
    tabs = {name: wb.create_sheet(name) for name in names}
    del wb['Sheet']

    # ---- Lists: the fixed choices
    ws = tabs['Lists']
    ws.append(['Paid from', 'From', 'To', 'Account', 'Status', 'Group'])
    for r, (name, (a, b)) in enumerate(PAID.items(), 2):
        ws.cell(r, 1, name), ws.cell(r, 2, a), ws.cell(r, 3, b)
    for c, items in ((4, ACCOUNTS), (5, ['Active', 'Closed']), (6, GROUPS)):
        for r, item in enumerate(items, 2):
            ws.cell(r, c, item)
    paid = lambda what, c: f'XLOOKUP({what},Lists!$A$2:$A${len(PAID) + 1},Lists!${c}$2:${c}${len(PAID) + 1},"")'
    is_account = lambda c: f'ISNUMBER(XMATCH({c},Lists!$D$2:$D$4))'

    # ---- Workings: one column, or one block of columns, per step
    W = {}
    w = lambda name: f'Workings!${W[name]}:${W[name]}'

    # a range cut to what is in use, so that no formula works through thousands of blank rows. The ends are kept in Lists
    ends = dict(ledger='Lists!$I$2', plan='Lists!$J$2', due='Lists!$K$2', category='Lists!$L$2')
    to = lambda name, end: f'Workings!${W[name]}$1:INDEX({w(name)},{ends[end]})'
    used = lambda name: to(name, 'ledger')

    def end(key, heading, formula):
        cell = ends[key].split('!')[1].replace('$', '')
        tabs['Lists'][cell.replace('2', '1')], tabs['Lists'][cell] = heading, formula

    def block(headings, formula):
        first = len(W) + 1
        for i, h in enumerate(headings):
            W[h] = letter(first + i)
        tabs['Workings'][f'{letter(first)}1'] = formula

    heads = lambda names: '{' + ','.join(f'"{n}"' for n in names) + '}'

    pick = lambda heading, value: f'={{"{heading}";IFERROR(FILTER({value},LEFT(Categories!$D:$D,2)="OK"),"")}}'
    block(['Category list'], pick('Category list', 'TRIM(Categories!$A:$A)'))
    block(['Category group'], pick('Category group', 'TRIM(Categories!$B:$B)'))
    block(['Category limit'], pick('Category limit', 'IF(Categories!$D:$D="OK",Categories!$C:$C,"")'))  # not as text: blank is no limit, 0 is one
    group = lambda c: f'IF({c}="","",XLOOKUP({c},{w("Category list")},{w("Category group")},""))'

    # projects, each beside its row in Project Information
    p = lambda c: f"'{INFO}'!${c}${INFO_HEAD}:${c}${END}"
    beside = lambda name, value: block([name], column(name, value, p('A')))
    typed = '&'.join(readable(p(c)) for c in 'ABCDEHKV')
    beside('Project filled', f'IF(LEN(TRIM({typed}))=0,0,1)')
    # cut to the list's own length: deleting or inserting a row changes it, and arrays of two lengths break every total
    cut = lambda name, area: f'ARRAY_CONSTRAIN(Workings!${W[name]}$1:${W[name]}${ROOM},ROWS({area}),1)'
    side = lambda name: cut(name, p('A'))
    no, tab = text(p('A')), text(p('D'))
    beside('Project problem', f'IF({side("Project filled")}=0,"",' + choose(
        (f'ISERROR({"&".join(p(c) for c in "ACDEHK")})', BROKEN),  # not the name or the notes
        (f'{no}=""', '"Enter a project number."'),
        (f'NOT(REGEXMATCH({no},"^[A-Za-z0-9/_-]+$"))', '"Use only letters and digits in the number, with no spaces."'),
        (f'XMATCH({no},{no})<>ROW({p("A")})-{INFO_HEAD - 1}', '"This number is already used above."'),
        (f'({text(p("C"))}<>"")*({text(p("C"))}<>"Active")*({text(p("C"))}<>"Closed")', '"Status must be Active or Closed."'),
        ('+'.join(f'IF({bad_amount(p(c))},1,0)' for c in 'EHK') + '>0', '"Type each quote as a plain number, not below zero."'),
        last='""') + ')')
    cell = lambda name, area: f'INDIRECT("\'"&SUBSTITUTE({name},"\'","\'\'")&"\'!{area}")'
    block(['Project in tab'], f'=MAP({p("D")},LAMBDA(name,IF(name="Tab name","Project in tab",IF(TRIM(name&"")="","",'
          f'IFERROR(LET(chosen,{cell("TRIM(name)", "B3")},{key("chosen")}),"none")))))')
    beside('Tab problem', f'IF(({side("Project filled")}=0)+({side("Project problem")}<>"")+({tab}=""),"",' + choose(
        (f'XMATCH({tab},{tab})<>ROW({p("A")})-{INFO_HEAD - 1}', '"This tab name is already used above."'),
        (f'{side("Project in tab")}="none"', f'"No tab has the name "&{tab}&". Rows typed in this client\'s tab are left out."'),
        (f'{side("Project in tab")}=""', f'"Choose the project at the top of the tab "&{tab}&". Its rows are left out."'),
        (f'{side("Project in tab")}<>"#"&UPPER({no})', f'"The tab "&{tab}&" has another project chosen at the top. Its rows are left out."'),
        last='""') + ')')
    good = f'({side("Project filled")}=1)*({side("Project problem")}="")*(ROW({p("A")})>{INFO_HEAD})'
    quotes = ['Design quote', 'Execution quote', 'Project quote']
    cols = ['Project list', 'Party', 'Party name', 'Party tab', *quotes, 'Party phone']
    # as wa.me wants it: digits with the country's 91. Ten digits are Indian; any other length needs its +, or a mistyped
    # number would be dialled abroad. Anything else is blank, and the person then chooses the contact
    # IFERROR, inside ARRAYFORMULA cell by cell: a phone that is an error must not reach every message
    spaced = f'IFERROR(REGEXREPLACE({p("Y")}&"","[ -]",""),"")'
    dialled = f'REGEXREPLACE({spaced},"^([+]|0)","")'
    phone = (f'IF(REGEXMATCH({dialled},"^[0-9]{{10}}$"),"91"&{dialled},IF(REGEXMATCH({dialled},"^91[0-9]{{10}}$")'
             f'+REGEXMATCH({spaced},"^[+][1-9][0-9]{{10,14}}$"),{dialled},""))')
    named = f'IFERROR({text(p("B"))})'
    block(cols, f'=ARRAYFORMULA(VSTACK({heads(cols)},' + or_blank(f'FILTER({{TRIM({no}&" "&{named}),"#"&UPPER({no}),{named},'
          f'IF({side("Tab problem")}="",{tab},""),{",".join(number(p(c)) for c in "EHK")},{phone}}},{good})', len(cols)) + '))')
    about = lambda who, what, missing='""': f'XLOOKUP({who},{w("Party")},{w(what)},{missing})'

    # every row typed in the client tabs. LIST without Balance, and the Check beside it
    cols = ['Tab party', 'Tab side', 'Tab date', 'Tab description', 'Tab category', 'Tab credit', 'Tab debit', 'Tab paid', 'Tab actual', 'Tab payee', 'Tab check']
    part = lambda where, first: or_blank('FILTER({IF(ROW(area)>0,who),IF(ROW(area)>0,"%s"),%s},LEN(TRIM(%s))>0)' % (
        where, ','.join(f'IFERROR(INDEX(area,,{first + i}))' for i in (0, 1, 2, 3, 4, 6, 7, 8, 9)),
        '&'.join(readable(f'INDEX(area,,{first + i})') for i in (0, 1, 2, 3, 4, 6, 7, 8))), len(cols))
    listed = f'IFERROR(FILTER({w("Party tab")},{w("Party tab")}<>"",ROW({w("Party tab")})>1),"")'
    typed_lists = f'A{HEAD + 1}:{in_list(1, "Check")}'
    block(cols, f'=ARRAYFORMULA(REDUCE({heads(cols)},{listed},LAMBDA(above,name,IF(name="",above,LET(area,{cell("name", typed_lists)},'
          f'who,XLOOKUP(name,{w("Party tab")},{w("Party")},""),VSTACK(above,{part("L", LISTS[0])},{part("M", LISTS[1])}))))))')
    beside_tab = lambda name, value: block([name], column(name, f'IF({w("Tab party")}="","",{value})', w('Tab party')))
    way = f'{w("Tab party")}&"|"&TEXT({w("Tab date")},"0")&IF({w("Tab credit")}<>"","|in|","|out|")'
    beside_tab('Same charged', f'{way}&TEXT({number(w("Tab credit"))}+{number(w("Tab debit"))},"0.00")')
    beside_tab('Same paid', f'{way}&TEXT(IF({w("Tab actual")}="",{number(w("Tab credit"))}+{number(w("Tab debit"))},{number(w("Tab actual"))}),"0.00")')

    # ---- Entries
    ws = tabs['Entries']
    ws.append(ENTRY)
    e = lambda c: f'Entries!${c}:${c}'
    transfer = '(into<>"")'
    # Material amount is a part of what the client is charged, or of what they paid
    total = f'IF($I:$I="",{number("$E:$E")}+{number("$F:$F")},{number("$I:$I")})'
    share = lambda whole: f'IF(ISNUMBER($K:$K),($K:$K>0)*($K:$K<{whole}),0)'
    ws['M1'] = '=ARRAYFORMULA(LET(' + ','.join([
        f'client,{key("$C:$C")}', f'category,{text("$D:$D")}', f'account,{text("$G:$G")}', f'into,{text("$H:$H")}', f'kind,{group("category")}',
        f'same,client&"|"&TEXT($A:$A,"0")&IF($E:$E<>"","|in|","|out|")', f'part,{text("$J:$J")}',
        'IF(ROW($A:$A)=1,"Check",' + checked([f'${c}:${c}' for c in 'ACDEFGHIJKL'], ['$B:$B'], choose(
            *date_rules('$A:$A'),
            *money_rules('$E:$E', '$F:$F', 'Money in', 'Money out'),
            (f'(client<>"")*NOT(ISNUMBER(XMATCH(client,{w("Party")})))', f'"Choose a client that is in {INFO} and OK there."'),
            ('account=""', '"Choose the account."'),
            (f'NOT({is_account("account")})', '"Choose Current, Savings or Cash."'),
            (f'{transfer}*NOT({is_account("into")})', '"Choose Current, Savings or Cash in To account."'),
            (f'{transfer}*(account=into)', '"Choose two different accounts."'),
            (f'{transfer}*($E:$E<>"")', '"For a transfer, type the amount under Money out."'),
            (f'($A:$A<{opened("account")})+($A:$A<{opened("into")})', '"This date is before the account\'s opening balance, which already includes it."'),
            ('($I:$I<>"")*((client="")+($E:$E<>"")+(into<>""))', '"Fill in Charged to client only when you pay something for a client."'),
            (bad_amount('$I:$I'), '"Type Charged to client as a plain number, not below zero."'),
            (f'(client<>"")*(kind="Fee")*NOT({transfer})', STRAY_FEE),
            (f'ISNUMBER(XMATCH(same&TEXT(IF($I:$I="",{number("$E:$E")}+{number("$F:$F")},{number("$I:$I")}),"0.00"),{w("Same charged")}))'
             f'+ISNUMBER(XMATCH(same&TEXT({number("$E:$E")}+{number("$F:$F")},"0.00"),{w("Same paid")}))',
             '"OK. Typed twice? The client\'s tab has the same date and amount."'),
            (f'(client<>"")*NOT({transfer})*(part="Both")*({share(total)}=0)', NO_SHARE),
            ('($K:$K<>"")*(part<>"Both")', '"OK. Material amount is used only when Part is Both."'),
            (f'{transfer}*(category<>"")*((client="")+(category<>"{FEE}")>0)', IGNORED),
            (f'(category<>"")*(kind="")*NOT({transfer})', remark(NOT_LISTED, 'client<>""', '$E:$E<>""')),
            (f'NOT({transfer})*IF(client="",(kind="Client receipt")+(kind="Fee"),kind="Firm income")', remark(NOT_FIT, 'client<>""', '$E:$E<>""')),
            (f'(client="")*NOT({transfer})*((kind="Labour")+(kind="Materials"))',
             '"OK, but no client is chosen, so this counts as the firm\'s own."'),
            (f'(client<>"")*((category="")+(kind="{UNSORTED}"))*($E:$E<>"")', AS_RECEIPT),
            last='"OK"')) + ')']) + '))'

    # ---- the ledger: every good row, wherever it was typed. Credit and Debit are the client's, Moved is what left From and reached To
    cols = ['Date', 'Description', 'Who', 'Category', 'Credit', 'Debit', 'From', 'To', 'Moved', 'Margin', 'Typed in', 'Side', 'Material', 'Payee', 'Raw cost', 'Unpaid share']
    income, spend, charged = number(e('E')), number(e('F')), number(e('I'))
    client = key(e('C'))
    # Side: the list of the client's tab the row is in, L, M or B for both. In Entries, Part decides it, or else the category's group
    part, kind = text(e('J')), group(text(e('D')))
    whole = f'IF({e("I")}="",{income}+{spend},{charged})'
    split = f'IF(ISNUMBER({e("K")}),({e("K")}>0)*({e("K")}<{whole}),0)'
    which = (f'IF(({client}="")+({text(e("H"))}<>""),"",IF({part}="Both",IF({split},"B","L"),IF({part}="Material","M",'
            f'IF({part}="Labour and execution","L",IF({kind}="Materials","M",IF({kind}="Labour","L",""))))))')
    entries = ','.join([
        e('A'), f'IFERROR({e("B")}&"")', client,
        counts_as(text(e('D')), group(text(e('D'))), f'{e("E")}<>""', f'{client}<>""', text(e('H'))), f'IF({client}="",0,{income})', f'IF({client}="",0,IF({e("I")}="",{spend},{charged}))',
        f'IF({e("F")}="","",{text(e("G"))})', f'IF({e("F")}="",{text(e("G"))},{text(e("H"))})', f'{income}+{spend}',
        f'IF({e("I")}="",0,{charged}-{spend})', f'IF(ROW({e("A")})>0,"Entries")', which, number(e('K')), text(e('L')), f'{spend}-{income}', f'IF(ROW({e("A")})>0,0)'])
    credit, debit, real, choice = number(w('Tab credit')), number(w('Tab debit')), number(w('Tab actual')), text(w('Tab paid'))
    in_tabs = ','.join([
        w('Tab date'), f'{w("Tab description")}&""', w('Tab party'),
        counts_as(text(w('Tab category')), group(text(w('Tab category'))), f'({w("Tab credit")}<>"")*({choice}<>"No payment")', 'TRUE', f'({paid(choice, "C")}&"")'),
        credit, debit,
        f'IF({w("Tab debit")}="","",{paid(choice, "B")}&"")', f'IF({w("Tab debit")}="",{paid(choice, "B")}&"",{paid(choice, "C")}&"")',
        f'IF({paid(choice, "B")}="",0,IF({w("Tab actual")}="",{credit}+{debit},{real}))',
        f'IF({w("Tab actual")}="",0,{debit}-{real})', f'IF(ROW({w("Tab date")})>0,"Client tab")',
        w('Tab side'), f'IF(ROW({w("Tab date")})>0,0)', text(w('Tab payee')),
        f'IF({w("Tab actual")}="",{debit},{real})-{credit}', f'IF({choice}="No payment",1,0)'])
    block(cols, f'=ARRAYFORMULA(VSTACK({heads(cols)},' + or_blank(f'FILTER({{{entries}}},LEFT({e("M")},2)="OK")', len(cols)) + ','
          + or_blank(f'FILTER({{{in_tabs}}},LEFT({w("Tab check")},2)="OK")', len(cols)) + '))')
    # heading, Entries rows or one blank, client tab rows or one blank: never more than the dated rows and 3
    end('ledger', 'Ledger end', f'=MIN(COUNT({w("Date")})+3,ROWS({w("Date")}))')
    per_row = lambda name, value: block([name], column(name, f'IF({used("Date")}="",,{value})', used('Date')))
    # the names a row can be given are fixed here, so that renaming them in Categories cannot drop rows from Monthly
    given = group(used('Category'))
    for name, g in (('Project payment', 'Client receipt'), ('Other income', 'Firm income'), (FEE, 'Fee'), (UNSORTED, UNSORTED)):
        given = f'IF({used("Category")}="{name}","{g}",{given})'
    per_row('Group', given)
    per_row('Part', f'{used("Who")}&"|"&{used("Category")}')
    per_row('Received', f'IF({used("Group")}="Client receipt",{used("Credit")}-{used("Debit")},0)')
    per_row('Fee', f'IF({used("Group")}="Fee",{used("Debit")}-{used("Credit")},0)')
    per_row('Month', f'{used("Date")}-DAY({used("Date")})+1')
    signed = f'IF({used("From")}="",1,-1)*{used("Moved")}'
    per_row('Money in', f'IF(({used("Group")}="Client receipt")+({used("Group")}="Firm income"),{signed},0)')
    costs = '+'.join(f'({used("Group")}="{g}")' for g in ('Labour', 'Materials', 'Company', 'Personal', UNSORTED))
    per_row('Spent', f'IF({costs},-({signed}),0)')
    # spent on each part of a client's job: charged less what came back. A row for both gives Material to material, the rest to labour
    charge = f'({used("Debit")}-{used("Credit")})'
    per_row('Material charge', f'IF({costs},IF({used("Side")}="M",{charge},IF({used("Side")}="B",SIGN({charge})*{used("Material")},0)),0)')
    per_row('Labour charge', f'IF(({costs})*(({used("Side")}="L")+({used("Side")}="B")),{charge}-{used("Material charge")},0)')
    per_row('Kind', f'IF({used("Who")}<>"","Projects",IF(({used("Group")}="Personal")+({used("Group")}="{UNSORTED}"),{used("Group")},"Company"))')
    # the job plan. Raw cost is what was paid (not charged) less what came back, whatever the account
    per_row('Paid out', f'IF({costs},{used("Raw cost")},0)')
    per_row('Cost', f'IF({used("Who")}<>"",{used("Paid out")},0)')

    # beside each line of the Job plan, as the projects are beside Project Information. XMATCH ignores capitals and reads no patterns
    pl = lambda c: f"'{PLAN}'!${c}${PLAN_HEAD}:${c}${PLAN_END}"
    aligned = lambda name, of=pl: cut(name, of('A'))
    lines = lambda name: f'Workings!${W[name]}$2:${W[name]}${ROOM}'  # without the heading: a match is the line number
    line = lambda name, value, of=pl: block([name], column(name, f'IF(LEFT({of("J")},2)="OK",{value},"")', of('A')))
    some = lambda name, key: f'Workings!${W[name]}$2:INDEX({lines(name)},{ends[key]})'  # the lines up to the last in use

    def last_line(key, heading, who):
        cells = lines(who)  # not the typed cells: blank lines may be left between, and Check reads nothing from here
        end(key, heading, f'=ARRAYFORMULA(MAX(1,MAX(IFERROR(({cells}<>"")*ROW({cells}),0))-1))')
    who, amount, done = key(pl('A')), pl('D'), f'({pl("E")}=TRUE)'
    block(['Line red'], column('Line red', f'IF(({pl("J")}="")+(LEFT({pl("J")},2)="OK"),"",IFERROR({who}))', pl('A')))
    line('Line who', who)
    last_line('plan', 'Last plan line', 'Line who')
    line('Line job', f'{who}&"|"&{text(pl("B"))}')
    line('Line key', f'{who}&"|"&{text(pl("B"))}&"|"&{text(pl("C"))}')

    # which line each payment counts on: the same name, else the line for anyone, else for a payment with no name the only line
    per_row('Row job', f'IF({used("Cost")}=0,"",{used("Who")}&"|"&TRIM({used("Category")}))')
    job = used('Row job')
    first, final = (f'XMATCH({job},{some("Line job", "plan")},0,{way})' for way in (1, -1))
    per_row('Plan line', f'IF({job}="",0,IFNA(XMATCH({job}&"|"&{used("Payee")},{some("Line key", "plan")}),IFNA(XMATCH({job}&"|",{some("Line key", "plan")}),'
                         f'IF({used("Payee")}="",IFNA(IF({first}={final},{first},0),0),0))))')
    # a payment of a job that has a plan, on none of its lines
    per_row('Outside', f'IF(({used("Cost")}<>0)*({used("Plan line")}=0)*ISNUMBER(XMATCH({used("Who")},{some("Line who", "plan")})),1,0)')
    per_row('Outside cost', f'IF({used("Outside")}=1,{used("Cost")},0)')  # apart, because SUMIFS does not take a column of names

    line('Line paid', f'ROUND(SUMIF({w("Plan line")},ROW({pl("A")})-{PLAN_HEAD},{w("Cost")}),2)')
    paid_line = aligned('Line paid')
    spent_up = f'({amount}="")+{done}'  # nothing more to pay: the line costs what was paid
    line('Line left', f'IF({spent_up},0,IF({amount}>{paid_line},ROUND({amount}-{paid_line},2),0))')
    line('Line cost', f'IF({spent_up},{paid_line},IF({amount}>{paid_line},{amount},{paid_line}))')
    line('Line blank', f'IF({amount}="",1,0)')
    line('Line plan', number(amount))
    line('Line one', '1')  # summed to count lines: an upload cuts an array of COUNTIF down to one cell

    # a job's figures, beside each project in Party. Blank where they would mislead: no line, or a line with no amount
    who = side('Party')
    job = lambda name, value: block([name], column(name, f'IF({who}="","",{value})', p('A')))  # ROW takes a real range, not a cut one
    of_lines = lambda name: f'SUMIF({lines("Line who")},{who},{lines(name)})'
    of_rows = lambda name: f'SUMIF({w("Who")},{who},{w(name)})'
    job('Job lines', of_lines('Line one'))
    job('Job blanks', of_lines('Line blank'))
    planned = f'{side("Job lines")}>0'
    job('Job planned', f'IF(({planned})*({side("Job blanks")}=0),ROUND({of_lines("Line plan")},2),"")')
    job('Job expected', f'IF({planned},ROUND({of_lines("Line cost")}+{of_rows("Outside cost")},2),"")')
    job('Job still', f'IF({planned},ROUND({of_lines("Line left")},2),"")')
    fees = '+'.join(f'SUMIF({w("Part")},{who}&"|{name}",{w("Received")})' for name in RECEIPTS[:2])
    job('Job untaken', f'LET(held,{fees}-{of_rows("Fee")},IF(held>0,ROUND(held,2),0))')
    job('Job free', f'IF({planned},ROUND({of_rows("Credit")}-{of_rows("Debit")}-{side("Job untaken")}-{side("Job still")},2),"")')
    this_month = 'TODAY()-DAY(TODAY())+1'
    block(['Months'], f'={{"Months";SORT(UNIQUE({{{this_month};IFERROR(FILTER({w("Month")},ISNUMBER({w("Month")})),{this_month})}}),1,FALSE)}}')
    for r in range(2, 200):
        tabs['Workings'][f'{W["Months"]}{r}'].number_format = MONTH
    end('category', 'Category end', f'=COUNTA({w("Category list")})')  # the list has no gaps
    category = to('Category list', 'category')
    spent_in = lambda month: f'SUMIF(IF({used("Month")}={month},{used("Category")},""),{category},{used("Spent")})'
    each = lambda name, value: block([name], column(name, value, category))
    limit = to('Category limit', 'category')
    over = lambda spent: f'IF(ISNUMBER({limit}),IF({spent}>{limit},ROUND({spent}-{limit},2),""),"")'
    each('Category month', f'IF({category}="",0,ROUND({spent_in("Monthly!$B$5")},2))')
    each('Category over', over(to('Category month', 'category')))
    # Home speaks of this month, whatever month Monthly shows
    each('Category now', f'IF({category}="","",{over(f"ROUND({spent_in(this_month)},2)")})')
    # in Lists, because home() cannot know the columns of Workings
    name, now = (f'Workings!${W[n]}$2:${W[n]}${END}' for n in ('Category list', 'Category now'))
    tabs['Lists']['H1'] = 'Over this month'
    # row 1 too: a column formula that fails shows its error there and leaves the rest blank
    every = f'Workings!${W["Category now"]}$1:${W["Category now"]}${END}'
    fault = '"The limits line could not be worked out. Check the Categories and Monthly tabs."'
    tabs['Lists']['H2'] = (f'=IF(ISERROR(Workings!{W["Category list"]}1)+ISERROR(SUM({every})),{fault},IF(SUM({every})=0,"",'
                           f'IFERROR("Over this month\'s limit: "&TEXTJOIN(", ",TRUE,ARRAYFORMULA(LET(over,SORT(FILTER({{{name},{now}}},ISNUMBER({now})),2,FALSE),'
                           f'INDEX(over,,1)&" by "&TEXT(INDEX(over,,2),"{MONEY}")))),{fault})))')

    # names to suggest under Paid to. XMATCH ignores capitals, so a name keeps the way it was first typed
    payee = w('Payee')
    named = f"'{PLAN}'!$C${PLAN_HEAD + 1}:$C${PLAN_END}"
    block(['Payee list'], f'={{"Payee list";IFERROR(LET(both,VSTACK(IFERROR(FILTER({payee},ROW({payee})>1),""),ARRAYFORMULA(IFERROR(TRIM({named})))),'
                          f'all,FILTER(both,both<>""),FILTER(all,XMATCH(all,all)=SEQUENCE(ROWS(all)))),"")}}')

    # People: the names paid, or on a good plan line. A name is summed by its place in this list, never by itself
    line('Line payee', text(pl('C')))
    offered = lines('Payee list')
    block(['Person'], f'={{"Person";IFERROR(FILTER({offered},{offered}<>"",'
                      f'ISNUMBER(XMATCH({offered},{payee}))+ISNUMBER(XMATCH({offered},{lines("Line payee")}))),"")}}')
    place = lambda name: f'IF({name}="",0,IFNA(XMATCH({name},{lines("Person")}),0))'
    line('Line person', place(text(pl('C'))))
    # a payment with no name that counts on a line is for the name on that line. A No payment row is not a payment: a share of
    # a salary already counted where the salary was paid
    paid_to = used('Payee')
    per_row('Row person', f'IF({paid_to}="",IF({used("Unpaid share")}=1,0,XLOOKUP({used("Plan line")},SEQUENCE({ends["plan"]}),{some("Line person", "plan")},0)),{place(paid_to)})')

    # beside each line of Due. What was received for a purpose fills its lines by due date, then line order; no date comes last
    du = lambda c: f"'{DUE}'!${c}${DUE_HEAD}:${c}${DUE_END}"
    due = lambda name, value: line(name, value, du)
    mine = lambda name: aligned(name, du)
    due('Due who', key(du('A')))
    last_line('due', 'Last Due line', 'Due who')
    due('Due for', text(du('B')))
    due('Due job', f'{key(du("A"))}&"|"&{text(du("B"))}')  # as Part in the ledger
    due('Due day', f'IF({du("D")}="","",{du("D")})')
    due('Due amount', number(du('C')))
    due('Due order', f'IF({du("D")}="",100000,{du("D")})*10000+ROW({du("A")})')
    # MAP: SUMIFS does not take a column of criteria here
    before = (f'MAP({mine("Due job")},{mine("Due order")},LAMBDA(job,place,SUMIFS({some("Due amount", "due")},{some("Due job", "due")},job,'
              f'{some("Due order", "due")},"<"&place)))')
    due('Due got', f'LET(spare,SUMIF({w("Part")},{mine("Due job")},{w("Received")})-{before},'
                   f'IF(spare>{mine("Due amount")},{mine("Due amount")},IF(spare>0,ROUND(spare,2),0)))')
    due('Due left', f'ROUND({mine("Due amount")}-{mine("Due got")},2)')
    owed, day = mine('Due left'), mine('Due day')
    due('Due status', choose((f'{owed}=0', '"Paid"'), (f'{day}=""', '"No date"'), (f'{day}<TODAY()', '"Overdue"'),
                             (f'{day}<=TODAY()+6', '"Due this week"'), last='"Later"'))
    rs = f'TEXT({owed},IF({owed}=ROUND({owed},0),"{WHOLE}","{MONEY}"))'
    when = f'IF({day}="","is due",IF({day}<TODAY(),"was","is")&" due on "&TEXT({day},"dd-mmm-yyyy"))'
    name = about(mine("Due who"), "Party name")
    words = (f'"Hello"&IF({name}="",""," "&{name})&", a gentle reminder: "&{mine("Due for")}&" of Rs "&{rs}'
             f'&" for your project "&{when}&". Thank you."')
    due('Due link', f'IF({owed}=0,"","https://wa.me/"&{about(mine("Due who"), "Party phone")}&"?text="&ENCODEURL({words}))')

    # the right half of Entries: what the client tabs paid or received
    out = f'{w("From")}<>""'
    ws['N1'] = 'Typed in the client tabs'
    ws['O1'] = f'=ARRAYFORMULA(VSTACK({heads([*SHOWN, "Paid to"])},' + or_blank(by_date(
        [w('Date'), w('Description'), about(w('Who'), 'Project list'), w('Category'), f'IF({out},"",{w("Moved")})', f'IF({out},{w("Moved")},"")',
         f'IF({out},{w("From")},{w("To")})', f'IF({out},{w("To")},"")', f'IF({w("Margin")}=0,"",{w("Debit")})', w('Payee')],
        w, f'{w("Typed in")}="Client tab"', f'({w("From")}<>"")+({w("To")}<>"")'), len(SHOWN) + 1) + '))'

    # ---- Categories, Real balance
    ws = tabs['Categories']
    ws.append(['Name', 'Group', 'Monthly limit'])
    for g, items in GROUPS.items():
        for name in items:
            ws.append([name, g])
    fixed = lambda items: '0+' + '+'.join(f'({text("A:A")}="{x}")' for x in items)
    # IFERROR, cell by cell: a limit typed as a broken formula must not take the category with it
    ws['D1'] = column('Check', checked(['A:A', 'B:B'], ['C:C'], choose(
        (f'{text("A:A")}=""', '"Enter a name."'),
        ('REGEXMATCH(A:A&"","[*?~|]")', '"Use only letters, digits and spaces in the name."'),
        (f'XMATCH({text("A:A")},{text("A:A")})<>ROW(A:A)', '"This name is already used above."'),
        (f'ISNA(XMATCH({text("B:B")},Lists!$F$2:$F${len(GROUPS) + 1}))', '"Choose a group from the list."'),
        (f'({text("B:B")}="Client receipt")<>(({fixed(RECEIPTS)})>0)', f'"Client receipts are {", ".join(RECEIPTS)} and no others."'),
        (f'({text("B:B")}="Fee")<>(({fixed([FEE])})>0)', f'"{FEE} is the only category in the group Fee."'),
        # remarks, never red: a mistake in a limit must not change what any row counts as
        (f'IF(ISERROR(C:C),TRUE,{bad_amount("C:C")})', '"OK. Type the monthly limit as a plain number, not below zero. Until then there is no limit."'),
        (f'IF(C:C="",FALSE,(({text("B:B")}="Client receipt")+({text("B:B")}="Fee")+({text("B:B")}="Firm income"))>0)', '"OK. A limit works only for spending."'),
        last='"OK"')), 'A:A')
    balance = lambda acc: f'SUMIF({w("To")},{acc},{w("Moved")})-SUMIF({w("From")},{acc},{w("Moved")})'
    ws = tabs['Real balance']
    ws.append(['Account', 'Opening balance', 'Opening date', 'Real balance', 'Date checked', 'Balance here that day', 'Difference', 'What it means', 'Check'])
    for r, acc in enumerate(ACCOUNTS, 2):
        ws[f'A{r}'] = acc
        ready = f'(I{r}="OK")*(D{r}<>"")'
        on_day = lambda c: f'SUMIFS({w("Moved")},{w(c)},A{r},{w("Date")},"<="&E{r})'
        ws[f'F{r}'] = f'=IF({ready},ROUND(B{r}+{on_day("To")}-{on_day("From")},2),"")'
        ws[f'G{r}'] = f'=IF({ready},ROUND(F{r}-D{r},2),"")'
        ws[f'H{r}'] = (f'=IF({ready},IF(G{r}=0,"Matches.",IF(G{r}>0,"The sheet shows more. A payment out may be missing.",'
                       '"The sheet shows less. Money in may be missing.")),"Type the real balance and the date you checked it.")')
        ws[f'I{r}'] = '=' + choose(
            (f'AND(B{r}<>"",NOT(ISNUMBER(B{r})))', '"Type the opening balance as a plain number."'),
            (f'AND(B{r}<>"",NOT(ISNUMBER(C{r})))', '"Enter the opening date."'),
            (f'AND(C{r}<>"",B{r}="")', '"Enter the opening balance, 0 if there was none."'),
            (f'AND(D{r}<>"",NOT(ISNUMBER(D{r})))', '"Type the real balance as a plain number."'),
            (f'AND(D{r}<>"",NOT(ISNUMBER(E{r})))', '"Enter the date you checked it."'),
            (f'AND(D{r}<>"",N(E{r})<N(C{r}))', '"The date checked is before the opening date."'),
            last='"OK"')
    opening = lambda r: f"IF(ISNUMBER('Real balance'!$C${r}),N('Real balance'!$B${r}),0)"

    # ---- the pages
    for r, acc in enumerate(ACCOUNTS, 2):
        account_tab(tabs[acc], acc, w, about, opening(r), f"'Real balance'!$C${r}", balance)
    info_tab(tabs[INFO], w, side)
    plan_tab(tabs[PLAN], w, about, group, aligned)
    people_tab(tabs[PEOPLE], w, about, lines)
    due_tab(tabs[DUE], w, aligned)
    statement_tab(tabs[STATEMENT], w, about, lines)
    bank_tab(tabs[BANK])
    for name in [*clients, TEMPLATE]:
        client_tab(tabs[name], w, about, group, paid, lines)
    monthly_tab(tabs['Monthly'], w)
    help_tab(tabs['Help'])
    style(tabs, W, [*clients, TEMPLATE])
    # an upload drops blank rows past 1,000, and then inserts rows inside every range that reaches past them. A value keeps
    # both tabs long enough: an unticked Done box leaves its line empty
    tabs[PLAN][f'E{PLAN_END}'] = False
    tabs[DUE][f'K{DUE_END}'] = 0  # beside the columns, not shown
    tabs[DUE][f'K{DUE_END}'].number_format = ';;;'
    tabs['Workings'].cell(ROOM, len(W) + 1, 0)
    if case:
        fill(tabs, case, clients)
        test_tab(wb.create_sheet('Test', 0), case, W)
    return wb


def by_date(columns, w, *tests, latest=None):
    """Rows of the ledger that pass the tests, by date and then in the order they were typed. latest: only the last so many."""
    n = len(columns)
    rows = f'FILTER({{{",".join([*columns, "ROW(" + w("Date") + ")"])}}},ISNUMBER({w("Date")}),{",".join(tests)})'
    if latest:
        rows = f'ARRAY_CONSTRAIN(SORT({rows},1,FALSE,{n + 1},FALSE),{latest},{n + 1})'
    return f'ARRAY_CONSTRAIN(SORT({rows},1,TRUE,{n + 1},TRUE),{STEPS},{n})'


def running(heading, area, counts, plus, minus):
    """A running total beside a list, from the heading row down. Rows that do not count stay blank."""
    change = f'IF({counts},{number(plus)}-{number(minus)},0)'
    return (f'=ARRAYFORMULA(LET(counts,{counts},total,SCAN(0,{change},LAMBDA(so_far,change,so_far+change)),'
            f'IF(ROW({area})=MIN(ROW({area})),"{heading}",IF(counts,ROUND(total,2),))))')


def account_tab(ws, acc, w, about, opening, opening_day, balance):
    """The client's own columns, all from one formula. The first line is the opening balance."""
    ws['A1'], ws['A2'] = 'Cash Balance' if acc == 'Cash' else f'{acc} Account', f"='{INFO}'!A2"
    ws['A3'], ws['B3'] = 'Balance now', f'=ROUND({opening}+{balance(chr(34) + acc + chr(34))},2)'
    out, name = f'({w("From")}="{acc}")', about(w('Who'), 'Party name')
    came, went = f'IF({out},"",{w("Moved")})', f'IF({out},{w("Moved")},"")'
    day, first_in, first_out = f'IF({opening_day}="","",{opening_day})', f'IF({opening}<0,"",{opening})', f'IF({opening}<0,-{opening},"")'
    if acc == 'Cash':
        heads = ['Date', 'Client Name', 'Description', 'Source', 'Destination', 'Credit', 'Debit', 'Total']
        columns = [w('Date'), name, w('Description'), f'IF({out},"Cash",IF({w("From")}="",{name},{w("From")}))',
                   f'IF({out},{w("To")},"Cash")', came, went]
        first, order = [day, '""', '"Brought Forward"', '""', '"Cash"', first_in, first_out], ('lines', 'total')
        change = 'INDEX(lines,,6)', 'INDEX(lines,,7)'
    else:
        heads = ['Date', 'Description', 'Debit', 'Credit', 'Balance', 'Client Name', 'Category']
        columns = [w('Date'), w('Description'), went, came, name, w('Category')]
        first, order = [day, '"Brought Forward"', first_out, first_in, '""', '""'], ('CHOOSECOLS(lines,1,2,3,4)', 'total', 'CHOOSECOLS(lines,5,6)')
        change = 'INDEX(lines,,4)', 'INDEX(lines,,3)'
    for c, h in enumerate(heads, 1):
        ws.cell(5, c, h)
    plus, minus = change
    rows = by_date(columns, w, f'{out}+({w("To")}="{acc}")')
    ws['A6'] = (f'=ARRAYFORMULA(LET(first,{{{",".join(first)}}},all,VSTACK(first,{or_blank(rows, len(columns))}),'
                f'lines,FILTER(all,(INDEX(all,,1)<>"")+(SEQUENCE(ROWS(all))=1)>0),'
                f'total,ROUND(SCAN(0,{number(plus)}-{number(minus)},LAMBDA(so_far,change,so_far+change)),2),HSTACK({",".join(order)})))')


def info_tab(ws, w, side):
    automatic = [*(f"'{PLAN}'!{c}{PLAN_HEAD}" for c in 'GHIJ'), *(f"'{DUE}'!{c}{DUE_HEAD}" for c in 'FGHIJ')]
    columns = {'Entries': ['Entries!M1', 'Entries!O1'], PLAN: automatic[:4], DUE: automatic[4:], INFO: [f'{c}{INFO_HEAD}' for c in 'STUW'],
               'Categories': ['Categories!D1'], **{a: [f'{a}!A6'] for a in ACCOUNTS}}
    errors = lambda cells: '+'.join(f'ISERROR({c})' for c in cells)
    broken = errors([c for cells in columns.values() for c in cells] + [f'{w(x).split(":")[0]}1' for x in ('Tab party', 'Date')])
    where = ','.join(f'IF({errors(cells)},"{tab}","")' for tab, cells in columns.items())
    rows = {'Entries': '(COUNTIF(Entries!M:M,"?*")-1-COUNTIF(Entries!M:M,"OK*"))',
            'client tabs': f'(COUNTIF({w("Tab party")},"#*")-COUNTIF({w("Tab check")},"OK*"))',
            INFO: f'(COUNTIF(W{INFO_HEAD}:W{END},"?*")-1-COUNTIF(W{INFO_HEAD}:W{END},"OK*"))',
            'Categories': '(COUNTIF(Categories!D:D,"?*")-1-COUNTIF(Categories!D:D,"OK*"))',
            'Real balance': "(3-COUNTIF('Real balance'!I2:I4,\"OK*\"))"}
    for tab, head, end in ((PLAN, PLAN_HEAD, PLAN_END), (DUE, DUE_HEAD, DUE_END)):
        cells = f"'{tab}'!J{head}:J{end}"
        rows[tab] = f'(COUNTIF({cells},"?*")-1-COUNTIF({cells},"OK*"))'
    unpaid = f'COUNTIF({w("Tab check")},"{NO_ACCOUNT}")'
    ws['A1'] = 'Project Information'
    checks = f'W{INFO_HEAD + 1}:W{END}'  # the Check column is far to the right, so the first problem is told at the top
    why = f'IFERROR(INDEX(FILTER({checks},{checks}<>"",LEFT({checks},2)<>"OK"),1),"")'
    ws['A2'] = (f'=IF({broken}>0,"Totals are wrong: something was typed over an automatic column"&LET(at,TEXTJOIN(", ",TRUE,{where}),IF(at="",""," in "&at))&". Undo it, or clear those cells below the heading.",'
                f'IF({"+".join(rows.values())}=0,IF({unpaid}=0,"Every row is OK.","The accounts are not complete. Rows in the client tabs with no Paid from: "&{unpaid}&"."),"Red rows are left out of the totals until they are fixed. Red rows in "&'
                + '&'.join(f'IF({n}=0,"","{name}: "&{n}&". ")' for name, n in rows.items()) + f'&{why}))')
    top = [(f'{acc} balance', f'={acc}!B3') for acc in ACCOUNTS] + [
        ('All accounts', '=ROUND(SUM(A5:C5),2)'), ('Money left for all clients', f'=ROUND(SUM({w("Credit")})-SUM({w("Debit")}),2)'), ("Firm's own money", '=ROUND(D5-E5,2)')]
    for c, (h, f) in enumerate(top, 1):
        ws.cell(4, c, h), ws.cell(5, c, f)
    for c, h in ((5, 'Design Fees'), (8, 'Execution Fees'), (11, 'Project Fees'), (14, 'In total'), (19, PLAN)):
        ws.cell(INFO_HEAD - 1, c, h)
    for c, h in zip('ABCDEHKVY', ['Project No', 'Client Name', 'Status', 'Tab name', 'Quote', 'Quote', 'Quote', 'Notes', 'Phone']):
        ws[f'{c}{INFO_HEAD}'] = h
    area = lambda c: f'${c}${INFO_HEAD}:${c}${END}'
    shown = f'({side("Project filled")}=1)*({side("Project problem")}="")'
    each = lambda heading, value: column(heading, f'IF({shown},ROUND({value},2),)', area('A'))
    who = f'"#"&UPPER({text(area("A"))})'
    got = lambda name: f'SUMIF({w("Part")},{who}&"|{name}",{w("Received")})'
    for name, q, r, left in zip(RECEIPTS, 'EHK', 'FIL', 'GJM'):
        ws[f'{r}{INFO_HEAD}'] = each('Payment Received', got(name))
        ws[f'{left}{INFO_HEAD}'] = each('Balance', f'{number(area(q))}-{got(name)}')
    received = f'SUMIF({w("Who")},{who},{w("Received")})'
    for c, h, f in (('N', 'Amount Received', received),
                    ('O', 'Balance to come', '+'.join(number(area(q)) for q in 'EHK') + f'-{received}'),
                    ('P', 'Money left', f'SUMIF({w("Who")},{who},{w("Credit")})-SUMIF({w("Who")},{who},{w("Debit")})'),
                    ('Q', 'Margin so far', f'SUMIF({w("Who")},{who},{w("Margin")})'),
                    ('R', 'Fee taken', f'SUMIF({w("Who")},{who},{w("Fee")})')):
        ws[f'{c}{INFO_HEAD}'] = each(h, f)
    job = lambda name: f'XLOOKUP({who},{w("Party")},{w(name)},"")'
    quote, cost = number(area('K')), job('Job expected')
    for c, h, test, value in (('S', 'Expected profit', f'({quote}>0)*ISNUMBER({cost})', f'ROUND({quote}-{cost},2)'),
                              ('T', 'Still to pay', f'ISNUMBER({job("Job still")})', job('Job still')),
                              ('U', 'Free after paying', f'ISNUMBER({job("Job free")})', job('Job free'))):
        ws[f'{c}{INFO_HEAD}'] = column(h, f'IF({shown},IF({test},{value},""),)', area('A'))
    ws[f'W{INFO_HEAD}'] = column('Check', f'IF({side("Project filled")}=0,,IF({side("Project problem")}<>"",{side("Project problem")},'
                                 f'IF({side("Tab problem")}<>"",{side("Tab problem")},IF(ISERROR({area("Y")}),{BAD_PHONE},IF(ISERROR({area("V")}),{BAD_NOTE},"OK")))))', area('A'))


def status_line(check, headings, left_out):
    """A2 of a tab of typed lines: how many are red, or that something was typed over an automatic column."""
    red = f'COUNTIF({check},"?*")-1-COUNTIF({check},"OK*")'
    return ('=IF(' + '+'.join(f'ISERROR({c})' for c in headings) + '>0,"Something was typed over an automatic column. Undo it, or clear those cells below the heading.",'
            f'IF({red}=0,"Every line is OK.","{left_out}: "&({red})&"."))')


def due_tab(ws, w, aligned):
    """One line per expected client payment. A to E are typed; F to J are each one formula in the heading row."""
    area = lambda c: f'${c}${DUE_HEAD}:${c}${DUE_END}'
    client, what, amount, day, check = map(area, 'ABCDJ')
    ws['A1'] = DUE
    ws['A2'] = status_line(check, [f'{c}{DUE_HEAD}' for c in 'FGHIJ'], 'Red lines are left out')
    for label, value, status in (('A3', 'B3', 'Overdue'), ('C3', 'D3', 'Due this week')):
        ws[label], ws[value] = status, f'=ROUND(SUMIF({w("Due status")},"{status}",{w("Due left")}),2)'
    for c, h in enumerate(DUE_TYPED, 1):
        ws.cell(DUE_HEAD, c, h)
    good = f'LEFT({check},2)="OK"'
    for c, h, name in (('F', 'Received', 'Due got'), ('G', 'Still due', 'Due left'), ('H', 'Status', 'Due status')):
        ws[f'{c}{DUE_HEAD}'] = column(h, f'IF({good},{aligned(name, area)},)', area('A'))
    link = aligned('Due link', area)
    ws[f'I{DUE_HEAD}'] = column('Message', f'IF({good},IF({link}="","",HYPERLINK({link},"WhatsApp")),)', area('A'))
    ws[f'J{DUE_HEAD}'] = '=ARRAYFORMULA(LET(' + ','.join([
        f'who,{key(client)}',
        f'IF(ROW({client})=MIN(ROW({client})),"Check",' + checked([client, what, amount, day], [area('E')], choose(
            (f'(who="")+ISNA(XMATCH(who,{w("Party")}))', f'"Choose a client that is in {INFO} and OK there."'),
            (f'ISNA(XMATCH({text(what)},{{{",".join(chr(34) + r + chr(34) for r in RECEIPTS)}}}))', f'"Choose {", ".join(RECEIPTS[:2])} or {RECEIPTS[2]}."'),
            (f'IF(ISNUMBER({amount}),({amount}<=0)+(ABS({amount}-ROUND({amount},2))>0.00001)>0,TRUE)', '"Type the amount as a number above zero, with at most two decimals."'),
            (f'({day}<>"")*IF(ISNUMBER({day}),(({day}<36526)+({day}>=100000)+({day}<>INT({day})))>0,TRUE)', '"Enter a real date, such as 5-Dec-2026, or leave it blank."'),
            (f'ISERROR({area("E")})', BAD_NOTE),
            last='"OK"')) + ')']) + '))'


def statement_tab(ws, w, about, lines):
    """B1 and B3 are typed; the rest is one formula. It reads only quotes, receipts and the lines of Due, never their notes."""
    who = f'LET(chosen,$B$3,{key("chosen")})'
    known = f'(LEN($B$3)>0)*ISNUMBER(XMATCH({who},{w("Party")}))'
    ws['A1'], ws['A2'], ws['B2'], ws['A3'] = 'From', 'Date', '=TODAY()', 'Client'
    name = about(who, 'Party name')
    ws['A4'] = f'=IF({known},TRIM("Statement for "&{name}),"Choose the client.")'
    quotes = ','.join(about(who, f'{r.split()[0]} quote', '0') for r in RECEIPTS)
    received = ','.join(f'SUMIF({w("Part")},{who}&"|{r}",{w("Received")})' for r in RECEIPTS)
    row = lambda *cells: '{' + ','.join(f'"{c}"' for c in cells) + '}'
    paid = by_date([w('Date'), w('Category'), w('Received')], w, f'{w("Who")}={who}', f'{w("Group")}="Client receipt"')
    owed = (f'ARRAY_CONSTRAIN(SORT(FILTER({{{",".join(lines(f"Due {n}") for n in ("day", "for", "left", "order"))}}},'
            f'{lines("Due who")}={who},{lines("Due left")}<>0),4,TRUE),{ROOM},3)')
    ws['A5'] = (f'=ARRAYFORMULA(IF({known},LET(quoted,{{{quotes}}},got,{{{received}}},'
                f'fees,{{{";".join(chr(34) + r + chr(34) for r in RECEIPTS)}}},'
                f'IFNA(VSTACK({row("Fees", "Quoted", "Received", "Balance to come")},'
                'HSTACK(fees,TRANSPOSE(quoted),TRANSPOSE(ROUND(got,2)),TRANSPOSE(IF(quoted=0,"",ROUND(quoted-got,2)))),'
                'HSTACK("Total",ROUND(SUM(quoted),2),ROUND(SUM(got),2),'
                # money received for a purpose with no quote would leave a total that does not add up
                'IF(SUMPRODUCT((quoted=0)*(ROUND(got,2)<>0)),"",ROUND(SUM(IF(quoted=0,0,quoted-got)),2))),'
                f'"",{row("Payments received")},{row("Date", "For", "Amount")},{or_blank(paid, 3, "None yet.")},'
                f'"",{row("Still to pay")},{row("Due date", "For", "Amount")},{or_blank(owed, 3, "No instalment is listed as due.")}),"")),""))')
    ws['F1'] = ('To send this as a PDF: select columns A to D, then File > Download > PDF. '
                'Choose Selected cells and Fit to width. Check the page before you send it.')
    missing = ';'.join(f'"{r.split()[0]} quote"' for r in RECEIPTS)
    ws['F6'] = (f'=IFERROR("No total balance: type the "&TEXTJOIN(" and the ",TRUE,FILTER({{{missing}}},B6:B8=0,C6:C8<>0))'
                f'&" for this client in {INFO}.","")')
    ws.print_area = f'A1:D{STATEMENT_END}'
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth, ws.page_setup.fitToHeight = 1, 0


def bank_tab(ws):
    """No formulas: the statement is pasted into A to D, and checkBank writes the rest."""
    ws['A1'], ws['A3'] = BANK, 'Account'
    ws['A2'] = 'Choose the account, paste the bank statement from row 6, then press Check the statement.'
    ws['G4'] = 'In the sheet, not at the bank'
    for c, h in enumerate(['Date', 'Description', 'Withdrawn', 'Deposited', 'Result', None, 'Date', 'Description', 'Out', 'In'], 1):
        ws.cell(5, c, h)


def plan_tab(ws, w, about, group, aligned):
    """One line per client, trade and person. A to F are typed; G to J are each one formula in the heading row."""
    area = lambda c: f'${c}${PLAN_HEAD}:${c}${PLAN_END}'
    check = area('J')
    ws['A1'] = PLAN
    ws['A2'] = status_line(check, [f'{c}{PLAN_HEAD}' for c in 'GHIJ'], 'Red lines are left out of the plan')
    ws['A3'], ws['B3'] = 'Still to pay, all jobs', f'=ROUND(SUM({w("Line left")}),2)'
    ws['C3'] = f'=LET(n,COUNTIF({w("Outside")},1),IF(n=0,"","Payments not in the plan: "&n&". See People."))'
    for c, h in enumerate(PLANNED, 1):
        ws.cell(PLAN_HEAD, c, h)
    good = f'LEFT({check},2)="OK"'
    for c, h, name in (('G', 'Paid', 'Line paid'), ('H', 'Still to pay', 'Line left')):
        ws[f'{c}{PLAN_HEAD}'] = column(h, f'IF({good},{aligned(name)},)', area('A'))
    amount, so_far = area('D'), aligned('Line paid')
    ws[f'I{PLAN_HEAD}'] = column('Over plan', f'IF({good},IF({amount}="",,IF({so_far}>{amount},ROUND({so_far}-{amount},2),)),)', area('A'))
    client, trade, person, done = area('A'), area('B'), area('C'), area('E')
    spending = '{' + ','.join(f'"{g}"' for g in ('Labour', 'Materials', 'Company', 'Personal', UNSORTED)) + '}'
    ws[f'J{PLAN_HEAD}'] = '=ARRAYFORMULA(LET(' + ','.join([
        f'who,{key(client)}', f'full,who&"|"&{text(trade)}&"|"&{text(person)}', f'kind,{group(text(trade))}',
        # a Done box that was ticked and unticked holds FALSE: the line is still empty
        f'IF(ROW({client})=MIN(ROW({client})),"Check",IF(ISERROR({done}),{BROKEN},' + checked([client, trade, person, amount], [area('F')], choose(
            (f'(who="")+ISNA(XMATCH(who,{w("Party")}))', f'"Choose a client that is in {INFO} and OK there."'),
            (f'ISNA(XMATCH(kind,{spending}))', '"Choose a trade: a spending category from the Categories tab."'),
            (bad_amount(amount), '"Type the plan amount as a plain number, not below zero."'),
            (f'XMATCH(full,full)<>ROW({client})-{PLAN_HEAD - 1}', '"This client, trade and person is already on a line above."'),
            (f'ISERROR({area("F")})', BAD_NOTE),
            (f'{amount}=""', '"OK. Type the plan amount when you know it. Until then only what is paid counts."'),
            last='"OK"'), also=f'({done}<>TRUE)') + '))']) + '))'


def people_tab(ws, w, about, lines):
    """Nothing is typed here. It is apart from the Job plan because a filter there hides whole rows."""
    ws['A1'] = PEOPLE
    ws['A2'] = (f'=IF(ISERROR(A{PLAN_HEAD})+ISERROR(E{PLAN_HEAD}),"Something was typed over an automatic list. Undo it, or clear those cells below the heading.",'
                '"Every name paid or planned, and every payment not in the plan.")')
    listed = lines('Person')
    total = lambda by, what: f'ROUND(SUMIF({by},at,{what}),2)'
    people = (f'LET(names,FILTER({listed},{listed}<>""),at,SEQUENCE(ROWS(names)),SORT({{names,{total(w("Row person"), w("Paid out"))},'
              f'{total(lines("Line person"), lines("Line left"))}}},3,FALSE,1,TRUE))')
    outside = by_date([w('Date'), w('Description'), about(w('Who'), 'Project list'), w('Category'), w('Payee'), w('Cost')], w, f'{w("Outside")}=1')
    for c, heads, rows, none in (('A', ['Name', 'Paid', 'Still to pay'], people, 'No names yet.'),
                                 ('E', ['Date', 'Description', 'Client', 'Category', 'Paid to', 'Amount'], outside, 'Every payment is in the plan.')):
        names = ','.join(f'"{h}"' for h in heads)
        ws[f'{c}{PLAN_HEAD}'] = f'=ARRAYFORMULA(VSTACK({{{names}}},{or_blank(rows, len(heads), none)}))'


def client_tab(ws, w, about, group, paid, lines):
    """Every formula reads the project chosen in this tab's own B3, so a duplicate of the tab works for another project."""
    who = f'LET(chosen,$B$3,{key("chosen")})'
    name, known = about(who, 'Party name'), f'(LEN($B$3)>0)*ISNUMBER(XMATCH({who},{w("Party")}))'
    ws['A1'] = f'=IF({known},{name}&" Execution expenses","Execution expenses")'
    ws[f'{letter(LISTS[1])}1'] = f'=IF({known},{name}&" Material expenses","Material expenses")'
    for start, what in zip(LISTS[2:], ['Labour and execution, typed in Entries', 'Material, typed in Entries', 'Typed in Entries']):
        ws[f'{letter(start)}1'] = what
    area = lambda c: f'${c}${HEAD}:${c}${END}'
    counted = f'SUMIF({w("Tab party")},{who},{w("Tab credit")})+SUMIF({w("Tab party")},{who},{w("Tab debit")})'
    checks = [in_list(n, 'Check') for n in (0, 1)]
    red = '+'.join(f'COUNTIF({area(c)},"?*")-1-COUNTIF({area(c)},"OK*")' for c in checks)
    unpaid = '+'.join(f'COUNTIF({area(c)},"{NO_ACCOUNT}")' for c in checks)
    amounts = [in_list(n, h) for n in (0, 1) for h in ('Credit', 'Debit')]
    typed_in = ','.join(map(area, amounts))
    # shortcut: a tab cannot read its own name, so it compares its amounts with those gathered for the project. An exact copy
    # of a client's tab passes until something in it changes; only a script could tell them apart
    below = 'COUNT(' + ','.join(f'INDIRECT("{a}{HEAD + 1}:{b}")' for a, b in (amounts[:2], amounts[2:])) + f')>COUNT({typed_in})'
    ws['A2'] = '=' + choose(
        ('$B$3=""', '"Choose the project below. Nothing typed here counts until then."'),
        (f'({known})=0', f'"This project is not in {INFO}, or is not OK there."'),
        ('+'.join(f'ISERROR({c}{HEAD})' for c in [in_list(n, h) for n in (0, 1) for h in ('Balance', 'Check')] + [letter(s) for s in LISTS[2:]]) + '>0', '"Something was typed over an automatic column. Undo it, or clear those cells below the heading."'),
        (below, f'"Rows below row "&ROW($A${HEAD})+ROWS({area("A")})-1&" are not counted. Insert rows higher up in the list and move them there."'),
        (f'{about(who, "Party tab")}=""', f'"Not linked yet. If this stays for a minute, write the exact name of this tab in {INFO} under Tab name. Until then, rows typed here are not counted."'),
        # SUMIF, not SUM: an amount that is an error is its row's Check to report
        (f'ABS({"+".join(f"SUMIF({area(c)},{s})" for c in amounts for s in (chr(34) + ">0" + chr(34), chr(34) + "<0" + chr(34)))}-({counted}))>0.004',
         f'"Not linked yet. If this stays for a minute, write the exact name of this tab in {INFO} under Tab name. Until then, rows typed here are not counted."'),
        (f'{red}>0', f'"Red rows left out until they are fixed: "&({red})&"."'),
        (f'{unpaid}>0', f'"The accounts are not complete. Rows with no Paid from: "&({unpaid})&"."'),
        last='"Every row is OK."')
    ws['A3'], ws['C3'] = 'Project', '=IF($B$3="","Choose the project here.","")'
    for c, h in zip('BDEF', ['Fees', 'Quoted', 'Received', 'Balance to come']):
        ws[f'{c}5'] = h
    show = lambda value: f'=ARRAYFORMULA(IF({known},ROUND({value},2),""))'
    for r, (receipt, quote) in enumerate(zip(RECEIPTS, ['Design quote', 'Execution quote', 'Project quote']), 6):
        ws[f'B{r}'], ws[f'D{r}'] = receipt, show(about(who, quote, '0'))
        ws[f'E{r}'] = show(f'SUMIF({w("Part")},{who}&"|{receipt}",{w("Received")})')
    ws['B9'], ws['D9'], ws['E9'] = 'Total', show('SUM(D6:D8)'), show('SUM(E6:E8)')
    for r in range(6, 10):
        ws[f'F{r}'] = show(f'D{r}-E{r}')
    mine = lambda what: f'SUMIF({w("Who")},{who},{w(what)})'
    for r, (h, f) in enumerate([('Money left', f'{mine("Credit")}-{mine("Debit")}'), ('Margin so far', mine('Margin')), ('Fee taken', mine('Fee'))], 6):
        ws[f'G{r}'], ws[f'H{r}'] = h, show(f)
    ws['G5'], ws['H5'] = 'Everything, with Entries', 'Amount'
    for r, (h, what) in enumerate([('Spent on labour', 'Labour charge'), ('Spent on material', 'Material charge')], 9):
        ws[f'G{r}'], ws[f'H{r}'] = h, show(mine(what))
    for c, h in zip('LMNO', ['Instalments', 'Description', 'For', 'Amount']):
        ws[f'{c}5'] = h
    # the job's figures, worked out in Workings. Blank there stays blank here
    job = lambda name: about(who, name)
    quote = about(who, 'Project quote', '0')
    ws['I5'], ws['J5'] = PLAN, 'Amount'
    for r, h in enumerate(['Planned cost', 'Expected cost', 'Planned profit', 'Expected profit', 'Expected profit with fees', 'Still to pay', 'Fees not taken yet'], 6):
        ws[f'I{r}'] = h
    cell = lambda value: f'=IF({known},{value},"")'
    ws['J6'], ws['J7'], ws['J11'], ws['J12'] = (cell(job(f'Job {n}')) for n in ('planned', 'expected', 'still', 'untaken'))
    for r, name in ((8, 'Job planned'), (9, 'Job expected')):
        ws[f'J{r}'] = cell(f'LET(q,{quote},cost,{job(name)},IF((q>0)*ISNUMBER(cost),ROUND(q-cost,2),""))')
    ws['J10'] = cell(f'IF(ISNUMBER(J9),ROUND(J9+{about(who, "Design quote", "0")}+{about(who, "Execution quote", "0")},2),"")')
    free = job('Job free')  # "" without a plan, or without a project: never below 0
    ws['I13'] = f'=LET(free,{free},IF(AND(ISNUMBER(free),free<0),"Short by","Free after paying"))'
    ws['J13'] = f'=LET(free,{free},IF(ISNUMBER(free),ABS(free),""))'
    blanks = job('Job blanks')
    note = f'IF({blanks}=0,"","Plan amounts are missing on "&{blanks}&IF({blanks}=1," line"," lines")&", so the real profit and free money will be lower.")'
    red_lines = (f'LET(n,COUNTIF({lines("Line red")},{who}),'
                 'IF(n=0,"","Red lines on the Job plan for this client, left out: "&n&"."))')
    ws['I4'] = cell(f'TEXTJOIN(" ",TRUE,IF({job("Job lines")}=0,"No job plan yet.",TEXTJOIN(" ",TRUE,IF({quote}>0,"","Add the project quote in {INFO}."),{note})),{red_lines})')
    this = f'(LEN($B$3)>0)*({w("Who")}={who})'
    ws['L6'] = '=ARRAYFORMULA(IFERROR(' + by_date([w('Date'), w('Description'), w('Category'), w('Credit')], w, this, f'{w("Group")}="Client receipt"',
                                                  f'{w("Credit")}>0', latest=8) + ',""))'
    ws['P5'] = f'=IF(COUNTIFS({w("Who")},{who},{w("Group")},"Client receipt",{w("Credit")},">0")>8,"The last 8. All are in the total.","")'

    for start, h in zip(LISTS, ['Labour and execution', 'Material', 'Labour and execution from Entries', 'Material from Entries']):
        ws[f'{letter(start)}{HEAD - 1}'] = f'{h} (Balance is for this list only)'
    ws[f'{letter(LISTS[4])}{HEAD - 1}'] = 'All rows typed in Entries for this client'
    for start in LISTS[:2]:
        c = [letter(start + i) for i in range(len(LIST) + 1)]
        for col, h in zip(c, LIST):
            if h != 'Balance':
                ws[f'{col}{HEAD}'] = h
        day, what, cat, credit, debit, total, choice, actual, payee, check = map(area, c)
        came = f'({credit}<>"")*(paid<>"No payment")'
        ws[f'{c[5]}{HEAD}'] = running('Balance', day, f'LEFT({check},2)="OK"', credit, debit)
        ws[f'{c[-1]}{HEAD}'] = '=ARRAYFORMULA(LET(' + ','.join([
            f'category,{text(cat)}', f'paid,{text(choice)}', f'kind,{group("category")}', f'account,{paid("paid", "B")}&""', f'into,{paid("paid", "C")}&""',
            f'IF(ROW({day})=MIN(ROW({day})),"Check",' + checked([day, cat, credit, debit, choice, actual, payee], [what], choose(
                *date_rules(day),
                *money_rules(credit, debit, 'Credit', 'Debit'),
                (f'(paid<>"")*ISNA(XMATCH(paid,Lists!$A$2:$A${len(PAID) + 1}))', '"Choose Paid from in the list."'),
                (f'(into<>"")*({credit}<>"")', '"For a credit, choose the account the money arrived in."'),
                (f'({day}<{opened("account")})+({day}<{opened("into")})',
                 '"This date is before the account\'s opening balance, which already includes it. Choose Before start."'),
                (f"(paid=\"Before start\")*(MAX('Real balance'!$C$2:$C$4)>0)*({day}>=MAX('Real balance'!$C$2:$C$4))",
                 '"Before start is only for dates before the opening balances. Choose the account."'),
                (f'({actual}<>"")*(({credit}<>"")+(into<>"")+(paid="No payment"))', '"Fill in Actually paid only for a debit that was paid to someone."'),
                (bad_amount(actual), '"Type Actually paid as a plain number, not below zero."'),
                ('(kind="Fee")*(account<>"")*(into="")', STRAY_FEE),
                ('(kind="Client receipt")*(paid="No payment")', '"Choose the account. A payment from or to the client moves money."'),
                ('paid=""', f'"{NO_ACCOUNT}"'),
                (f'(into<>"")*(category<>"")*(category<>"{FEE}")', IGNORED),
                ('(category<>"")*(kind="")*(into="")', remark(NOT_LISTED, 'TRUE', came)),
                ('(kind="Firm income")*(into="")', remark(NOT_FIT, 'TRUE', came)),
                (f'((category="")+(kind="{UNSORTED}"))*{came}', AS_RECEIPT),
                last='"OK"')) + ')']) + '))'
    # in the heading row, because deleting a row of the lists beside it must not delete this formula
    blank_zero = lambda value: f'IF({value}=0,"",{value})'
    # a row for Both is divided: Material amount in the material list, the rest of it in the labour list
    both = f'({w("Side")}="B")'
    labour = lambda c: f'{w(c)}-{both}*({w(c)}>0)*{w("Material")}'
    material = lambda c: f'IF({both},IF({w(c)}>0,{w("Material")},0),{w(c)})'
    paid_from = f'IF({w("From")}="",{w("To")},{w("From")}&IF({w("To")}="",""," to "&{w("To")}))'
    for start, side, amount in zip(LISTS[2:], ('L', 'M', None), (labour, material, w)):
        actual = f'IF({w("Margin")}=0,"",{w("Moved")})' if side is None else f'IF(({w("Margin")}=0)+{both},"",{w("Moved")})'
        wanted = [this, f'{w("Typed in")}="Entries"', *([f'({w("Side")}="{side}")+{both}'] if side else [])]
        rows = by_date([w('Date'), w('Description'), w('Category'), blank_zero(amount('Credit')), blank_zero(amount('Debit')), paid_from, actual, w('Payee')], w, *wanted)
        ws[f'{letter(start)}{HEAD}'] = (f'=ARRAYFORMULA(VSTACK({{{",".join(chr(34) + h + chr(34) for h in LIST)}}},LET(lines,{or_blank(rows, len(LIST) - 1)},'
                              f'total,ROUND(SCAN(0,{number("INDEX(lines,,4)")}-{number("INDEX(lines,,5)")},LAMBDA(so_far,change,so_far+change)),2),'
                              f'HSTACK(CHOOSECOLS(lines,1,2,3,4,5),IF(INDEX(lines,,1)="","",total),CHOOSECOLS(lines,6,7,8)))))')


def monthly_tab(ws, w):
    ws['A1'], ws['A2'] = 'Monthly', f"='{INFO}'!A2"
    ws['A4'], ws['C4'] = 'Month', 'Choose a month. Blank means this month.'
    ws['A5'], ws['B5'] = 'Showing', '=IF(B4="",TODAY()-DAY(TODAY())+1,B4-DAY(B4)+1)'
    for c, h in enumerate(['Month', 'Money in', 'Money out', 'Projects', 'Company', 'Personal', UNSORTED], 1):
        ws.cell(7, c, h)
    for r in range(8, 20):
        ws[f'A{r}'] = f'=EDATE($B$5,{r - 19})'
        ws[f'B{r}'] = f'=ROUND(SUMIFS({w("Money in")},{w("Month")},$A{r}),2)'
        ws[f'C{r}'] = f'=ROUND(SUMIFS({w("Spent")},{w("Month")},$A{r}),2)'
        for c in 'DEFG':
            ws[f'{c}{r}'] = f'=ROUND(SUMIFS({w("Spent")},{w("Month")},$A{r},{w("Kind")},{c}$7),2)'
    for c, h in enumerate(['Category', 'Group', 'Spent in the month', 'Limit', 'Over by'], 1):
        ws.cell(21, c, h)
    spent = w('Category month')
    columns = ','.join(w(f'Category {n}') for n in ('list', 'group', 'month', 'limit', 'over'))
    ws['A22'] = f'=IFERROR(FILTER({{{columns}}},ISNUMBER({spent}),{spent}<>0),"Nothing was spent in this month.")'


def help_tab(ws):
    ws.append(['How to use this sheet'])
    for line in ["Type each payment once: in the client's tab or in Entries. It shows in both, and in Current, Savings or Cash.",
                 "A client's row typed in Entries also shows on their tab under Labour and execution or Material, from Entries. The category decides; choose Part to say otherwise.",
                 'One payment for both labour and material: choose Both under Part and type the Material amount. The rest counts as labour.',
                 'Yellow cells are for typing. Everything else fills itself in.',
                 'Check says OK or what to fix. A red row is left out of every total until it is fixed. An orange row counts.',
                 f'Category is your choice. A row without one still counts, and so does a word of your own: money in counts as a payment, and money out shows as {UNSORTED} in Monthly.',
                 'Paid from says which account to change. Without it a row counts for the client only, and the account stays wrong.',
                 "Debit is what the client is charged. Fill in Actually paid only when you paid a different amount. The difference is the margin.",
                 'A payment shared by two clients is one row in each tab, with the share of each.',
                 'A receipt for two things, such as labour and material, is two rows.',
                 'To remove a payment from Entries, delete its row. File > Version history brings back a row deleted by mistake.',
                 "To remove a payment from a client's tab, clear only its own cells. The rest of that row is a different payment.",
                 'When copying rows, leave out the Balance and Check columns.']:
        ws.append([line])
    ws.append([])
    ws.append(['Home'])
    for line in ['The first tab shows the balances, the buttons and the clients. It works on a computer, signed in to Google, not in the phone app.',
                 'The first time, Google asks you to allow the script. Allow it, then press the button again. The Tally menu at the top does the same as the buttons.',
                 'Add payment: fill in the box that opens and press Save. It goes into the next free row of Entries, and the message says which.',
                 'If saving stops with an error, press Save again. It is not written twice.',
                 'Open client: type part of the name and choose it.',
                 'If a button says "Script function ... could not be found" just after opening the sheet, wait a few seconds and press again, or use the Tally menu.']:
        ws.append([line])
    ws.append([])
    ws.append(['A new client'])
    for line in ['Press New client on Home or on Project Information, type the name and press Create.',
                 'The client gets a number and a tab, linked to Entries, Current, Savings and Cash. Add the quotes when you know them.',
                 f'If the name is already in the list without a tab, that client gets one.',
                 f'On a phone, or without the script: duplicate the tab {TEMPLATE}, choose the project at its top, and write the tab\'s exact name in {INFO}.']:
        ws.append([line])
    ws.append([])
    ws.append(['Job plan'])
    for line in ['On the Job plan tab, type one line for each client, trade and person. The trade is a category, such as Carpenter or Plywood.',
                 'Plan is what you expect to pay in all, not what the client is charged. Change it at any time.',
                 'If you do not know a plan amount yet, leave it blank. Until then only what is paid counts, and the planned profit stays blank.',
                 'Under Paid to, name the person or shop, on the line and on each payment. A line with no name is for anyone in that trade.',
                 'A name spelled differently is another person. Capital letters and extra spaces do not matter.',
                 'A payment with no name counts on the line with no name, or on the only line of that trade, and then for the name on it.',
                 'A share typed with No payment counts for nobody. Leave its Paid to blank, or the person is counted twice.',
                 'A payment that fits no line still counts in the cost. The People tab lists it, and what each person was paid and is still owed.',
                 'Tick Done when nothing more will be paid on a line.',
                 'A return is money in, with its category, such as Plywood, and the shop under Paid to. It lowers what was paid.',
                 "The top of each client's tab shows the job's cost and profit. Add the project quote to see the profit.",
                 'Short by means the money left will not cover what is still to pay and the fees not taken yet. Ask the client for money.',
                 "For old design and execution fees you already took, add a row in the client's tab: Fee or margin taken, Before start.",
                 'Without that row the job can look short when it is not.',
                 'Made-up example: quotes of 40,000 for design, 30,000 for execution and 3,00,000 for the project. The client has paid 2,00,000.']:
        ws.append([line])
    ws.append(['Job plan line', 'Plan', 'Paid so far'])
    for row in [('Carpenter, Carpenter A', '1,00,000', '60,000'), ('Plywood, Vendor A', '90,000', '95,000'), ('Electrician, no name', '60,000', '20,000')]:
        ws.append(row)
    for line in ['Planned cost 2,50,000 and planned profit 50,000. The plywood went 5,000 over, so expected cost is 2,55,000.',
                 'Expected profit is 45,000, or 1,15,000 with the design and execution fees.',
                 'Still to pay is 80,000 but the money left is 25,000, so the job is Short by 55,000.']:
        ws.append([line])
    ws.append([])
    ws.append(['Payments due'])
    for line in ['On the Due tab, type one line for each payment you expect from a client: the client, what it is for, the amount and the day it is due.',
                 'Received fills itself in from what the client has paid for that purpose. It fills the line due first, then the next. Lines with no date come last.',
                 'Status says Paid, Overdue, Due this week (today and the next six days), Later or No date. The totals are at the top, and Home shows what is overdue.',
                 'WhatsApp under Message opens a reminder with the words filled in. Nothing is sent until you press Send there.',
                 f"Type the client's number under Phone, far to the right in {INFO}, as ten digits. A number from another country needs + and its code. Without a number, you choose the contact."]:
        ws.append([line])
    ws.append([])
    ws.append(['Client statement'])
    for line in ['On the Statement tab, choose the client. Type the firm name once at the top; it stays.',
                 "It shows the quotes, what has been paid and what is still to pay from the Due tab. It never shows costs, margin, shops or your descriptions, so it is safe to send to that client.",
                 'To make the PDF, select columns A to D, then File > Download > PDF. Choose Selected cells and Fit to width.',
                 'If money came for something with no quote, the total balance stays blank. A note at the side says which quote to type.',
                 'Never send a client their own tab or the whole sheet: those show your costs.']:
        ws.append([line])
    ws.append([])
    ws.append(['Monthly limits'])
    for line in ['In the Categories tab, type a Monthly limit beside a category, such as Fuel. Blank means no limit.',
                 "It counts everything spent in that category in a month, for clients and for the firm. It never stops a payment.",
                 'Monthly shows the limit and how much it is over by. Home names what is over in this month.',
                 'A limit that is not a plain number, or one on a payment or fee category, is ignored. Check says so in orange.']:
        ws.append([line])
    ws.append([])
    ws.append(['Payments from site'])
    for line in ['Payments made on site can be typed on a phone, in a Google Form. They count only after someone at a computer adds them.',
                 'Press Add site payments. It shows the first answer not yet added, filled in as in Add payment. Correct it and press Save, or press Skip.',
                 'The Site tab keeps every answer and says in Status what became of it. To be asked again about one, clear its Status. If it was added, delete its row in Entries first, or it counts twice.',
                 'A photo of the bill opens from the box, and its link stays as a note on the description in Entries.',
                 'To make the form, once: open this sheet on a computer and choose Tools, then Create a new form. Rename the new tab of answers to Site.',
                 'Questions, with exactly these words: Date (a date); Money out or in (choices Money out and Money in); Amount; Account (choices Current, Savings, Cash); Description; Client; Category; Paid to.',
                 'For photos add a File upload question, Photo of the bill, one file. Everyone filling in the form must then sign in to Google.',
                 'Publish the form, then send its link only to your own people: without the photo question, anyone with the link can send an answer.']:
        ws.append([line])
    ws.append([])
    ws.append(['Bank check'])
    for line in ['On the Bank check tab, choose Current or Savings in B3. Paste the bank statement from row 6: Date, Description, Withdrawn, Deposited.',
                 'Press Check the statement. Result says whether the sheet has a payment of the same amount, the same way, at most five days apart.',
                 "On the right are this account's rows, between the statement's first and last date, that the bank does not have.",
                 'A line it cannot read says so: it needs a date such as 05/12/2026 and one amount. Nothing outside this tab changes.',
                 'For the next statement, clear the old lines in columns A to D, paste the new ones and press the button again.']:
        ws.append([line])
    ws.append([])
    ws.append(['Paid from', 'Use it when', 'Made-up example'])
    for row in [('Current, Savings, Cash', 'Money left that account. For a credit, money arrived there.', '12,000 debit, Carpenter, Cash'),
                ('Current to Savings, Cash to Savings', "The firm takes its fee out of the client's money", f'11,000 debit, {FEE}, Current to Savings'),
                ('No payment', 'A share or a correction that moves no money', "2,000 debit, Salary, for this client's share of a salary typed in Entries"),
                ('Before start', 'Old rows from before the opening balances. They change the client and no account.', '1,00,000 credit, Project payment')]:
        ws.append(row)
    ws.append([])
    ws.append(['In Entries', 'Fill in', 'Made-up example'])
    for row in [('Office cost or salary', 'Money out, Category, Account. Client stays blank.', '18,000 out, Salary, Current'),
                ('Money between accounts', 'Money out, Account, To account. Client and Category stay blank. Use this to move margin to Savings.', '4,500 out, Current, to Savings'),
                ('For a client', "The same as in the client's tab. Charged to client only if it differs from Money out.", '9,000 out, Laminate, Current, charged 10,000')]:
        ws.append(row)


def style(tabs, W, clients):
    base = dict(name='Calibri', size=11)
    plain, soft, bold = Font(**base, color=INK), Font(**base, color=SOFT), Font(**base, bold=True, color=INK)
    fill = lambda colour: PatternFill('solid', fgColor=colour)
    paint = lambda colour: PatternFill('solid', bgColor=colour)
    red, amber = paint('F4C7C3'), paint('FFE9B0')

    def header(ws, row, first=1, last=None, colour=PEACH):
        ws.row_dimensions[row].height = 32
        for c in range(first, (last or ws.max_column) + 1):
            cell = ws.cell(row, c)
            cell.font, cell.fill, cell.alignment = bold, fill(colour), Alignment(vertical='center', wrap_text=True)

    def widths(ws, *sizes, start=1):
        for i, size in enumerate(sizes, start):
            ws.column_dimensions[letter(i)].width = size

    def body(ws, rows, columns, formats={}, typed=()):
        for c in columns:
            top = ws.cell(rows[0], c)
            top.font, top.border = plain, Border(bottom=thin)
            if c in typed:
                top.fill = fill(TYPED)
            if c in formats:
                top.number_format = formats[c]
            for r in rows[1:]:
                ws.cell(r, c)._style = copy(top._style)  # far quicker than setting each part again

    def pick(ws, cells, source, message, strict=True):
        rule = DataValidation(type='list', formula1=source, allow_blank=True, showErrorMessage=strict, error=message)
        rule.add(cells)
        ws.add_data_validation(rule)

    def mark(ws, first, last, rows, check):
        cells, r = f'{first}{rows[0]}:{last}{rows[-1]}', rows[0]
        ws.conditional_formatting.add(cells, FormulaRule(formula=[f'AND(${check}{r}<>"",LEFT(${check}{r},2)<>"OK")'], fill=red))
        ws.conditional_formatting.add(cells, FormulaRule(formula=[f'AND(LEFT(${check}{r},2)="OK",LEN(${check}{r})>2)'], fill=amber))

    def title(ws, *cells):
        for cell in cells:
            ws[cell].font = Font(name='Merriweather', size=14, color=INK)
        ws['A2'].font = soft
        ws.conditional_formatting.add('A2', FormulaRule(formula=['LEFT($A$2,5)<>"Every"'], fill=red))
        ws.row_dimensions[1].height = 28

    projects = f'Workings!${W["Project list"]}$2:${W["Project list"]}${END}'
    categories = f'Workings!${W["Category list"]}$2:${W["Category list"]}${END}'
    months = f'Workings!${W["Months"]}$2:${W["Months"]}$199'
    accounts = 'Lists!$D$2:$D$4'
    payees = f'Workings!${W["Payee list"]}$2:${W["Payee list"]}${END}'
    new_name = 'A new name is fine.'

    ws, last = tabs['Entries'], ROWS + 1
    body(ws, range(2, last + 1), range(1, 14), {1: DAY, 2: PLAIN, 5: MONEY, 6: MONEY, 9: MONEY, 11: MONEY, 12: PLAIN}, range(1, 13))
    body(ws, range(2, last + 1), range(15, 25), {15: DAY, 19: MONEY, 20: MONEY, 23: MONEY})
    widths(ws, 13, 32, 24, 20, 14, 14, 11, 11, 14, 20, 16, 18, 44, 13, 13, 32, 24, 20, 14, 14, 11, 11, 14, 18)
    pick(ws, f'L2:L{last}', payees, new_name, strict=False)
    pick(ws, f'J2:J{last}', f'"{",".join(PARTS)}"', f'Choose {", ".join(PARTS)}, or leave it blank.')
    pick(ws, f'C2:C{last}', projects, f'Add the client in {INFO} first.')
    pick(ws, f'D2:D{last}', categories, 'Not in the Categories tab.', strict=False)
    pick(ws, f'G2:H{last}', accounts, 'Choose Current, Savings or Cash.')
    mark(ws, 'A', 'M', (2, last), 'M')
    header(ws, 1, last=13), header(ws, 1, 14, 14, 'FFFFFF'), header(ws, 1, 15, 24, 'CFE2F3')
    ws.freeze_panes = 'A2'

    rows = range(HEAD + 1, END + 1)
    for name in clients:
        ws = tabs[name]
        size = (13, 28, 20, 14, 14, 15, 18, 14, 24, 36)
        widths(ws, *size, 3, *size, 3, *size[:9], 3, *size[:9], 3, *size[:9])
        titles = [f'{letter(start)}1' for start in LISTS]
        for n, a in enumerate(titles):
            ws.merge_cells(f'{a}:{in_list(n, "Check" if n < 2 else LIST[-1])}1')
            ws[a].fill, ws[a].alignment = fill(PEACH), Alignment(horizontal='center', vertical='center')
        title(ws, *titles)
        ws['A3'].font, ws['B3'].font, ws['B3'].fill, ws['C3'].font = bold, bold, fill(TYPED), soft
        pick(ws, 'B3', projects, f'Add the project in {INFO} first.')
        header(ws, 5, 2, 10), header(ws, 5, 12, 15)
        ws['P5'].font = soft
        body(ws, range(6, 10), range(2, 9), {c: MONEY for c in (4, 5, 6, 8)})
        for r in range(6, 10):
            for c, colour in (('D', 'CFE2F3'), ('E', 'B6D7A8'), ('F', 'EA9999')):
                ws[f'{c}{r}'].fill = fill(colour)
        for cell in ('B9', 'D9', 'E9', 'F9', 'G6', 'H6'):
            ws[cell].font = bold
        ws.conditional_formatting.add('H6', FormulaRule(formula=['AND(ISNUMBER($H$6),$H$6<0)'], fill=red))
        body(ws, range(6, 14), range(12, 16), {12: DAY, 15: MONEY})
        body(ws, range(6, 14), range(9, 11), {10: MONEY})
        ws['I13'].font = ws['J13'].font = bold
        ws.conditional_formatting.add('I13:J13', FormulaRule(formula=['$I$13="Short by"'], fill=red))
        ws.conditional_formatting.add('I4', FormulaRule(formula=['ISNUMBER(SEARCH("missing",$I$4))+ISNUMBER(SEARCH("left out",$I$4))'], fill=amber))
        body(ws, [10], range(7, 9), {8: MONEY})
        for n, start in enumerate(LISTS):
            ws[f'{letter(start)}{HEAD - 1}'].font = bold
            end = start + len(LIST) - (n > 1)  # a typed list has its Check after it
            typed = {start + i for i, h in enumerate(LIST) if h != 'Balance'} if n < 2 else ()
            words = {start + LIST.index(h): PLAIN for h in ('Description', 'Paid to')} if n < 2 else {}
            body(ws, rows, range(start, end + 1), {start: DAY, **{start + i: MONEY for i in (3, 4, 5, 7)}, **words}, typed)
            header(ws, HEAD, start, end, PEACH if n < 2 else 'CFE2F3')
        for n in (0, 1):
            a, cat, choice, to, check = (in_list(n, h) for h in ('Date', 'Category', 'Paid from', 'Paid to', 'Check'))
            pick(ws, f'{to}{rows[0]}:{to}{END}', payees, new_name, strict=False)
            pick(ws, f'{cat}{rows[0]}:{cat}{END}', categories, 'Not in the Categories tab.', strict=False)
            pick(ws, f'{choice}{rows[0]}:{choice}{END}', f'Lists!$A$2:$A${len(PAID) + 1}', 'Choose Paid from in the list.')
            mark(ws, a, check, rows, check)

    for acc in ACCOUNTS:
        ws, cash = tabs[acc], acc == 'Cash'
        title(ws, 'A1')
        widths(ws, *((14, 26, 32, 18, 18, 15, 15, 16) if cash else (14, 36, 15, 15, 16, 26, 20)))
        ws['A3'].font = ws['B3'].font = bold
        ws['B3'].number_format = MONEY
        body(ws, range(6, END + 1), range(1, 9 if cash else 8), {1: DAY, **{c: MONEY for c in ((6, 7, 8) if cash else (3, 4, 5))}})
        header(ws, 5, last=8 if cash else 7)
        ws.freeze_panes = 'A6'

    ws = tabs[PLAN]
    rows = range(PLAN_HEAD + 1, PLAN_END + 1)
    title(ws, 'A1')
    widths(ws, 24, 20, 18, 14, 11, 30, 14, 14, 14, 44)
    ws['A3'].font = ws['B3'].font = bold
    ws['B3'].number_format, ws['C3'].font = MONEY, soft
    body(ws, rows, range(1, 11), {3: PLAIN, 6: PLAIN, **{c: MONEY for c in (4, 7, 8, 9)}}, range(1, 7))
    pick(ws, f'A{rows[0]}:A{PLAN_END}', projects, f'Add the client in {INFO} first.')
    pick(ws, f'B{rows[0]}:B{PLAN_END}', categories, 'Choose a category from the Categories tab.')
    pick(ws, f'C{rows[0]}:C{PLAN_END}', payees, new_name, strict=False)
    mark(ws, 'A', 'J', (rows[0], PLAN_END), 'J')
    header(ws, PLAN_HEAD, last=10)
    ws.freeze_panes = f'A{PLAN_HEAD + 1}'

    ws = tabs[PEOPLE]
    title(ws, 'A1')
    widths(ws, 24, 14, 14, 3, 13, 32, 24, 20, 18, 14)
    body(ws, range(PLAN_HEAD + 1, END + 1), range(1, 4), {2: MONEY, 3: MONEY})
    body(ws, range(PLAN_HEAD + 1, END + 1), range(5, 11), {5: DAY, 10: MONEY})
    header(ws, PLAN_HEAD, last=3), header(ws, PLAN_HEAD, 5, 10)
    ws.freeze_panes = f'A{PLAN_HEAD + 1}'

    ws = tabs[INFO]
    title(ws, 'A1')
    ws.sheet_view.showGridLines = False
    widths(ws, 17, 26, 17, 22, 17, *[16] * 16, 26, 52, 16, 18)
    header(ws, 4, last=6)
    body(ws, [5], range(1, 7), {c: MONEY for c in range(1, 7)})
    for c in 'ABCDEF':
        ws[f'{c}5'].font = bold
    body(ws, range(INFO_HEAD + 1, 301), [*range(1, 24), 25], {c: MONEY for c in range(5, 22)}, (1, 2, 3, 4, 5, 8, 11, 22, 25))
    pick(ws, f'C{INFO_HEAD + 1}:C300', 'Lists!$E$2:$E$3', 'Choose Active or Closed.')
    for c in 'PU':  # money left, and free after paying
        first = f'{c}{INFO_HEAD + 1}'
        ws.conditional_formatting.add(f'{first}:{c}300', FormulaRule(formula=[f'AND(ISNUMBER(${first}),${first}<0)'], fill=paint('EA9999')))
    mark(ws, 'A', 'W', (INFO_HEAD + 1, 300), 'W')
    for r in range(INFO_HEAD + 1, END + 1):
        for c in (22, 25):  # Notes and Phone
            ws.cell(r, c).number_format = PLAIN
    header(ws, INFO_HEAD - 1, 5, 21), header(ws, INFO_HEAD, last=23), header(ws, INFO_HEAD, 25, 25)
    for c, colour in ((5, 'CFE2F3'), (6, 'B6D7A8'), (7, 'EA9999')):
        for i in (0, 3, 6):
            header(ws, INFO_HEAD, c + i, c + i, colour)
    ws.freeze_panes = f'C{INFO_HEAD + 1}'

    ws = tabs[DUE]
    rows = range(DUE_HEAD + 1, DUE_END + 1)
    title(ws, 'A1')
    widths(ws, 34, 18, 14, 14, 30, 14, 14, 16, 12, 44)
    ws['A3'].font = ws['B3'].font = ws['C3'].font = ws['D3'].font = bold
    ws['B3'].number_format = ws['D3'].number_format = MONEY
    body(ws, rows, range(1, 11), {3: MONEY, 4: DAY, 5: PLAIN, 6: MONEY, 7: MONEY}, range(1, 6))
    pick(ws, f'A{rows[0]}:A{DUE_END}', projects, f'Add the client in {INFO} first.')
    pick(ws, f'B{rows[0]}:B{DUE_END}', f'"{",".join(RECEIPTS)}"', f'Choose {", ".join(RECEIPTS)}.')
    mark(ws, 'A', 'J', (rows[0], DUE_END), 'J')
    for status, colour in (('Overdue', red), ('Due this week', amber)):
        ws.conditional_formatting.add(f'H{rows[0]}:H{DUE_END}', FormulaRule(formula=[f'$H{rows[0]}="{status}"'], fill=colour))
    header(ws, DUE_HEAD, last=10)
    ws.freeze_panes = f'A{DUE_HEAD + 1}'

    ws = tabs[STATEMENT]
    ws.sheet_view.showGridLines = False
    widths(ws, 22, 20, 18, 18, 4, 50)
    body(ws, range(5, STATEMENT_END + 1), range(1, 5), {1: DAY, 2: MONEY, 3: MONEY, 4: MONEY})
    for r in range(5, STATEMENT_END + 1):
        for c in range(1, 5):
            ws.cell(r, c).border = Border()  # most rows are empty: lines under them would print
    body(ws, range(1, 5), range(1, 3), {})
    ws['B1'].font, ws['B1'].fill = Font(name='Merriweather', size=14, color=INK), fill(TYPED)
    ws['B2'].number_format, ws['B2'].alignment = DAY, Alignment(horizontal='left')
    ws['B3'].fill, ws['A4'].font = fill(TYPED), bold
    ws['F1'].font, ws['F1'].alignment = soft, Alignment(vertical='top', wrap_text=True)
    ws.merge_cells('F1:F4')
    ws['F6'].font, ws['F6'].alignment = soft, Alignment(vertical='top', wrap_text=True)
    ws.merge_cells('F6:F9')
    pick(ws, 'B3', projects, f'Add the client in {INFO} first.')
    ws.merge_cells('B3:D3')  # printed: a long name must show whole
    cells = f'A5:D{STATEMENT_END}'
    ws.conditional_formatting.add(cells, FormulaRule(formula=['OR($A5="Fees",$A5="Date",$A5="Due date")'], fill=paint(PEACH), font=Font(bold=True)))
    ws.conditional_formatting.add(cells, FormulaRule(formula=['OR($A5="Total",$A5="Payments received",$A5="Still to pay")'], font=Font(bold=True)))

    ws = tabs[BANK]
    widths(ws, 14, 36, 14, 14, 48, 3, 14, 36, 14, 14)
    ws['A1'].font = Font(name='Merriweather', size=14, color=INK)
    ws['A2'].font, ws['A3'].font, ws['G4'].font = soft, bold, bold
    body(ws, [3], [2], {}, [2])
    body(ws, range(6, END + 1), range(1, 5), {1: DAY, 3: MONEY, 4: MONEY}, range(1, 5))
    body(ws, range(6, END + 1), range(5, 6))
    body(ws, range(6, END + 1), range(7, 11), {7: DAY, 9: MONEY, 10: MONEY})
    pick(ws, 'B3', '"Current,Savings"', 'Choose Current or Savings.')
    header(ws, 5, last=5), header(ws, 5, 7, 10, 'CFE2F3')
    ws.freeze_panes = 'A6'

    ws = tabs['Categories']
    body(ws, range(2, 201), range(1, 5), {3: MONEY}, (1, 2, 3))
    widths(ws, 26, 18, 16, 60)
    pick(ws, 'B2:B200', f'Lists!$F$2:$F${len(GROUPS) + 1}', 'Choose a group from the list.')
    mark(ws, 'A', 'D', (2, 200), 'D')
    header(ws, 1)
    ws.freeze_panes = 'A2'

    ws = tabs['Real balance']
    body(ws, range(2, 5), range(1, 10), {2: MONEY, 3: DAY, 4: MONEY, 5: DAY, 6: MONEY, 7: MONEY}, (2, 3, 4, 5))
    widths(ws, 14, 18, 16, 18, 16, 22, 16, 50, 44)
    mark(ws, 'A', 'I', (2, 4), 'I')
    header(ws, 1)

    ws = tabs['Monthly']
    title(ws, 'A1')
    widths(ws, 24, 18, 20, 16, 16, 16, 16)
    body(ws, range(4, 6), range(1, 3), {2: MONTH})
    ws['B4'].fill, ws['C4'].font = fill(TYPED), soft
    pick(ws, 'B4', months, 'Choose a month from the list.')
    body(ws, range(8, 20), range(1, 8), {1: MONTH, **{c: MONEY for c in range(2, 8)}})
    body(ws, range(22, 201), range(1, 6), {3: MONEY, 4: MONEY, 5: MONEY})
    header(ws, 7, last=7), header(ws, 21, last=5)
    ws.conditional_formatting.add('E22:E200', FormulaRule(formula=['AND(ISNUMBER($E22),$E22>0)'], fill=red))
    chart = BarChart()
    chart.title, chart.height, chart.width = 'Money in and money out', 8.5, 18
    chart.add_data(Reference(ws, min_col=2, max_col=3, min_row=7, max_row=19), titles_from_data=True)
    chart.set_categories(Reference(ws, min_col=1, min_row=8, max_row=19))
    for s, colour in zip(chart.series, ('6AA84F', 'E69138')):
        s.graphicalProperties.solidFill = colour
    chart.legend.position = 'b'
    ws.add_chart(chart, 'I4')

    ws = tabs['Help']
    widths(ws, 36, 62, 62)
    for row in ws.iter_rows():
        first = row[0].value
        table = row[1].value is not None
        for c in row:
            c.font, c.alignment = plain, Alignment(vertical='top', wrap_text=table)
        if first in ('How to use this sheet', 'Home', 'A new client', 'Job plan', 'Payments due', 'Client statement', 'Monthly limits', 'Payments from site', 'Bank check'):
            row[0].font = Font(name='Merriweather', size=14, color=INK)
        if first in ('Paid from', 'In Entries', 'Job plan line'):
            header(ws, row[0].row, last=3)
    for name in ('Workings', 'Lists'):
        header(tabs[name], 1)
        tabs[name].freeze_panes = 'A2'
        tabs[name].sheet_state = 'hidden'
    for name in ('Entries', *clients, PLAN, DUE, BANK, INFO, 'Categories', 'Real balance'):
        tabs[name].sheet_properties.tabColor = 'F6B26B'
    for name in (PEOPLE, STATEMENT, *ACCOUNTS, 'Monthly'):
        tabs[name].sheet_properties.tabColor = '6FA8DC'


# ---- made-up rows and a tab that compares the sheet with cases.py
def fill(tabs, case, clients):
    def put(ws, r, columns, row):
        for c, heading in columns:
            value = row.get(heading)
            if value in ('', None):
                continue
            if heading.startswith(('Date', 'Opening date', 'Due date')) and isinstance(value, int):
                value = datetime.datetime(1899, 12, 30) + datetime.timedelta(days=value)
            ws.cell(r, c, value)
    for r, row in enumerate(case['entries'], 2):
        put(tabs['Entries'], r, enumerate(ENTRY, 1), row)
    for name, lists in case['tabs'].items():
        tabs[name]['B3'] = clients[name]
        for start, rows in zip(LISTS, lists):
            for r, row in enumerate(rows, HEAD + 1):
                put(tabs[name], r, [(start + i, h) for i, h in enumerate(LIST) if h != 'Balance'], row)
    for r, row in enumerate(case['plan'], PLAN_HEAD + 1):
        put(tabs[PLAN], r, enumerate(PLANNED, 1), row)
    for r, row in enumerate(case['due'], DUE_HEAD + 1):
        put(tabs[DUE], r, enumerate(DUE_TYPED, 1), row)
    for r, row in enumerate(case['projects'], INFO_HEAD + 1):
        put(tabs[INFO], r, [(1, 'Project No'), (2, 'Client Name'), (3, 'Status'), (4, 'Tab name'), (5, 'Design'), (8, 'Execution'), (11, 'Project'), (22, 'Notes'), (25, 'Phone')], row)
    for r, acc in enumerate(ACCOUNTS, 2):
        put(tabs['Real balance'], r, [(2, 'Opening balance'), (3, 'Opening date'), (4, 'Real balance'), (5, 'Date checked')], case['real'][acc])
    names = [name for items in GROUPS.values() for name in items]  # the order of the rows of Categories
    for name, value in case['limits'].items():
        tabs['Categories'].cell(names.index(name) + 2, 3, value)
    statement = case['expected']['statement']
    if statement:
        tabs[STATEMENT]['B1'], tabs[STATEMENT]['B3'] = 'Sample firm', statement['choose']
    tabs['Monthly']['B4'] = datetime.datetime.strptime(case['month'], '%Y-%m')


def test_tab(ws, case, W):
    """Each line compares one figure from cases.py with the cell that shows it."""
    ws.append(['Differences', '=SUM(D3:D29999)', '=COUNT(B3:B29999)&" checks"'])
    ws.append(['What', 'Expected', 'Sheet', 'Different', 'Row says'])

    def check(what, value, sheet, says=None):
        r = ws.max_row + 1
        ws.append([what, value, '=' + sheet, f'=IF(IFERROR(AND(C{r}<>"",ABS(B{r}-C{r})<0.005),FALSE),0,1)', says])
    at = case['expected']
    quoted = lambda tab: "'" + tab.replace("'", "''") + "'"

    def ok_rows(what, tab, col, first, results):
        for r, state in enumerate(results, first):
            cell = f'{quoted(tab)}!{col}{r}'
            check(f'{what} row {r}', state, f'IF({cell}="","",IF(LEFT({cell},2)<>"OK",0,IF(LEN({cell})=2,1,2)))', f'={cell}')
    ok_rows('Entries', 'Entries', 'M', 2, at['entries'])
    for name, lists in at['tabRows'].items():
        for n, results in enumerate(lists):
            ok_rows(name, name, in_list(n, 'Check'), HEAD + 1, results)
    for (name, value), c in zip(at['top'].items(), 'ABCDEF'):
        check(name, value, f"'{INFO}'!{c}5")
    ok_rows(INFO, INFO, 'W', INFO_HEAD + 1, at['projectRows'])
    says = at['status']  # what Home shows. A first reason may follow it
    check('Status on Home', 1, f'IF(LEFT(\'{INFO}\'!A2,{len(says)})="{says}",1,0)', f"='{INFO}'!A2")
    columns = dict(design='F', execution='I', project='L', designLeft='G', executionLeft='J', projectLeft='M',
                   received='N', toCome='O', left='P', margin='Q', fee='R')
    for number_, page in at['projects'].items():
        for name, c in columns.items():
            check(f'{number_} {name}', page[name], f"INDEX('{INFO}'!{c}{INFO_HEAD}:{c}{END},XMATCH(\"{number_}\",ARRAYFORMULA('{INFO}'!A{INFO_HEAD}:A{END}&\"\")))")
    for name, page in at['tabs'].items():
        t = f'{quoted(name)}!'
        def down(n, heading, below=0):
            c = in_list(n, heading)
            return f'{t}{c}{HEAD + below}:{c}{END}'
        figures = dict(quoted='D9', received='E9', toCome='F9', left='H6', margin='H7', fee='H8', instalments=f'SUM({t}O6:O13)',
                       work=f'SUM({down(0, "Balance")})', material=f'SUM({down(1, "Balance")})', labourSpent='H9', materialSpent='H10')
        for key, n in (('labour', 2), ('material', 3), ('linked', 4)):
            figures.update({'linked' if n == 4 else f'{key}Linked': f'COUNT({down(n, "Date")})', f'{key}Balances': f'SUM({down(n, "Balance")})',
                            f'{key}Paid': f'COUNT({down(n, "Actually paid", 1)})', f'{key}Names': f'COUNTIF({down(n, "Paid to")},"?*")-1'})
        for what, f in figures.items():
            check(f'{name} {what}', page[what], f if '(' in f else t + f)
        check(f'{name} message', 1, f'IF(LEFT({t}A2,{len(page["says"])})="{page["says"]}",1,0)', f'={t}A2')
    for acc, page in at['accounts'].items():
        total = 'H' if acc == 'Cash' else 'E'
        check(f'{acc} balance', page['now'], f'{acc}!B3')
        check(f'{acc} lines', page['lines'], f'COUNT({acc}!{total}6:{total}{STEPS})')
        check(f'{acc} balances', page['balances'], f'SUM({acc}!{total}6:{total}{STEPS})')
        r = ACCOUNTS.index(acc) + 2
        if page['difference'] is not None:
            check(f'{acc} difference', page['difference'], f"'Real balance'!G{r}")
    for r, line in enumerate(at['plan'], PLAN_HEAD + 1):
        cell = lambda c: f"'{PLAN}'!{c}{r}"
        if line['state'] is None:
            check(f'{PLAN} row {r} empty', 1, f'IF({cell("J")}="",1,0)', f'={cell("J")}')
        else:
            ok_rows(PLAN, PLAN, 'J', r, [line['state']])
        for c, name in zip('GHI', ('paid', 'left', 'over')):
            if line[name] is None:
                check(f'{PLAN} row {r} {name} blank', 1, f'IF({cell(c)}="",1,0)', f'={cell(c)}')
            else:
                check(f'{PLAN} row {r} {name}', line[name], cell(c))
    def shows(what, value, cell):
        if value is None:
            check(f'{what} blank', 1, f'IF({cell}="",1,0)', f'={cell}')
        else:
            check(what, value, cell)
    literal = lambda words: '"' + words.replace('"', '""') + '"'
    for r, line in enumerate(at['due'], DUE_HEAD + 1):
        cell = lambda c: f"'{DUE}'!{c}{r}"
        if line['state'] is None:
            check(f'{DUE} row {r} empty', 1, f'IF({cell("J")}="",1,0)', f'={cell("J")}')
        else:
            ok_rows(DUE, DUE, 'J', r, [line['state']])
        shows(f'{DUE} row {r} received', line['received'], cell('F'))
        shows(f'{DUE} row {r} still due', line['left'], cell('G'))
        # the address behind the word WhatsApp is in Workings; the sheet encodes the expected words itself
        sent = line['message']
        address = f'{literal(sent[0])}&ENCODEURL({literal(sent[1])})' if sent else '""'
        check(f'{DUE} row {r} status and message', 1, f'IF(AND({cell("H")}={literal(line["status"] or "")},{cell("I")}="{"WhatsApp" if sent else ""}",'
              f'Workings!{W["Due link"]}{r - DUE_HEAD + 1}&""={address}),1,0)', f'={cell("H")}')
    for key_, c in (('overdue', 'B3'), ('week', 'D3')):
        check(f'{DUE} {key_}', at['dueTotals'][key_], f"'{DUE}'!{c}")
    red = sum(line['state'] == 0 for line in at['due'])
    check(f'{DUE} status', 1, f'IF(\'{DUE}\'!A2="{f"Red lines are left out: {red}." if red else "Every line is OK."}",1,0)', f"='{DUE}'!A2")
    s, t = at['statement'], f'{STATEMENT}!'
    if s:
        for r, fee in enumerate([*RECEIPTS, 'Total'], 6):
            for c, key_ in zip('BCD', ('quoted', 'received', 'balance')):
                shows(f'{STATEMENT} {fee} {key_}', s[key_][r - 6], f'{t}{c}{r}')
        check(f'{STATEMENT} side note', 1, f'IF({t}F6="{s["note"]}",1,0)', f'={t}F6')
        due_at = f'XMATCH("Still to pay",{STATEMENT}!A:A)'
        paid, dues = f'INDIRECT("{STATEMENT}!C13:C"&({due_at}-1))', f'INDIRECT("{STATEMENT}!C"&({due_at}+2)&":C1000")'
        for what, cells, (count, total) in (('payments', paid, s['payments']), ('dues', dues, s['dues'])):
            check(f'{STATEMENT} {what}', count, f'COUNT({cells})')
            check(f'{STATEMENT} {what} sum', total, f'SUM({cells})')
    else:
        check(f'{STATEMENT} blank', 1, f'IF(AND({t}A4="Choose the client.",COUNTIF({t}A5:D1000,"?*")+COUNT({t}A5:D1000)=0),1,0)', f'={t}A4')
    # nothing of the firm's own may reach the client: the words and amounts the case hides, and the accounts
    for word in ('Current', 'Savings', 'Cash', *case.get('secret', ())):
        check(f'{STATEMENT} never shows {word}', 0, f'SUMPRODUCT(--ISNUMBER(SEARCH("{word}",{STATEMENT}!A1:J1000)))')
    numbers = {row.get('Tab name'): str(row.get('Project No')) for row in reversed(case['projects'])}  # the first to name a tab has it
    for name in at['tabs']:
        no, t = numbers[name], f'{quoted(name)}!'
        for r, (key_, value) in enumerate(at['jobs'][no].items(), 6):
            # J13 shows what a job is short by as an amount above zero
            shows(f'{name} {key_}', value, f'IF({t}I13="Short by",-{t}J13,{t}J13)' if key_ == 'free' else f'{t}J{r}')
        check(f'{name} job message', 1, f'IF({t}I4="{at["notes"][no]}",1,0)', f'={t}I4')
    for number_, page in at['jobs'].items():
        for key_, c in (('expectedProfit', 'S'), ('still', 'T'), ('free', 'U')):
            shows(f'{number_} {key_}', page[key_], f"INDEX('{INFO}'!{c}{INFO_HEAD}:{c}{END},XMATCH(\"{number_}\",ARRAYFORMULA('{INFO}'!A{INFO_HEAD}:A{END}&\"\")))")
    listed = f'{PEOPLE}!A{PLAN_HEAD + 1}:A{PLAN_END}'
    for name, one in at['people'].items():
        for c, key_ in (('B', 'paid'), ('C', 'left')):
            check(f'{PEOPLE} {name} {key_}', one[key_], f'INDEX({PEOPLE}!{c}{PLAN_HEAD + 1}:{c}{PLAN_END},XMATCH("{name}",ARRAYFORMULA(UPPER({listed}))))')
    check('People listed', len(at['people']), f'IF({PEOPLE}!A{PLAN_HEAD + 1}="No names yet.",0,COUNTIF({listed},"?*"))')
    check('Most still to pay first', 0, f'SUMPRODUCT(({PEOPLE}!C{PLAN_HEAD + 2}:C{END}>{PEOPLE}!C{PLAN_HEAD + 1}:C{END - 1})*({PEOPLE}!A{PLAN_HEAD + 2}:A{END}<>""))')
    check('People: payments not in the plan', at['outside']['count'], f'COUNT({PEOPLE}!J:J)')
    check('People: amount not in the plan', at['outside']['amount'], f'SUM({PEOPLE}!J:J)')
    for c, says, empty in (('A', 'No names yet.', not at['people']), ('E', 'Every payment is in the plan.', not at['outside']['count'])):
        cell = f'{PEOPLE}!{c}{PLAN_HEAD + 1}'
        check(f'{PEOPLE} {c} empty message', int(empty), f'IF({cell}="{says}",1,0)', f'={cell}')
    of = lambda name: f'Workings!{W[name]}:{W[name]}'
    check('Payments not in the plan', at['outside']['count'], f'COUNTIF({of("Outside")},1)')
    check('Amount not in the plan', at['outside']['amount'], f'SUMIF({of("Outside")},1,{of("Cost")})')
    check('Cost of the plan lines', at['planCost'], f'SUM({of("Line cost")})')
    check('Plan lines with no amount', at['planBlank'], f'SUM({of("Line blank")})')
    check('Still to pay, all jobs', round(sum(line['left'] or 0 for line in at['plan']), 2), f"'{PLAN}'!B3")
    count, red = at['outside']['count'], sum(line['state'] == 0 for line in at['plan'])
    for what, c, says in (('not in the plan message', 'C3', f'Payments not in the plan: {count}. See People.' if count else ''),
                          ('status', 'A2', f'Red lines are left out of the plan: {red}.' if red else 'Every line is OK.')):
        check(f'{PLAN} {what}', 1, f'IF(\'{PLAN}\'!{c}="{says}",1,0)', f"='{PLAN}'!{c}")
    check('Rows from client tabs in Entries', at['shownInEntries'], 'COUNT(Entries!O:O)')
    check('Their money in less money out', at['shownNet'], 'SUM(Entries!S:S)-SUM(Entries!T:T)')
    check('Their rows with a Paid to', at['shownNames'], 'COUNTIF(Entries!X:X,"?*")-1')
    check('Names to suggest', at['payees'], f'COUNTIF(Workings!{W["Payee list"]}:{W["Payee list"]},"?*")-1')
    for r, month in enumerate(at['trend'], 8):
        for c, name in zip('BCDEFG', ('moneyIn', 'moneyOut', 'Projects', 'Company', 'Personal', UNSORTED)):
            check(f'{month["month"]} {name}', month[name], f'Monthly!{c}{r}')
    check('Categories spent on', len(at['categories']), 'COUNT(Monthly!C22:C1000)')
    for name, value in at['categories'].items():
        check(f'Spent on {name}', value, f'XLOOKUP("{name}",Monthly!A22:A1000,Monthly!C22:C1000)')
    names = [name for items in GROUPS.values() for name in items]
    for name, says in at['limitRows'].items():
        cell = f'Categories!D{names.index(name) + 2}'
        check(f'Check of {name}', 1, f'IF({cell}={literal(says)},1,0)', f'={cell}')
    check('Limits shown', len(at['limits']), 'COUNT(Monthly!D22:D1000)')
    for name, value in at['limits'].items():
        check(f'Limit of {name}', value, f'XLOOKUP("{name}",Monthly!A22:A1000,Monthly!D22:D1000)')
    check('Categories over their limit', len(at['over']), 'COUNT(Monthly!E22:E1000)')
    for name, value in at['over'].items():
        check(f'{name} over by', value, f'XLOOKUP("{name}",Monthly!A22:A1000,Monthly!E22:E1000)')
    check('Over this month, as Home says it', 1, f'IF(Lists!H2&""={literal(at["overNow"])},1,0)', '=Lists!H2')
    # a case types some cells as broken formulas; those and no others may show an error
    typed = {'Entries': case['entries'], PLAN: case['plan'], DUE: case['due'], INFO: case['projects'],
             **{name: [row for rows in lists for row in rows] for name, lists in case['tabs'].items()}}
    for tab in ws.parent.sheetnames:
        if tab != 'Test':
            broken = sum(str(v).startswith('=') for row in typed.get(tab, ()) for v in row.values())
            check(f'{tab} cells with an error', broken, f'SUMPRODUCT(--ISERROR({quoted(tab)}!A:CZ))')
    ws.column_dimensions['A'].width = 44
    ws['G1'], ws['G2'] = 'Where they differ', '=IFERROR(FILTER(A3:E29999,D3:D29999=1),"Nowhere")'


def finish(sheets, extra=()):
    """What an upload cannot carry: day-first dates, the time zone, enough rows (Google keeps 1,000 blank ones) and the edit warnings.
    sheets: {tab name: [tab id, rows it has now]}"""
    def area(name, first=None, last=None, left=None, right=None):
        box = dict(sheetId=sheets[name][0], startRowIndex=first, endRowIndex=last, startColumnIndex=left, endColumnIndex=right)
        return {k: v for k, v in box.items() if v is not None}
    requests = [{'updateSpreadsheetProperties': {'properties': {'locale': 'en_GB', 'timeZone': 'Asia/Kolkata'}, 'fields': 'locale,timeZone'}}]
    for name, rows in (('Entries', ROWS + 1), (PLAN, PLAN_END), (DUE, DUE_END), (PEOPLE, STEPS + 1), ('Workings', STEPS + 1), *((name, STEPS + 1) for name in ACCOUNTS)):
        if sheets[name][1] < rows:
            requests.append({'appendDimension': {'sheetId': sheets[name][0], 'dimension': 'ROWS', 'length': rows - sheets[name][1]}})
    if sheets['Entries'][1] < ROWS + 1:
        for kind in ('FORMAT', 'DATA_VALIDATION'):
            requests.append({'copyPaste': {'source': area('Entries', 1, 2, 0, 24), 'pasteType': 'PASTE_' + kind,
                                           'destination': area('Entries', 2, ROWS + 1, 0, 24)}})
    typed_tabs = ((PLAN, PLAN_HEAD, PLAN_END, PLANNED), (DUE, DUE_HEAD, DUE_END, DUE_TYPED))  # typed lines, then automatic columns up to J
    for name, head, end, typed in typed_tabs:
        for kind in ('FORMAT', 'DATA_VALIDATION'):
            requests.append({'copyPaste': {'source': area(name, head, head + 1, 0, 10), 'pasteType': 'PASTE_' + kind,
                                           'destination': area(name, head + 1, end, 0, 10)}})
        # only the typed columns: a filter over a column with a warning makes Google warn at every use. Sorting them is safe,
        # the automatic columns are worked out line by line
        requests.append({'setBasicFilter': {'filter': {'range': area(name, head - 1, end, 0, len(typed))}}})
    requests.append({'setDataValidation': {'range': area(PLAN, PLAN_HEAD, PLAN_END, 4, 5), 'rule': {'condition': {'type': 'BOOLEAN'}}}})  # Done
    for name, columns in ((PEOPLE, 10), *((name, 8) for name in ACCOUNTS)):
        requests.append({'copyPaste': {'source': area(name, 6, 7, 0, columns), 'pasteType': 'PASTE_FORMAT', 'destination': area(name, 7, STEPS + 1, 0, columns)}})
    requests.append({'repeatCell': {'range': area(INFO, INFO_HEAD - 1, INFO_HEAD, 3, 4), 'cell': {'note': 'The exact name of this client\'s tab. Leave it blank if the client has no tab.'}, 'fields': 'note'}})
    fixed = {HOME, 'Entries', PLAN, PEOPLE, DUE, STATEMENT, BANK, INFO, 'Categories', 'Real balance', 'Workings', 'Lists', 'Help', 'Monthly', 'Test', *ACCOUNTS}
    # File > Import can drop the plain text of a blank column, so it is set here too
    words = [('Entries', 1, [1, 11]), (PLAN, PLAN_HEAD, [PLANNED.index('Paid to'), PLANNED.index('Notes')]), (DUE, DUE_HEAD, [DUE_TYPED.index('Notes')]),
             (INFO, INFO_HEAD, [21, 24]), *((name, HEAD, [start - 1 + LIST.index(h) for start in LISTS[:2] for h in ('Description', 'Paid to')])
                                        for name in sheets if name not in fixed)]
    for name, first, columns in words:
        requests += [{'repeatCell': {'range': area(name, first, None, c, c + 1), 'cell': {'userEnteredFormat': {'numberFormat': {'type': 'TEXT'}}},
                                     'fields': 'userEnteredFormat.numberFormat'}} for c in columns]
    locked = [area('Entries', 0, 1), area('Entries', 1, None, 12), area(INFO, 0, INFO_HEAD), area('Categories', 0, 1), area('Categories', 1, None, 3, 4),
              *(box for name, head, _, typed in typed_tabs  # not the typed headings: the filter sits on them
                for box in (area(name, 0, head - 1), area(name, head - 1, None, len(typed), 10))),
              area('Real balance', 0, 1), area('Real balance', 1, None, 0, 1), area('Real balance', 1, None, 5),
              *(area(INFO, INFO_HEAD, None, a, b) for a, b in ((5, 7), (8, 10), (11, 21), (22, 23))),
              *(area(name) for name in (PEOPLE, *ACCOUNTS, 'Help', 'Workings', 'Lists'))]
    protect = [{'range': r} for r in locked] + [{'range': area('Monthly'), 'unprotectedRanges': [area('Monthly', 3, 4, 1, 2)]},
                                                {'range': area(STATEMENT), 'unprotectedRanges': [area(STATEMENT, 0, 1, 1, 2), area(STATEMENT, 2, 3, 1, 4)]},
                                                {'range': area(BANK), 'unprotectedRanges': [area(BANK, 2, 3, 1, 2), area(BANK, 5, None, 0, 4)]}]
    for name in sheets:
        if name not in fixed:  # a client tab: only the project and the two lists are typed
            balance = LIST.index('Balance')  # typed on both sides of it
            typed = [area(name, 2, 3, 1, 2), *(area(name, HEAD, None, start - 1 + a, start - 1 + b)
                                               for start in LISTS[:2] for a, b in ((0, balance), (balance + 1, len(LIST))))]
            protect.append({'range': area(name), 'unprotectedRanges': typed})
    return requests + [{'addProtectedRange': {'protectedRange': {**p, 'warningOnly': True}}} for p in protect]


def home(sheets):
    """The requests that add the Home tab to a sheet whose tab ids are known. An old Home that sheets lists is replaced.
    The buttons are put on by buttons.gs (Tally > Set up buttons), in the rows that BUTTONS names."""
    rgb = lambda c: {k: round(int(c[i:i + 2], 16) / 255, 3) for k, i in (('red', 0), ('green', 2), ('blue', 4)) if c[i:i + 2] != '00'}
    values = {}  # (row, column): text or formula, for the rows above the list of clients
    info, first, last = sheets[INFO][0], HOME_HEAD + 1, HOME_HEAD + HOME_CLIENTS
    requests = [{'deleteSheet': {'sheetId': sheets[HOME][0]}}] if HOME in sheets else []
    requests.append({'addSheet': {'properties': {'sheetId': HOME_ID, 'title': HOME, 'index': 0, 'tabColorStyle': {'rgbColor': rgb('1F5F68')},
                                                 'gridProperties': {'rowCount': last, 'columnCount': 9, 'hideGridlines': True}}}})

    def area(a, b, c, d):  # rows and columns counted from 1, both ends included
        return dict(sheetId=HOME_ID, startRowIndex=a - 1, endRowIndex=b, startColumnIndex=c - 1, endColumnIndex=d)

    def look(where, fill=None, number=None, align=None, line=None, **font):
        """Changes only what is named, on top of the look the whole tab gets first."""
        new, fields = {}, []
        if fill:
            new['backgroundColor'] = rgb(fill)
        if number:
            new['numberFormat'] = dict(zip(('type', 'pattern'), number))
        if align:
            new['horizontalAlignment'] = align
        if line:
            new['borders'] = {side: {'style': 'SOLID_MEDIUM' if line == 'FFFFFF' else 'SOLID', 'color': rgb(line)} for side in ('top', 'bottom', 'left', 'right')}
        fields = list(new)
        if font:
            new['textFormat'] = {{'colour': 'foregroundColor', 'font': 'fontFamily', 'size': 'fontSize'}.get(k, k): rgb(v) if k == 'colour' else v for k, v in font.items()}
            fields += [f'textFormat.{k}' for k in new['textFormat']]
        requests.append({'repeatCell': {'range': where, 'cell': {'userEnteredFormat': new}, 'fields': ','.join(f'userEnteredFormat.{f}' for f in fields)}})

    def typed(value):
        return {'userEnteredValue': {'formulaValue' if value.startswith('=') else 'stringValue': value}}

    def join(a, b, c, d):
        requests.append({'mergeCells': {'range': area(a, b, c, d), 'mergeType': 'MERGE_ROWS'}})

    money = ('NUMBER', MONEY)
    requests.append({'repeatCell': {'range': {'sheetId': HOME_ID}, 'fields': 'userEnteredFormat', 'cell': {'userEnteredFormat': {
        'textFormat': {'fontFamily': 'Calibri', 'fontSize': 12, 'foregroundColor': rgb('1F2933')}, 'verticalAlignment': 'MIDDLE', 'wrapStrategy': 'WRAP'}}}})
    join(2, 2, 2, 8), join(3, 3, 2, 8)
    values[2, 2], values[3, 2] = 'Tally', f"='{INFO}'!A2"
    join(4, 4, 2, 8)
    values[4, 2] = f"=IF(N('{DUE}'!$B$3)>0,\"Overdue from clients: \"&TEXT('{DUE}'!$B$3,\"{MONEY}\"),\"\")"
    look(area(4, 4, 2, 8), bold=True)
    join(10, 10, 2, 8)
    values[10, 2] = '=Lists!$H$2'
    look(area(10, 10, 2, 8), bold=True)
    look(area(2, 2, 2, 8), fontSize=24, bold=True), look(area(3, 3, 2, 8), fill='F4F6F7')
    for c, label, source, colour in ((2, 'Current account (bank)', 'A', 'E3EEF6'), (4, 'Savings', 'B', 'E5F1E6'), (6, 'Cash', 'C', 'F8EEDC')):
        values[5, c], values[6, c] = label, f"='{INFO}'!{source}5"
        look(area(5, 6, c, c), fill=colour, align='CENTER')
        look(area(6, 6, c, c), number=money, fontSize=28, bold=True)
    for c, label, source in ((2, 'All accounts', 'D'), (4, 'Money left for all clients', 'E'), (6, "Firm's own money", 'F')):
        values[8, c], values[9, c] = label, f"='{INFO}'!{source}5"
        look(area(8, 9, c, c), align='CENTER')
        look(area(8, 8, c, c), colour='52606D', fontSize=11), look(area(9, 9, c, c), number=money, fontSize=16, bold=True)

    of = lambda c: f"INDEX('{INFO}'!${c}:${c},ROW(A{INFO_HEAD + 1}))"  # INDEX: a deleted project row leaves no #REF!
    for c, title, value in (
            (2, 'Client', f'=IF({of("B")}="","",IF(({of(TAB_ID)}<>"")*({of("D")}<>""),HYPERLINK("#gid="&{of(TAB_ID)},{of("B")}&""),{of("B")}&""))'),
            (4, 'Money left', f'=IF({of("B")}="","",{of("P")})'),
            (6, 'Balance to come', f'=IF({of("B")}="","",{of("O")})'),
            (8, 'Short by', f'=IF({of("B")}="","",IF(N({of("U")})<0,-{of("U")},""))')):
        values[HOME_HEAD, c] = title
        requests.append({'repeatCell': {'range': area(first, last, c, c), 'cell': typed(value), 'fields': 'userEnteredValue'}})  # relative rows move down
    requests.append({'updateCells': {'start': {'sheetId': HOME_ID, 'rowIndex': 0, 'columnIndex': 0}, 'fields': 'userEnteredValue',
                                     'rows': [{'values': [typed(values[r, c]) if (r, c) in values else {} for c in range(1, 10)]} for r in range(1, first)]}})
    look(area(HOME_HEAD, HOME_HEAD, 2, 8), fill='1F5F68', colour='FFFFFF', bold=True)
    look(area(first, last, 4, 8), number=money), look(area(HOME_HEAD, last, 4, 8), align='RIGHT')

    def size(dimension, start, end, pixels):
        requests.append({'updateDimensionProperties': {'range': {'sheetId': HOME_ID, 'dimension': dimension, 'startIndex': start, 'endIndex': end},
                                                       'properties': {'pixelSize': pixels}, 'fields': 'pixelSize'}})
    for c, pixels in enumerate((24, 240, 20, 240, 20, 240, 20, 160, 24)):
        size('COLUMNS', c, c + 1, pixels)
    size('ROWS', 0, last, 34)
    for r, pixels in {1: 12, 2: 48, 3: 44, 4: 26, 5: 34, 6: 60, 7: 10, 8: 24, 9: 30, 10: 34, 11: 66, 12: 66, 13: 42, 14: 42, 15: 42, 16: 42, 17: 20}.items():
        size('ROWS', r - 1, r, pixels)
    size('ROWS', first - 1, last, 40)  # a client's name can take two lines

    for where, formula in ((area(3, 3, 2, 8), '=LEFT($B$3,5)<>"Every"'), (area(4, 4, 2, 8), '=$B$4<>""'), (area(10, 10, 2, 8), '=$B$10<>""'), (area(first, last, 4, 6), f'=AND(ISNUMBER(D{first}),D{first}<0)'),
                           (area(first, last, 8, 8), f'=ISNUMBER(H{first})'),
                           (area(6, 6, 2, 6), '=AND(ISNUMBER(B6),B6<0)'), (area(9, 9, 2, 6), '=AND(ISNUMBER(B9),B9<0)')):
        requests.append({'addConditionalFormatRule': {'index': 0, 'rule': {'ranges': [where], 'booleanRule': {
            'condition': {'type': 'CUSTOM_FORMULA', 'values': [{'userEnteredValue': formula}]}, 'format': {'backgroundColor': rgb('F4C7C3')}}}}})
    requests.append({'addProtectedRange': {'protectedRange': {'range': {'sheetId': HOME_ID}, 'warningOnly': True}}})
    column = ord(TAB_ID) - ord('A')
    requests.append({'updateCells': {'start': {'sheetId': info, 'rowIndex': INFO_HEAD - 1, 'columnIndex': column},
                                     'rows': [{'values': [{'userEnteredValue': {'stringValue': 'Tab id'}}]}], 'fields': 'userEnteredValue'}})
    requests.append({'updateDimensionProperties': {'range': {'sheetId': info, 'dimension': 'COLUMNS', 'startIndex': column, 'endIndex': column + 1},
                                                   'properties': {'hiddenByUser': True}, 'fields': 'hiddenByUser'}})
    return requests


def images():
    """The text of sheet/images.gs: the buttons as PNGs inside the script, so that nothing has to be hosted."""
    from PIL import Image, ImageDraw, ImageFont

    def font(size):
        try:
            return ImageFont.truetype('seguisb.ttf', size)
        except OSError:
            return ImageFont.load_default(size)
    made = []
    for run, label, column, row, w, h, look in BUTTONS:
        fill, ink, size = LOOKS[look]
        big = Image.new('RGBA', (w * 4, h * 4))  # drawn large and shrunk to twice the shown size, for smooth edges
        draw = ImageDraw.Draw(big)
        draw.rounded_rectangle((0, 0, w * 4 - 1, h * 4 - 1), radius=40, fill='#' + fill)
        draw.text((w * 2, h * 2), label, fill='#' + ink, font=font(size * 4), anchor='mm')
        out = io.BytesIO()
        small = big.resize((w * 2, h * 2), Image.LANCZOS).quantize(48, method=Image.Quantize.FASTOCTREE)  # fewer colours: a third of the size
        small.save(out, 'PNG', optimize=True)
        made.append(dict(run=run, label=label, column=column, row=row, width=w, height=h, png=base64.b64encode(out.getvalue()).decode()))
    return ('// Made by: python sheet/build.py images. Do not edit; change BUTTONS in build.py and run it again.\n'
            'const IMAGES = [\n' + ''.join(f'  {json.dumps(b)},\n' for b in made) + '];\n')


if __name__ == '__main__':
    out, *rest = sys.argv[1:]
    if out == 'images':
        with open(os.path.join(os.path.dirname(__file__), 'images.gs'), 'w', encoding='utf-8', newline='\n') as f:
            f.write(images())
        sys.exit()
    if out == 'finish':
        print(json.dumps(finish(json.load(open(rest[0], encoding='utf-8'))), separators=(',', ':')))
        sys.exit()
    if out == 'home':
        print(json.dumps(home(json.load(open(rest[0], encoding='utf-8'))), separators=(',', ':')))
        sys.exit()
    case = json.load(open(rest[0], encoding='utf-8'))[int(rest[1])] if rest else None
    build(case).save(out)
