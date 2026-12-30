"""Makes made-up rows and works out the answers without the sheet's formulas: python sheet/cases.py cases.json

build.py puts both into a test copy of the sheet, which then compares them.
Amounts are in paise here and in rupees in the file. A row's state is 1 for OK, 2 for OK with a remark, 0 for left out.
"""
import datetime
import json
import random
import re
import sys
from build import ACCOUNTS, DUE, DUE_TYPED, FEE, GROUPS, INFO, PAID, PARTS, PLAN, PLANNED, RECEIPTS, UNSORTED

GROUP = {name: g for g, names in GROUPS.items() for name in names}
COSTS = ('Labour', 'Materials', 'Company', 'Personal', UNSORTED)
serial = lambda text: (datetime.date.fromisoformat(text) - datetime.date(1899, 12, 30)).days
# due dates are set from the day the cases are made, in India: build and upload the same day
TODAY = serial((datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=5, minutes=30)).date().isoformat())
paise = lambda rupees: round((rupees or 0) * 100)
rupees = lambda p: p / 100
is_number = lambda v: isinstance(v, (int, float))
blank = lambda v: v in ('', None)
BROKEN = '=+call_again'  # as Sheets reads a note typed with + in front: a cell that shows an error


def bad_money(v, least):
    return not is_number(v) or v < least or abs(v * 100 - round(v * 100)) > 0.001


def party(value):
    return '' if blank(value) else str(value).split()[0].upper()


def name_of(value):
    """A name as it reads. A cell that shows an error names nobody."""
    return '' if str(value).startswith('=') else ' '.join(str(value or '').split())


def read(row, in_tab, client, known, real):
    """The movement a row makes, or None if something is wrong with it."""
    if str(row.get('Paid to')).startswith('='):  # a name that shows an error: whose line would it count on?
        return None
    credit, debit = (row.get(h) for h in (('Credit', 'Debit') if in_tab else ('Money in', 'Money out')))
    other = row.get('Actually paid' if in_tab else 'Charged to client')
    day, category = row.get('Date'), row.get('Category') or ''
    if not is_number(day) or day != int(day) or not 36526 <= day < 100000:
        return None
    if blank(credit) == blank(debit) or bad_money(debit if blank(credit) else credit, 0.01):
        return None
    if in_tab:
        choice = row.get('Paid from') or ''
        if choice and choice not in PAID:
            return None
        account, into = PAID.get(choice, (None, None))
        start = max(r.get('Opening date') or 0 for r in real.values())
        if choice == 'Before start' and start and day >= start:
            return None
    else:
        choice, account, into = '', row.get('Account') or None, row.get('To account') or None
        if account not in ACCOUNTS or into not in (None, *ACCOUNTS) or account == into:
            return None
        if client and client not in known:
            return None
    if into and not blank(credit):
        return None
    if any(a and not blank(real[a].get('Opening date')) and day < real[a]['Opening date'] for a in (account, into)):
        return None
    if not blank(other) and (bad_money(other, 0) or not client or not blank(credit) or into or choice == 'No payment'):
        return None
    group, remark, typed = GROUP.get(category), False, category
    if client and group == 'Fee' and account and not into or in_tab and group == 'Client receipt' and choice == 'No payment':
        return None
    came = not blank(credit) and choice != 'No payment'
    if into:
        remark = bool(category) and not (client and category == FEE)
        category = FEE if client else ''
    elif group in (None, UNSORTED) or group in (('Firm income',) if client else ('Client receipt', 'Fee')):
        remark = category not in ('', UNSORTED) or bool(came and client)
        category = UNSORTED if not came else 'Project payment' if client else 'Other income'
    elif not client:
        remark = group in ('Labour', 'Materials')
    remark = remark or in_tab and not choice
    side, share = '', 0
    if not in_tab:
        # the list of the client's tab the row also shows in: L, M, or B for both. Part says, or else the typed category
        part, material, whole = row.get('Part') or '', row.get('Material amount'), other if not blank(other) else (credit if blank(debit) else debit)
        split = is_number(material) and 0 < paise(material) < paise(whole)
        remark = remark or bool(client and not into and part == 'Both' and not split) or (not blank(material) and part != 'Both')
        if client and not into:
            side = ('B' if split else 'L') if part == 'Both' else 'M' if part == 'Material' else 'L' if part == PARTS[0] else \
                {'Labour': 'L', 'Materials': 'M'}.get(GROUP.get(typed), '')
        share = paise(material) if side == 'B' else 0
    group = GROUP.get(category)
    credit, debit = paise(credit), paise(debit)
    raw = (paise(other) if in_tab and not blank(other) else debit) - credit  # what was paid less what came back, not what was charged
    charged, moved = debit, credit + debit
    if not blank(other):
        charged, moved = (debit, paise(other)) if in_tab else (paise(other), debit)
    return dict(day=day, what=row.get('Description') or '', client=client, category=category, group=group,
                credit=credit if client else 0, debit=charged if client else 0,
                payee=name_of(row.get('Paid to')), spent=raw if group in COSTS else 0, cost=raw if client and group in COSTS else 0,
                out=account if debit else None, into=into if debit else account, moved=moved if account else 0,
                margin=charged - moved if not blank(other) else 0, in_tab=in_tab, is_credit=credit > 0,
                state=2 if remark else 1, unpaid=in_tab and not choice, no_payment=choice == 'No payment', side=side, share=share)


def job_lines(plan, known, ledger):
    """Each line of the Job plan, and the payments of planned jobs that are on none of them. Sets 'line' on each movement."""
    seen, lines, good = set(), [], []
    for row in plan:
        who, trade, to, amount = party(row.get('Client')), str(row.get('Trade') or '').strip(), name_of(row.get('Paid to')).upper(), row.get('Plan')
        if all(blank(row.get(h)) for h in ('Client', 'Trade', 'Paid to', 'Plan', 'Notes')) and row.get('Done') is not True:
            lines.append(dict(state=None))
            continue
        key = who, trade.upper(), to
        noted = str(row.get('Notes')).startswith('=')
        state = 0 if who not in known or GROUP.get(trade) not in COSTS or (not blank(amount) and bad_money(amount, 0)) or key in seen \
            else 2 if blank(amount) or noted else 1
        seen.add(key)
        lines.append(dict(state=state))
        if state:
            good.append(dict(at=lines[-1], who=who, trade=trade.upper(), to=to, plan=None if blank(amount) else paise(amount),
                             done=row.get('Done') is True, paid=0))
    planned_jobs = {one['who'] for one in good}
    outside = []
    for m in ledger:
        m['line'] = None
        if not m['cost']:
            continue
        mine = [one for one in good if (one['who'], one['trade']) == (m['client'], m['category'].upper())]
        payee = m['payee'].upper()
        line = next((one for one in mine if one['to'] == payee), None) or next((one for one in mine if not one['to']), None) \
            or (mine[0] if not payee and len(mine) == 1 else None)
        if line:
            m['line'] = line
            line['paid'] += m['cost']
        elif m['client'] in planned_jobs:
            outside.append(m)
    cost = 0
    jobs = {who: dict(blanks=0, planned=0, cost=sum(m['cost'] for m in outside if m['client'] == who), still=0) for who in planned_jobs}
    for one in good:
        plan_, paid = one['plan'], one['paid']
        spent_up = one['done'] or plan_ is None
        line_cost = paid if spent_up else max(plan_, paid)
        cost += line_cost
        job = jobs[one['who']]
        job['blanks'] += plan_ is None
        job['planned'] += plan_ or 0
        job['cost'] += line_cost
        one['left'] = 0 if spent_up else max(0, plan_ - paid)
        job['still'] += one['left']
        one['at'].update(paid=rupees(paid), left=rupees(one['left']),
                         over=rupees(paid - plan_) if plan_ is not None and paid > plan_ else None)
    for line in lines:
        for k in ('paid', 'left', 'over'):
            line.setdefault(k, None)
    # nothing is lost: a planned job's lines and its payments outside add up to all it cost
    for who in planned_jobs:
        assert sum(one['paid'] for one in good if one['who'] == who) + sum(m['cost'] for m in outside if m['client'] == who) \
            == sum(m['cost'] for m in ledger if m['client'] == who)
    # each name paid, with or without a client, or on a good line. A payment with no name that counts on a line is that line's name;
    # a No payment row is not a payment, so it counts only for a name typed on it
    paid_to = lambda m: m['payee'].upper() or (m['line']['to'] if m['line'] and not m['no_payment'] else '')
    people = {name: dict(paid=rupees(sum(m['spent'] for m in ledger if paid_to(m) == name)),
                         left=rupees(sum(one['left'] for one in good if one['to'] == name)))
              for name in sorted(({m['payee'].upper() for m in ledger} | {one['to'] for one in good}) - {''})}
    return dict(people=people, plan=lines, outside=dict(count=len(outside), amount=rupees(sum(m['cost'] for m in outside))),
                planCost=rupees(cost), jobs=jobs, planBlank=sum(one['plan'] is None for one in good))


def indian(p):
    """15000050 paise -> '1,50,000.50'. Paise show only when there are any."""
    whole, rest = divmod(p, 100)
    head, tail = str(whole)[:-3], str(whole)[-3:]
    while head:
        head, tail = head[:-2], f'{head[-2:]},{tail}'
    return tail + (f'.{rest:02}' if rest else '')


def dialled(phone):
    typed = re.sub('[ -]', '', str(phone or ''))
    s = re.sub('^([+]|0)', '', typed)
    if re.fullmatch('[0-9]{10}', s):
        return '91' + s
    return s if re.fullmatch('91[0-9]{10}', s) or re.fullmatch('[+][1-9][0-9]{10,14}', typed) else ''


def due_lines(due, info, ledger):
    """Each line of Due: what was received for its purpose fills the good lines by due date, then line order."""
    lines, good = [], []
    for at, row in enumerate(due):
        line = dict(state=None, received=None, left=None, status=None, message=None)
        lines.append(line)
        if all(blank(row.get(h)) for h in DUE_TYPED):
            continue
        who, what, amount, day = party(row.get('Client')), str(row.get('For') or '').strip(), row.get('Amount'), row.get('Due date')
        fine = who in info and what in RECEIPTS and not bad_money(amount, 0.01) \
            and (blank(day) or is_number(day) and day == int(day) and 36526 <= day < 100000)
        line['state'] = (2 if str(row.get('Notes')).startswith('=') else 1) if fine else 0
        if fine:
            good.append((100000 if blank(day) else day, at, who, what, paise(amount), None if blank(day) else day))
    spare = {(who, what): sum(m['credit'] - m['debit'] for m in ledger if m['client'] == who and m['category'] == what)
             for _, _, who, what, _, _ in good}
    received = dict(spare)
    totals = dict(overdue=0, week=0)
    for _, at, who, what, amount, day in sorted(good):
        got = max(0, min(amount, spare[who, what]))
        spare[who, what] -= got
        left = amount - got
        status = 'Paid' if not left else 'No date' if day is None else 'Overdue' if day < TODAY else 'Due this week' if day <= TODAY + 6 else 'Later'
        if status in ('Overdue', 'Due this week'):
            totals['overdue' if status == 'Overdue' else 'week'] += left
        lines[at].update(received=rupees(got), left=rupees(left), status=status)
        if left:
            date = None if day is None else (datetime.date(1899, 12, 30) + datetime.timedelta(days=day)).strftime('%d-%b-%Y')
            name = name_of(info[who].get('Client Name'))
            when = 'is due' if day is None else f"{'was' if day < TODAY else 'is'} due on {date}"
            lines[at]['message'] = [f"https://wa.me/{dialled(info[who].get('Phone'))}?text=",
                                    f"Hello{(' ' + name).rstrip()}, a gentle reminder: {what} of Rs {indian(left)} for your project {when}. Thank you."]
    # nothing is lost or made up: a purpose's lines hold what was received for it, up to what they ask
    for key, total in received.items():
        mine = [(at, amount) for _, at, who, what, amount, _ in good if (who, what) == key]
        assert sum(paise(lines[at]['received']) for at, _ in mine) == max(0, min(total, sum(a for _, a in mine)))
    return dict(due=lines, dueTotals={k: rupees(v) for k, v in totals.items()})


def solve(name, entries, tabs, projects, real, month, plan=(), due=(), limits={}):
    known, seen_tabs, project_rows, info, own_tab = [], set(), [], {}, {}
    for p in projects:
        no = str(p.get('Project No') or '')
        fine = no and no.replace('-', '').isalnum() and no.upper() not in known and p.get('Status') in (None, '', 'Active', 'Closed') \
            and not any(bad_money(p[q], 0) for q in ('Design', 'Execution', 'Project') if not blank(p.get(q)))
        state = 1 if fine else 0
        if fine:
            known.append(no.upper())
            info[no.upper()] = p
            own_tab[no.upper()] = p.get('Tab name')
            tab = p.get('Tab name')
            if tab and tab in seen_tabs:
                state, own_tab[no.upper()] = 0, None
            elif tab and tab not in tabs:
                state = 0
        if p.get('Tab name'):
            seen_tabs.add(p['Tab name'])
        noted = any(str(p.get(h)).startswith('=') for h in ('Phone', 'Notes'))
        project_rows.append(2 if state and noted else state)
    tab_moves, tab_rows, by_tab = [], {}, {}
    for no in known:
        tab = own_tab[no]
        if tab not in tabs:
            continue
        read_lists = [[read(row, True, no, known, real) for row in rows] for rows in tabs[tab]]
        by_tab[tab] = no, read_lists
        for side, moves in zip('LM', read_lists):  # the list a typed row is in
            for m in filter(None, moves):
                m['side'] = side
        tab_rows[tab] = [[m['state'] if m else 0 for m in moves] for moves in read_lists]
        tab_moves += [m for moves in read_lists for m in moves if m]
    entry_moves = [read(row, False, party(row.get('Client')), known, real) for row in entries]
    same = {(m['client'], m['day'], m['is_credit'], amount) for m in tab_moves
            for amount in (m['credit'] + m['debit'], m['moved'] if m['out'] or m['into'] else m['credit'] + m['debit'])}
    states = []
    for m in entry_moves:
        twice = m and m['client'] and any((m['client'], m['day'], m['is_credit'], a) in same for a in (m['credit'] + m['debit'], m['moved']))
        states.append(0 if not m else 2 if twice else m['state'])
    ledger = [m for m in entry_moves if m] + tab_moves
    planning = job_lines(plan, known, ledger)
    owing = due_lines(due, info, ledger)
    in_order = sorted(ledger, key=lambda m: m['day'])
    # nothing that reaches or leaves the accounts may be missing from Monthly
    assert all(m['group'] in ('Client receipt', 'Firm income', *COSTS) for m in ledger if m['moved'] and not (m['out'] and m['into']))
    total = lambda rows, f: sum(f(m) for m in rows)
    signed = lambda m: m['moved'] * (-1 if m['out'] else 1)

    accounts = {}
    for acc in ACCOUNTS:
        start = paise(real[acc].get('Opening balance'))
        balance = lambda rows: start + total(rows, lambda m: (m['into'] == acc) * m['moved'] - (m['out'] == acc) * m['moved'])
        mine = [m for m in in_order if acc in (m['out'], m['into'])]
        balances = [start]
        for m in mine:
            balances.append(balances[-1] + (m['moved'] if m['into'] == acc else -m['moved']))
        checked = real[acc].get('Date checked')
        accounts[acc] = dict(now=rupees(balance(ledger)), lines=len(balances), balances=rupees(sum(balances)),
                             difference=rupees(balance([m for m in ledger if m['day'] <= checked]) - paise(real[acc]['Real balance'])) if checked else None)
    pages = {}
    for no in known:
        mine = [m for m in ledger if m['client'] == no]
        got = {r: total([m for m in mine if m['category'] == r], lambda m: m['credit'] - m['debit']) for r in RECEIPTS}
        quote = {r: paise(info[no].get(r.split()[0])) for r in RECEIPTS}
        design, execution, project = RECEIPTS
        pages[no] = {k: rupees(v) for k, v in dict(
            design=got[design], execution=got[execution], project=got[project], designLeft=quote[design] - got[design],
            executionLeft=quote[execution] - got[execution], projectLeft=quote[project] - got[project],
            quoted=sum(quote.values()), received=sum(got.values()), toCome=sum(quote.values()) - sum(got.values()),
            left=total(mine, lambda m: m['credit'] - m['debit']), margin=total(mine, lambda m: m['margin']),
            fee=total([m for m in mine if m['category'] == FEE], lambda m: m['debit'] - m['credit'])).items()}

    # a job's figures, in the order the client's tab shows them. None where the page is blank
    by_job, jobs, notes = planning.pop('jobs'), {}, {}
    money = lambda p: None if p is None else rupees(p)
    for no in known:
        mine, job = [m for m in ledger if m['client'] == no], by_job.get(no)
        design, execution, project = (paise(info[no].get(r.split()[0])) for r in RECEIPTS)
        held = sum(m['credit'] - m['debit'] for m in mine if m['category'] in RECEIPTS[:2]) - sum(m['debit'] - m['credit'] for m in mine if m['category'] == FEE)
        untaken = max(0, held)
        planned = None if not job or job['blanks'] else job['planned']
        expected, still = (job['cost'], job['still']) if job else (None, None)
        profit, real_profit = (project - x if project and x is not None else None for x in (planned, expected))
        with_fees = None if real_profit is None else real_profit + design + execution
        free = sum(m['credit'] - m['debit'] for m in mine) - untaken - still if job else None
        jobs[str(info[no]['Project No'])] = dict(zip(('planned', 'expected', 'plannedProfit', 'expectedProfit', 'withFees', 'still', 'untaken', 'free'),
                                                     map(money, (planned, expected, profit, real_profit, with_fees, still, untaken, free))))
        says = [] if project else ['Add the project quote in Project Information.']
        if job and job['blanks']:
            says.append(f"Plan amounts are missing on {job['blanks']} line{'' if job['blanks'] == 1 else 's'}, so the real profit and free money will be lower.")
        says = says if job else ['No job plan yet.']
        reds = sum(line['state'] == 0 and party(row.get('Client')) == no for row, line in zip(plan, planning['plan']))
        if reds:
            says.append(f'Red lines on the Job plan for this client, left out: {reds}.')
        notes[str(info[no]['Project No'])] = ' '.join(says)

    def running_sum(moves):
        so_far = out = 0
        for m in moves:
            if m:
                so_far += m['credit'] - m['debit']
                out += so_far
        return rupees(out)
    tab_pages = {}
    for tab, (no, (work, material)) in by_tab.items():
        linked = [m for m in in_order if m['client'] == no and not m['in_tab']]
        instalments = [m['credit'] for m in in_order if m['client'] == no and m['group'] == 'Client receipt' and m['credit']]
        reds = sum(row == 0 for rows in tab_rows[tab] for row in rows)
        unpaid = sum(bool(m and m['unpaid']) for m in work + material)
        # the two lists from Entries. A row for both is divided between them
        labour = [{**m, **{k: m[k] - (m['side'] == 'B' and m[k] > 0) * m['share'] for k in ('credit', 'debit')}} for m in linked if m['side'] in ('L', 'B')]
        stuff = [{**m, **{k: m['share'] * (m[k] > 0) if m['side'] == 'B' else m[k] for k in ('credit', 'debit')}} for m in linked if m['side'] in ('M', 'B')]
        parts = {}
        for key, rows, typed in (('labour', labour, work), ('material', stuff, material)):
            # spent on a part: what was charged less what came back, in the list typed in the tab and in the one from Entries
            costs = [m for m in typed + rows if m and m['group'] in COSTS]
            parts.update({f'{key}Linked': len(rows), f'{key}Balances': running_sum(rows), f'{key}Paid': sum(m['margin'] != 0 and m['side'] != 'B' for m in rows),
                          f'{key}Spent': rupees(total(costs, lambda m: m['debit'] - m['credit'])), f'{key}Names': sum(bool(m['payee']) for m in rows)})
        tab_pages[tab] = {**parts, **{k: pages[no][k] for k in ('quoted', 'received', 'toCome', 'left', 'margin', 'fee')},
                          'instalments': rupees(sum(instalments[-8:])), 'work': running_sum(work), 'material': running_sum(material),
                          'linked': len(linked), 'linkedNames': sum(bool(m['payee']) for m in linked), 'linkedBalances': running_sum(linked), 'linkedPaid': sum(m['margin'] != 0 for m in linked),
                          'says': f'Red rows left out until they are fixed: {reds}.' if reds else f'The accounts are not complete. Rows with no Paid from: {unpaid}.' if unpaid else 'Every row is OK.'}

    def spent(rows):
        return rupees(-total([m for m in rows if m['group'] in COSTS], signed))
    when = lambda m: (datetime.date(1899, 12, 30) + datetime.timedelta(days=m['day'])).isoformat()[:7]
    year, number = map(int, month.split('-'))
    months = [f'{(year * 12 + number - 1 - back) // 12}-{(year * 12 + number - 1 - back) % 12 + 1:02}' for back in range(11, -1, -1)]
    trend = []
    for one in months:
        rows = [m for m in ledger if when(m) == one]
        kind = lambda k: spent([m for m in rows if ('Projects' if m['client'] else m['group'] if m['group'] in ('Personal', UNSORTED) else 'Company') == k])
        trend.append(dict(month=one, moneyIn=rupees(total([m for m in rows if m['group'] in ('Client receipt', 'Firm income')], signed)),
                          moneyOut=spent(rows), Projects=kind('Projects'), Company=kind('Company'), Personal=kind('Personal'), **{UNSORTED: kind(UNSORTED)}))
    chosen = [m for m in ledger if when(m) == month]
    categories = {c: spent([m for m in chosen if m['category'] == c]) for c in GROUP if GROUP[c] in COSTS}
    moved_in_tabs = [m for m in tab_moves if m['out'] or m['into']]
    # a bad limit, or one on money that is not spending, is only remarked on
    says = {c: 'OK' if blank(v) else 'OK. Type the monthly limit as a plain number, not below zero. Until then there is no limit.' if bad_money(v, 0)
            else 'OK' if GROUP[c] in COSTS else 'OK. A limit works only for spending.' for c, v in limits.items()}
    limit = {c: paise(v) for c, v in limits.items() if says[c] == 'OK' and not blank(v)}
    over_in = lambda one: {c: p for c in GROUP if c in limit
                           for p in [paise(spent([m for m in ledger if m['category'] == c and when(m) == one])) - limit[c]] if p > 0}
    now = over_in((datetime.date(1899, 12, 30) + datetime.timedelta(days=TODAY)).isoformat()[:7])
    said = ', '.join(f"{c} by {indian(p)}{'' if p % 100 else '.00'}" for c, p in sorted(now.items(), key=lambda one: -one[1]))
    everything, clients = sum(paise(a['now']) for a in accounts.values()), sum(paise(p['left']) for p in pages.values())
    statement = None
    if known:
        no = known[0]  # the first good project is the one the test copy chooses
        page, mine = pages[no], [m for m in ledger if m['client'] == no and m['group'] == 'Client receipt']
        quoted = [rupees(paise(info[no].get(r.split()[0]))) for r in RECEIPTS]
        got = [page[k] for k in ('design', 'execution', 'project')]
        owed = [line['left'] for row, line in zip(due, owing['due']) if line['state'] and line['left'] and party(row.get('Client')) == no]
        add = lambda values: rupees(sum(paise(v) for v in values if v is not None))
        balance = [add((q, -g)) if q else None for q, g in zip(quoted, got)]  # no quote, no balance
        # money for a purpose with no quote: no total balance, and the side note says which quote to type
        missing = [f'{r.split()[0]} quote' for r, q, g in zip(RECEIPTS, quoted, got) if not q and g]
        statement = dict(choose=name_of(f"{info[no]['Project No']} {info[no].get('Client Name') or ''}"),
                         quoted=[*quoted, add(quoted)], received=[*got, add(got)], balance=[*balance, None if missing else add(balance)],
                         note=f"No total balance: type the {' and the '.join(missing)} for this client in Project Information." if missing else '',
                         payments=[len(mine), rupees(total(mine, lambda m: m['credit'] - m['debit']))], dues=[len(owed), add(owed)])
    # what Home says, from the red rows of each tab. A real balance with no date checked is the one red row a case gives that tab
    reds = {'Entries': states.count(0), 'client tabs': sum(row == 0 for lists in tab_rows.values() for rows in lists for row in rows),
            INFO: project_rows.count(0), 'Real balance': sum(not blank(r.get('Real balance')) and blank(r.get('Date checked')) for r in real.values()),
            PLAN: sum(line['state'] == 0 for line in planning['plan']), DUE: sum(line['state'] == 0 for line in owing['due'])}
    unpaid = sum(bool(m['unpaid']) for m in tab_moves)
    status = ('Red rows are left out of the totals until they are fixed. Red rows in ' + ''.join(f'{tab}: {n}. ' for tab, n in reds.items() if n)
              if any(reds.values()) else f'The accounts are not complete. Rows in the client tabs with no Paid from: {unpaid}.' if unpaid else 'Every row is OK.')
    return dict(name=name, limits=limits, entries=entries, tabs=tabs, projects=projects, real=real, month=month, plan=list(plan), due=list(due), expected=dict(
        **planning, **owing, statement=statement, status=status,
        limitRows=says, over={c: rupees(p) for c, p in over_in(month).items()},
        limits={c: rupees(p) for c, p in limit.items() if categories.get(c)}, overNow=f"Over this month's limit: {said}" if said else '', jobs=jobs, notes=notes,
        entries=states, tabRows=tab_rows, projectRows=project_rows, projects={info[no]['Project No']: page for no, page in pages.items()},
        tabs=tab_pages, accounts=accounts, trend=trend, categories={c: v for c, v in categories.items() if v},
        top={**{f'{a} balance now': accounts[a]['now'] for a in ACCOUNTS}, 'All accounts': rupees(everything),
             'Money left for all clients': rupees(clients), "Firm's own money": rupees(everything - clients)},
        shownInEntries=len(moved_in_tabs), shownNames=sum(bool(m['payee']) for m in moved_in_tabs), payees=len(({m['payee'].upper() for m in ledger} | {name_of(row.get('Paid to')).upper() for row in plan}) - {''}), shownNet=rupees(total(moved_in_tabs, signed))))


def in_tab(date, what, category, credit, debit, paid, actual=None, to=None):
    return {k: v for k, v in zip(('Date', 'Description', 'Category', 'Credit', 'Debit', 'Paid from', 'Actually paid', 'Paid to'),
                                 (serial(date), what, category, credit, debit, paid, actual, to)) if v is not None}


def in_entries(date, what, client, category, money_in, money_out, account, to=None, charged=None, part=None, material=None, payee=None):
    return {k: v for k, v in zip(('Date', 'Description', 'Client', 'Category', 'Money in', 'Money out', 'Account', 'To account', 'Charged to client',
                                  'Part', 'Material amount', 'Paid to'),
                                 (serial(date), what, client, category, money_in, money_out, account, to, charged, part, material, payee)) if v is not None}


def patterns():
    """One made-up example of each pattern the design names. The answers below are worked out by hand."""
    real = {'Current': {'Opening balance': 10000, 'Opening date': serial('2026-12-01'), 'Real balance': 83000, 'Date checked': serial('2026-12-10')},
            'Savings': {'Opening balance': 5000, 'Opening date': serial('2026-12-01'), 'Real balance': 20000, 'Date checked': serial('2026-12-20')},
            'Cash': {'Opening balance': 0, 'Opening date': serial('2026-12-01'), 'Real balance': 0, 'Date checked': serial('2026-12-20')}}
    projects = [{'Project No': 'S1', 'Client Name': 'Sample One', 'Status': 'Active', 'Tab name': "S1 Sample's home", 'Design': 20000, 'Execution': 30000, 'Project': 200000},
                {'Project No': 'S2', 'Client Name': 'Sample Two', 'Status': 'Active', 'Tab name': 'S2 Sample', 'Project': 90000},
                {'Project No': 'S3', 'Client Name': 'Sample Three', 'Tab name': 'Not made yet'}]
    tabs = {
        "S1 Sample's home": [[
            in_tab('2026-11-05', 'Old advance', 'Project payment', 15000, None, 'Before start'),
            in_tab('2026-11-06', 'Old labour', None, None, 9000, 'Before start'),
            in_tab('2026-12-02', 'Second instalment, labour', 'Project payment', 52000, None, 'Current'),  # one receipt split in two
            in_tab('2026-12-03', 'Fee', FEE, None, 10000, 'Current to Savings'),
            in_tab('2026-12-04', 'Share of salary', 'Salary', None, 2000, 'No payment'),
            in_tab('2026-12-05', 'Moved to material', 'Other labour', None, 650, 'No payment'),
        ], [
            in_tab('2026-12-02', 'Second instalment, material', 'Project payment', 38000, None, 'Current'),
            in_tab('2026-12-05', 'Moved from labour', 'Other material', 650, None, 'No payment'),
            in_tab('2026-12-06', 'Window glass', 'Glass', None, 24000, 'Current', 19000),  # margin 5,000
            in_tab('2026-12-07', 'Tiles, half', 'Tiles', None, 3000, 'Current'),  # shared with S2
        ]],
        'S2 Sample': [[], [
            in_tab('2026-12-07', 'Tiles, half', 'Tiles', None, 3000, 'Current'),
            in_tab('2026-12-08', 'No account', None, None, 100, None),  # counts for the client only
        ]]}
    entries = [
        in_entries('2026-12-09', 'Margin on glass', None, None, None, 5000, 'Current', 'Savings'),
        in_entries('2026-12-09', 'Salary', None, 'Salary', None, 8000, 'Current'),
        in_entries('2026-12-07', 'Tiles again', 'S2 Sample Two', 'Tiles', None, 3000, 'Current'),  # typed twice?
        in_entries('2026-12-11', 'Advance', 'S2 Sample Two', 'Project payment', 1000, None, 'Cash'),
        in_entries('2026-12-12', 'Design', 'S3 Sample Three', 'Design fee', 500, None, 'Cash'),
        in_entries('2026-11-30', 'Before the opening day', None, 'Office', None, 50, 'Cash'),
        in_entries('2026-12-13', 'Their own word', 'S2 Sample Two', 'Part payment', 2000, None, 'Cash'),  # money in is never spending
        in_entries('2026-12-13', 'A fee without a client', None, FEE, None, 400, 'Current'),
    ]
    case = solve('Patterns', entries, tabs, projects, real, '2026-12', limits={'Salary': 7000, 'Tiles': 9000, 'Office': 0, 'Glass': 50000})
    at = case['expected']
    assert at['over'] == {'Salary': 1000}  # spent: Salary 8,000, Tiles 9,000, Glass 19,000, Office nothing this month
    # 10,000 + 52,000 + 38,000 - 10,000 - 19,000 - 3 x 3,000 - 5,000 - 8,000 - 400; and 1,000 + 500 + 2,000
    assert {a: page['now'] for a, page in at['accounts'].items()} == {'Current': 48600, 'Savings': 20000, 'Cash': 3500}
    # 15,000 - 9,000 + 90,000 - 10,000 - 2,000 - 650 + 650 - 24,000 - 3,000; and 1,000 + 2,000 - 3,000 - 3,000 - 100
    assert [page['left'] for page in at['projects'].values()] == [57000, -3100, 500]
    assert at['projects']['S1']['margin'] == 5000 and at['projects']['S1']['fee'] == 10000 and at['projects']['S1']['received'] == 105000
    assert at['entries'] == [1, 1, 2, 1, 1, 0, 2, 2] and at['tabRows']['S2 Sample'] == [[], [1, 2]] and at['projectRows'] == [1, 1, 0]
    assert at['top']["Firm's own money"] == 72100 - 54400
    # 9,000 + 2,000 + 650; and 24,000 + 3,000 - 650
    s1 = at['tabs']["S1 Sample's home"]
    assert (s1['labourSpent'], s1['materialSpent']) == (11650, 26350)
    # 52,000 + 38,000 + 1,000 + 500 + 2,000; 19,000 + 3 x 3,000 + 8,000 + 400
    assert (at['trend'][-1]['moneyIn'], at['trend'][-1]['moneyOut'], at['trend'][-1][UNSORTED]) == (93500, 36400, 400)
    return case


def parts():
    """Part and Material amount: which list of the client's tab an Entries row shows in. The answers below are worked out by hand."""
    real = {a: {'Opening balance': b, 'Opening date': serial('2026-12-01'), 'Real balance': b, 'Date checked': serial('2026-12-01')}
            for a, b in zip(ACCOUNTS, (100000, 0, 0))}
    projects = [{'Project No': 'P1', 'Client Name': 'Sample Parts', 'Status': 'Active', 'Tab name': 'P1 Sample', 'Project': 200000}]
    tabs = {'P1 Sample': [[in_tab('2026-12-05', 'Typed here, labour', 'Carpenter', None, 1200, 'Current'),
                           in_tab('2026-12-05', 'Typed here, fee', FEE, None, 500, 'Current to Savings')],
                          [in_tab('2026-12-05', 'Typed here, material', 'Plywood', None, 700, 'Current')]]}

    def out(what, category, amount, part=None, material=None, client='P1 Sample Parts', charged=None):
        return in_entries('2026-12-10', what, client, category, None, amount, 'Current', None, charged, part, material)
    entries = [
        out('Blank Part, a labour category', 'Carpenter', 1000),
        out('Blank Part, a material category', 'Plywood', 2000),
        out('Own word, Part Material', 'Glass work', 500, 'Material'),
        out('Both', 'Carpenter', 5000, 'Both', 2000),
        out('Both without an amount', 'Carpenter', 700, 'Both'),
        out('Both, the amount is the whole', 'Plywood', 800, 'Both', 800),
        out('Part overrides the category', 'Plywood', 900, PARTS[0]),
        out('An amount without Both', 'Carpenter', 600, None, 100),
        out('Paid 800, charged 1000, for both', 'Carpenter', 800, 'Both', 400, charged=1000),
        in_entries('2026-12-10', 'Money in', 'P1 Sample Parts', 'Project payment', 20000, None, 'Current'),
        out('Own word, blank Part', 'Glass work', 300),
        out('Neither labour nor material', 'Salary', 250),
        out('No client', 'Office', 450, 'Material', client=None),
        in_entries('2026-12-10', 'Fee moved to Savings', 'P1 Sample Parts', FEE, None, 1500, 'Current', 'Savings', None, 'Material'),
        in_entries('2026-12-10', 'Money back, for both', 'P1 Sample Parts', 'Carpenter', 1000, None, 'Current', None, None, 'Both', 300),
    ]
    case = solve('Part and Material amount', entries, tabs, projects, real, '2026-12')
    at = case['expected']
    page = at['tabs']['P1 Sample']
    assert at['entries'] == [1, 1, 2, 1, 2, 2, 1, 2, 1, 1, 2, 1, 1, 1, 1]
    # labour: 1000, 3000, 700, 800, 900, 600, 600 and 700 back. Material: 2000, 500, 2000, 400 and 300 back. All 14 rows of the client
    assert (page['labourLinked'], page['materialLinked'], page['linked']) == (8, 5, 14)
    # the 1,000 that came back lowers labour by 700 and material by 300
    assert (page['labourSpent'], page['materialSpent']) == (1200 + 7600 - 700, 700 + 4900 - 300)
    # the client: 21,000 less 14,550 from Entries and 2,400 typed in the tab. Current loses 800, not 1,000, for the marked-up row
    assert (page['left'], page['margin'], page['fee']) == (4050, 200, 2000)
    assert {a: acc['now'] for a, acc in at['accounts'].items()} == {'Current': 103800, 'Savings': 2000, 'Cash': 0}
    return case


def planned(client, trade, to=None, amount=None, done=None):
    return {k: v for k, v in zip(PLANNED, (client, trade, to, amount, done)) if v is not None}


def job_plan():
    """The job plan: every matching rule, a return, rows paid from no account and red lines. The answers below are worked out by hand."""
    real = {a: {'Opening balance': b, 'Opening date': serial('2026-12-01')} for a, b in zip(ACCOUNTS, (500000, 0, 0))}
    projects = [{'Project No': 'J1', 'Client Name': 'Job One', 'Tab name': 'J1 Sample', 'Design': 40000, 'Execution': 30000, 'Project': 300000},
                {'Project No': 'J2', 'Client Name': 'Job Two', 'Tab name': 'J2 Sample', 'Design': 10000, 'Project': 100000},
                {'Project No': 'J3', 'Client Name': 'Job Three', 'Tab name': 'J3 Sample', 'Project': 50000}]
    one, two, three = 'J1 Job One', 'J2 Job Two', 'J3 Job Three'
    plan = [
        planned(one, 'Carpenter', 'Carpenter A', 100000), planned(one, 'Plywood', 'Vendor A', 90000), planned(one, 'Electrician', None, 60000),
        planned('J2 Old name', 'Carpenter', 'Ram', 20000),  # only the number counts
        planned(two, 'Carpenter', None, 5000), planned(two, 'Plywood', 'Shop One', 30000),
        planned(two, 'Painter', 'Asha', 8000, True), planned(two, 'Tiles'),
        planned(two, 'Painter', 'asha ', 100), planned(two, 'Project payment', None, 50),  # both red
        planned(two, 'Hardware', 'Shop *', 4000), planned(two, 'Hardware', 'Shop Two', 6000),
        planned(None, None, None, None, False),  # unticked again: an empty line
        planned(two, 'Glass', None, BROKEN),  # red: the amount shows an error
    ]
    plan[5]['Notes'] = BROKEN  # a broken note must not take Shop One's line with it

    def row(what, category, credit, debit, paid='Current', to=None, date='2026-12-05'):
        return in_tab(date, what, category, credit, debit, paid, None, to)

    # a share with no name is on Carpenter A's line but is not paid to them; one that names a person is theirs
    shares = [row('Share of carpentry', 'Carpenter', None, 2000, 'No payment'), row('Share of ply', 'Plywood', None, 1000, 'No payment', 'Vendor A')]
    tabs = {'J1 Sample': [shares, []], 'J3 Sample': [[], []], 'J2 Sample': [[
        row('Payment', 'Project payment', 50000, None), row('Design', 'Design fee', 10000, None),
        row('Fee', FEE, None, 4000, 'Current to Savings'), row('Carpenter', 'Carpenter', None, 12000, to='ram'),
        row('Another carpenter', 'Carpenter', None, 1000, to='Sita'), row('Old painting', 'Painter', None, 7000, 'Before start', 'Asha', '2026-11-20'),
        row('Share of salary', 'Salary', None, 900, 'No payment'), row('Red', 'Carpenter', None, 'ten'),
        row('Red: the name shows an error', 'Plywood', None, 250, to=BROKEN),
    ], [row('No account yet', 'Tiles', None, 2500, None), row('No name', 'Hardware', None, 700)]]}
    entries = [
        in_entries('2026-12-02', 'Payment', one, 'Project payment', 200000, None, 'Current'),
        in_entries('2026-12-03', 'Carpenter', one, 'Carpenter', None, 60000, 'Current', payee='Carpenter A'),
        in_entries('2026-12-04', 'Plywood', one, 'Plywood', None, 95000, 'Current', payee='Vendor A'),
        in_entries('2026-12-05', 'Electrician', one, 'Electrician', None, 20000, 'Current'),
        in_entries('2026-12-06', 'Plywood, marked up', two, 'Plywood', None, 9000, 'Current', charged=10000),
        in_entries('2026-12-07', 'Plywood back', two, 'Plywood', 1500, None, 'Current', payee='Shop One'),
        in_entries('2026-12-08', 'Carpenter', three, 'Carpenter', None, 500, 'Current', payee='Ram'),
        # neither 'Shop *' nor 'Shop Two': a name with a star stands only for itself
        in_entries('2026-12-10', 'Hardware', two, 'Hardware', None, 300, 'Current', payee='Shop Three'),
        # red: read as no name it would count as Shop One's, the only Plywood line of J2
        in_entries('2026-12-11', 'Plywood', two, 'Plywood', None, 4000, 'Current', payee=BROKEN),
    ]
    case = solve('Job plan', entries, tabs, projects, real, '2026-12', plan)
    at = case['expected']
    assert [l['state'] for l in at['plan']] == [1, 1, 1, 1, 1, 2, 1, 2, 0, 0, 1, 1, None, 0]
    assert [l['paid'] for l in at['plan']] == [62000, 96000, 20000, 12000, 1000, 7500, 7000, 2500, None, None, 0, 0, None, None]
    assert [l['left'] for l in at['plan']] == [38000, 0, 40000, 8000, 4000, 22500, 0, 0, None, None, 4000, 6000, None, None]
    # two red rows in J2's tab and one in Entries, and three red lines of J2: Painter twice, Project payment, the broken amount
    assert at['status'].endswith('Red rows in Entries: 1. client tabs: 2. Job plan: 3. ')
    assert at['notes']['J2'].endswith('Red lines on the Job plan for this client, left out: 3.')
    assert at['outside'] == dict(count=3, amount=1900)  # 700 Hardware could be either line; 900 salary; Shop Three. J3 has no plan
    assert [at['projects'][j]['left'] for j in ('J1', 'J2', 'J3')] == [22000, 23100, -500]
    jobs = {no: tuple(at['jobs'][no].values()) for no in ('J1', 'J2', 'J3')}
    assert jobs['J1'] == (250000, 256000, 50000, 44000, 114000, 78000, 0, -56000)
    assert jobs['J2'] == (None, 76400, None, 23600, 33600, 44500, 6000, -27400)  # a plan amount is missing
    assert jobs['J3'] == (None, None, None, None, None, None, 0, None)
    # Shop One: the 9,000 with no name is on their line, the only Plywood line of J2, so it is theirs: 9,000 - 1,500 back = 7,500
    assert at['people'] == {'CARPENTER A': dict(paid=60000, left=38000), 'VENDOR A': dict(paid=96000, left=0), 'RAM': dict(paid=12500, left=8000),
                            'SITA': dict(paid=1000, left=0), 'SHOP ONE': dict(paid=7500, left=22500), 'ASHA': dict(paid=7000, left=0),
                            'SHOP *': dict(paid=0, left=4000), 'SHOP TWO': dict(paid=0, left=6000), 'SHOP THREE': dict(paid=300, left=0)}
    without = solve('Job plan', entries, tabs, projects, real, '2026-12')['expected']
    assert all(at[k] == without[k] for k in ('accounts', 'projects', 'top'))  # a plan changes no money
    return case


def expected_on(client, what, amount=None, days=None):
    return {k: v for k, v in zip(DUE_TYPED, (client, what, amount, None if days is None else TODAY + days)) if v is not None}


def due_money():
    """Payments due: instalments filled by date, a refund, every status and red lines. The answers below are worked out by hand."""
    real = {a: {'Opening balance': 0, 'Opening date': serial('2026-12-01')} for a in ACCOUNTS}
    projects = [{'Project No': 'D1', 'Client Name': 'Asha & Sons', 'Phone': '+91 98765 43210'},
                {'Project No': 'D2', 'Client Name': 'सुनीता #2', 'Phone': '98765432101', 'Notes': BROKEN},  # eleven digits and no +: not dialled
                {'Project No': 'D3', 'Client Name': BROKEN, 'Phone': '098765 43210'},  # a name that shows an error, and a leading 0
                {'Project No': 'D4', 'Client Name': 'Phone broken', 'Phone': BROKEN}]
    one, two = 'D1 Asha & Sons', 'D2 सुनीता #2'
    projects[0].update({'Tab name': 'D1 Sample', 'Design': 20000, 'Project': 200000})
    # the firm's own side of D1's job: none of these words or amounts may show on the Statement
    tabs = {'D1 Sample': [[in_tab('2026-12-01', 'Extra design', 'Design fee', 1000, None, 'Cash'),
                           in_tab('2026-12-05', 'Ply for Vendor A, our margin 5,654.32', 'Plywood', None, 17999.99, 'Current', 12345.67, 'Vendor A'),
                           in_tab('2026-12-05', 'Our fee', FEE, None, 4321.09, 'Current to Savings')], []]}
    entries = [in_entries('2026-12-02', 'Advance', one, 'Project payment', 45000, None, 'Current'),
               in_entries('2026-12-03', 'Design', one, 'Design fee', 20000, None, 'Current'),
               in_entries('2026-12-04', 'Sent back', one, 'Project payment', None, 5000, 'Current'),
               in_entries('2026-12-06', 'Tiles', one, 'Tiles', None, 2222.22, 'Current', None, 3333.33, payee='Vendor B'),
               # money for a purpose with no quote: the Statement's total balance is left blank
               in_entries('2026-12-07', 'Site work', one, 'Execution fee', 4000, None, 'Current')]
    due = [expected_on(one, 'Project payment', 30000, -10), expected_on(one, 'Project payment', 30000, 3),
           expected_on(one, 'Project payment', 40000, -2), expected_on(one, 'Design fee', 20000), expected_on(one, 'Execution fee', 10000),
           expected_on(two, 'Project payment', 5000, 30), expected_on(two, 'Carpenter', 100), expected_on(two, 'Project payment'),
           expected_on(two, 'Design fee', 150000.5, 30), expected_on('D3', 'Project payment', 1000, 1),
           expected_on(two, 'Project payment', BROKEN, 30)]  # red: the amount shows an error
    for row in [*entries, *(row for rows in tabs['D1 Sample'] for row in rows)]:
        row['Description'] = f"SECRET {row['Description']}"
        row['Paid to'] = f"SECRET {row.get('Paid to', 'vendor')}"
    for line in due:
        line['Notes'] = 'SECRET note'
    # typed with + in front: none of these may drop its row
    due[2]['Notes'] = entries[1]['Description'] = tabs['D1 Sample'][0][0]['Description'] = BROKEN
    limits = {'Design fee': 'ten', 'Fee or margin taken': -5, 'Tiles': -5, 'Project payment': 1000}
    case = solve('Payments due', entries, tabs, projects, real, '2026-12', due=due, limits=limits)
    # as a number cell reads: no trailing zeros, or SEARCH could never find it
    case['secret'] = ['SECRET', 'Vendor', 'margin', '12345.67', '17999.99', '5654.32', '4321.09', '2222.22', '3333.33', '1111.11']
    at = case['expected']
    assert [l['state'] for l in at['due']] == [1, 1, 2, 1, 1, 1, 0, 0, 1, 1, 0]
    assert at['projectRows'] == [1, 2, 1, 2]  # a broken note or phone is remarked on, and its row still counts
    # the 4,000 of execution fee goes to its line of 10,000, which keeps 6,000
    assert [l['received'] for l in at['due']] == [30000, 0, 10000, 20000, 4000, 0, None, None, 0, 0, None]
    assert [l['left'] for l in at['due']] == [0, 30000, 30000, 0, 6000, 5000, None, None, 150000.5, 1000, None]
    assert [l['status'] for l in at['due']] == ['Paid', 'Due this week', 'Overdue', 'Paid', 'No date', 'Later', None, None, 'Later', 'Due this week', None]
    assert at['dueTotals'] == dict(overdue=30000, week=31000)
    sent = [l['message'] for l in at['due']]
    assert [m is None for m in sent] == [True, False, False, True, False, False, True, True, False, False, True]
    assert sent[2][0] == 'https://wa.me/919876543210?text=' and sent[5][0] == 'https://wa.me/?text='
    assert sent[2][1].startswith('Hello Asha & Sons, a gentle reminder: Project payment of Rs 30,000 for your project was due on ')
    assert 'Rs 1,50,000.50 for' in sent[8][1]
    assert sent[9][0] == 'https://wa.me/919876543210?text=' and sent[9][1].startswith('Hello, a gentle reminder: Project payment of Rs 1,000 ')
    assert at['statement']['received'] == [21000, 4000, 40000, 65000] and at['statement']['dues'] == [3, 66000]
    assert at['statement']['payments'] == [5, 65000]  # the refund is one of them
    # quoted 2,20,000 less received 65,000 is 1,55,000, but the balances -1,000 and 1,60,000 make 1,59,000: so no total
    assert at['statement']['balance'] == [-1000, None, 160000, None]
    assert 'type the Execution quote for' in at['statement']['note']
    plain = solve('Payments due', entries, tabs, projects, real, '2026-12', due=due)['expected']
    assert all(at[k] == plain[k] for k in ('accounts', 'projects', 'statement', 'due', 'trend'))  # a limit changes no money
    without = solve('Payments due', entries, tabs, projects, real, '2026-12')['expected']
    assert all(at[k] == without[k] for k in ('accounts', 'projects', 'top'))  # a line that is due changes no money
    return case


def made_up(seed, entries, clients, per_list, lines=8):
    """Random rows. About one in seven has something wrong with it."""
    rnd = random.Random(seed)
    day = lambda: rnd.randint(serial('2026-06-02'), serial('2027-05-28'))
    amount = lambda: rnd.randint(1, 9_000_000) / 100
    names = lambda *groups: [c for c in GROUP if GROUP[c] in groups]
    # the same name in two spellings, and one with a pattern character
    paid_to = lambda: {'Paid to': rnd.choice(['Ram', 'ram ', 'Sita', 'Shop One', 'Shop *', 'Vendor A'])} if rnd.random() < 0.6 else {}
    projects = [{'Project No': f'R{i}', 'Client Name': f'Sample client {i}', 'Status': rnd.choice(['Active', 'Closed']), 'Tab name': f'R{i} Sample',
                 'Design': rnd.choice([None, amount()]), 'Execution': amount(), 'Project': amount(),
                 'Phone': (None, '98765 43210', '+91-98765-43210', '12345', '098765 43210', 9876543210,
                           '98765432101', '919876543210', '+1 415 555 2671')[i % 9]} for i in range(1, clients + 1)]
    projects += [{'Project No': 'R1', 'Client Name': 'Number used twice'}, {'Project No': 'two words'}, {'Client Name': 'No number'},
                 {'Project No': 'X1', 'Status': 'Paused'}, {'Project No': 7, 'Client Name': 'No tab'}, {'Project No': 'X2', 'Tab name': 'R2 Sample'}]

    def spoil(row, choices):
        if rnd.random() < 0.15:
            row = dict(row)
            heading, value = rnd.choice(choices)
            if blank(value):
                row.pop(heading, None)
            else:
                row[heading] = value
        return row

    def tab_row():
        row = {'Date': day(), 'Description': 'made up', **paid_to()}
        kind = rnd.random()
        if kind < 0.2:
            row.update({'Credit': amount(), 'Category': rnd.choice(RECEIPTS), 'Paid from': rnd.choice(ACCOUNTS)})
        elif kind < 0.3:
            row.update({'Debit': amount(), 'Category': FEE, 'Paid from': rnd.choice(['Current to Savings', 'Cash to Savings', 'No payment'])})
        elif kind < 0.4:
            row.update({rnd.choice(['Credit', 'Debit']): amount(), 'Category': rnd.choice(names('Labour', 'Company')), 'Paid from': 'No payment'})
        elif kind < 0.5:
            row.update({'Date': row['Date'] - 365, rnd.choice(['Credit', 'Debit']): amount(), 'Paid from': 'Before start',
                        'Category': rnd.choice([None, *names('Labour', 'Client receipt')])})
        elif kind < 0.55:
            row.update({'Credit': amount(), 'Category': rnd.choice(names('Materials')), 'Paid from': rnd.choice(ACCOUNTS)})
        else:
            row.update({'Debit': amount(), 'Category': rnd.choice(names('Labour', 'Materials', 'Company')), 'Paid from': rnd.choice(ACCOUNTS)})
            if rnd.random() < 0.3:
                row['Actually paid'] = round(row['Debit'] * rnd.uniform(0.6, 1.1), 2)
        return {k: v for k, v in spoil(row, [
            ('Date', None), ('Date', 'soon'), ('Date', serial('2026-05-20')), ('Credit', 5), ('Debit', 5), ('Debit', 'ten'), ('Debit', 10.005),
            ('Debit', -5), ('Category', None), ('Category', None), ('Category', 'Gold'), ('Category', FEE), ('Category', 'Medical'), ('Category', 'Design fee'), ('Category', 'Other income'), ('Category', UNSORTED),
            ('Paid from', None), ('Paid from', 'Bank'), ('Paid from', 'No payment'), ('Paid from', 'Before start'), ('Paid from', 'Current to Savings'),
            ('Actually paid', 3), ('Actually paid', -3), ('Actually paid', 'x')]).items() if v is not None}

    def entry_row():
        row = {'Date': day(), 'Description': 'made up', 'Account': rnd.choice(ACCOUNTS), **paid_to()}
        who = rnd.choice([f'R{i} Sample client {i}' for i in range(1, clients + 1)] + ['7 No tab', 'r1'])
        kind = rnd.random()
        if kind < 0.15:
            row.update({'Money out': amount(), 'To account': rnd.choice([a for a in ACCOUNTS if a != row['Account']])})
            if rnd.random() < 0.3:
                row.update({'Client': who, 'Category': FEE})
        elif kind < 0.45:
            row.update({'Money out': amount(), 'Category': rnd.choice(names('Company', 'Personal'))})
        elif kind < 0.5:
            row.update({'Money in': amount(), 'Category': rnd.choice(names('Company', 'Firm income'))})
        elif kind < 0.65:
            row.update({'Money in': amount(), 'Client': who, 'Category': rnd.choice(names('Client receipt', 'Materials'))})
        else:
            row.update({'Money out': amount(), 'Client': who, 'Category': rnd.choice(names('Labour', 'Materials', 'Client receipt'))})
            if rnd.random() < 0.3:
                row['Charged to client'] = round(row['Money out'] * rnd.uniform(0.9, 1.5), 2)
        if rnd.random() < 0.5:
            row['Part'] = rnd.choice([*PARTS, 'Both', 'Both'])
        if row.get('Part') == 'Both' and rnd.random() < 0.85 or rnd.random() < 0.03:
            whole = row.get('Charged to client') or row.get('Money in') or row.get('Money out')
            row['Material amount'] = rnd.choice([round(whole * rnd.uniform(0.05, 0.95), 2)] * 8 + [round(whole, 2), round(whole + 1, 2), 'some'])
        return spoil(row, [
            ('Date', None), ('Date', 46000.5), ('Date', serial('2026-05-20')), ('Client', None), ('Client', 'Z9 Nobody'), ('Client', 'X1'), ('Client', 'R1'),
            ('Category', None), ('Category', 'Gold'), ('Category', 'Other income'), ('Category', FEE), ('Category', 'Design fee'), ('Category', UNSORTED), ('Money in', 5), ('Money out', 'ten'),
            ('Money out', 0), ('Account', None), ('Account', 'Bank'), ('To account', 'Savings'), ('To account', 'Bank'), ('Charged to client', 7), ('Charged to client', -7)])
    tabs = {f'R{i} Sample': [[tab_row() for _ in range(per_list)] for _ in range(2)] for i in range(1, clients + 1)}
    rows = [entry_row() for _ in range(entries)]
    good = [(no, row) for no in range(1, clients + 1) for row in tabs[f'R{no} Sample'][0] if row.get('Paid from') in ACCOUNTS]
    for no, row in rnd.sample(good, min(5, len(good))):  # the same payment typed in both places
        rows.append(move(row, f'R{no} Sample client {no}', PARTS[0]))
    real = {a: {'Opening balance': b, 'Opening date': serial('2026-06-01'), 'Real balance': 1000, 'Date checked': serial('2026-12-15')}
            for a, b in zip(ACCOUNTS, (50000.5, 0, -1200))}

    def plan_line(i):
        row = planned(f'R{i} Sample client {i}', rnd.choice(names(*COSTS)), rnd.choice([None, None, 'Ram', 'ram ', 'Sita', 'Shop One', 'Shop *', 'Vendor A']),
                      rnd.choice([None, *[amount()] * 9]), rnd.choice([None] * 6 + [True, False]))
        if rnd.random() < 0.1:
            heading, value = rnd.choice([('Client', 'Z9 Nobody'), ('Trade', None), ('Trade', 'Project payment'), ('Plan', 'ten'), ('Plan', -5)])
            row.pop(heading, None)
            if value is not None:
                row[heading] = value
        return row
    plan = [plan_line(i) for i in range(1, clients + 1) for _ in range(lines)]
    # one line whose returns are above its payments: the first, so that no line above can make it red
    plan[0] = planned('R1 Sample client 1', 'Glass', 'Vendor A', 5000)
    rows.append(in_entries('2027-02-01', 'made up', 'R1 Sample client 1', 'Glass', 90_000_000, None, 'Current', payee='Vendor A'))

    def due_line(i):
        row = expected_on(f'R{i} Sample client {i}', rnd.choice(RECEIPTS), rnd.choice([amount(), rnd.randint(1, 300) * 10000]),  # some above all that was received
                          rnd.choice([None, 0, 6, 7, -1, rnd.randint(-60, 60), rnd.randint(-60, 60), rnd.randint(-60, 60)]))
        if rnd.random() < 0.1:
            heading, value = rnd.choice([('Client', 'Z9 Nobody'), ('Client', None), ('For', 'Carpenter'), ('For', None), ('Amount', None), ('Amount', 'ten'),
                                         ('Amount', 0), ('Amount', 10.005), ('Due date', 'soon'), ('Due date', TODAY + 0.5)])
            row.pop(heading, None)
            if value is not None:
                row[heading] = value
        return row
    due = [due_line(i) for i in range(1, clients + 1) for _ in range(lines)]
    # bad limits and limits on money received, which change nothing; some limits far below and some far above what is spent
    limits = {'Paint': 'ten', 'Hamali': -5, 'Design fee': 'ten', 'Fee or margin taken': -5, 'Project payment': 1000, 'Salary': 0, 'Fuel': 1000, 'Tiles': 500.5, 'Carpenter': 20000, 'Office': 90_000_000, 'Other material': 150000}
    return entries_of(rows), tabs, projects, real, '2027-02', plan, due, limits


def entries_of(rows):
    return [{k: v for k, v in row.items() if v is not None} for row in rows]


def move(row, client, part):
    """A client tab's row as it would be typed in Entries. Part keeps it in the list it came from."""
    account, into = PAID[row['Paid from']]
    paid, actual = row.get('Debit'), row.get('Actually paid')
    return dict(zip(('Date', 'Description', 'Client', 'Category', 'Money in', 'Money out', 'Account', 'To account', 'Charged to client', 'Part', 'Paid to'),
                    (row.get('Date'), row.get('Description'), client, row.get('Category'), row.get('Credit'),
                     paid if actual is None else actual, account, into, None if actual is None else paid, part, row.get('Paid to'))))


def swapped(entries, tabs, projects, real, month, plan, due, limits):
    """Every good payment of a client tab typed in Entries instead. Balances must not change."""
    names = {p.get('Tab name'): f"{p['Project No']} {p['Client Name']}" for p in projects if p.get('Tab name') and p.get('Client Name')}
    known = [party(n) for n in names.values()]
    entries, left = list(entries), {}
    for tab, lists in tabs.items():
        left[tab] = []
        for part, rows in zip(PARTS, lists):  # the first list is labour and execution, the second material
            goes = [PAID.get(r.get('Paid from'), (None,))[0] and read(r, True, party(names[tab]), known, real) and r.get('Actually paid') != 0 for r in rows]
            entries += entries_of(move(r, names[tab], part) for r, g in zip(rows, goes) if g)
            left[tab].append([r for r, g in zip(rows, goes) if not g])
    return entries, left, projects, real, month, plan, due, limits


if __name__ == '__main__':
    small = made_up(1, 300, 4, 60)
    half_filled = {**small[3], 'Current': {k: v for k, v in small[3]['Current'].items() if k != 'Date checked'}}  # the opening still counts
    cases = [patterns(), solve('Nothing typed', [], {}, [], half_filled, small[4]), solve('Random', *small), solve('The same, typed in Entries', *swapped(*small)), solve('Large', *made_up(2, 4500, 15, 200, 66)), parts(),
             job_plan(), due_money()]
    one, other = (c['expected'] for c in cases[2:4])
    assert one['top'] == other['top'] and one['projects'] == other['projects'] and one['trend'] == other['trend']
    assert one['plan'] == other['plan'] and one['jobs'] == other['jobs'] and one['people'] == other['people']
    assert any((line['paid'] or 0) < 0 for line in one['plan'])
    assert one['due'] == other['due']
    assert one['over'] and one['over'] == other['over'] and one['overNow'] == other['overNow']
    assert {line['status'] for line in one['due']} >= {'Paid', 'Overdue', 'Due this week', 'Later', 'No date', None}
    without = solve('Random', *small[:6])['expected']
    assert all(one[k] == without[k] for k in ('accounts', 'projects', 'top'))
    spent = lambda at: {tab: (p['labourSpent'], p['materialSpent']) for tab, p in at['tabs'].items()}
    assert spent(one) == spent(other)  # typed in Entries with the same Part, a part's spending must not change
    json.dump(cases, open(sys.argv[1], 'w', encoding='utf-8'))
    for c in cases:
        states = c['expected']['entries'] + [s for lists in c['expected']['tabRows'].values() for rows in lists for s in rows]
        print(f"{c['name']}: {len(states)} rows, {states.count(0)} left out, {states.count(2)} with a remark")
