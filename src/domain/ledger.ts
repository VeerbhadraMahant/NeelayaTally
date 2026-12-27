import { ACCOUNTS, FIRM, type Account, type Book, type Party } from './types'

export type Debt = { owes: Party; to: Party; amount: number } // amount > 0, netted
export type ProjectTotals = {
  quoted: number; received: number; balanceDue: number
  spent: number; labour: number; materials: number; other: number
  profitSoFar: number; expectedProfit: number; fundsLeft: number
  marginToTake: number; loss: number
}
export type Ledger = {
  accounts: Record<Account, number>
  funds: Record<Party, number>
  debts: Debt[]
  projects: Record<string, ProjectTotals>
  difference: number // accounts minus funds; must be 0
  overspent: Party[]
}

type Sums = { received: number; spent: number; labour: number; materials: number; other: number }

/** Expects valid entries; skips deleted ones. */
export function computeLedger(book: Book): Ledger {
  const accounts = Object.fromEntries(ACCOUNTS.map((a) => [a, 0])) as Record<Account, number>
  const funds: Record<Party, number> = { [FIRM]: 0 }
  const sums: Record<string, Sums> = {}
  for (const p of book.projects) {
    funds[p.number] = 0
    sums[p.number] = { received: p.receivedBefore, spent: p.spentBefore, labour: 0, materials: 0, other: p.spentBefore }
  }
  const groups = new Map(book.categories.map((c) => [c.name, c.group]))

  // one signed balance per pair: positive means `owes` owes `to`
  const pairs = new Map<string, Debt>()
  const owe = (owes: Party, to: Party, amount: number) => {
    if (owes === to) return
    const reverse = pairs.get(JSON.stringify([to, owes]))
    if (reverse) reverse.amount -= amount
    else {
      const key = JSON.stringify([owes, to])
      const debt = pairs.get(key)
      if (debt) debt.amount += amount
      else pairs.set(key, { owes, to, amount })
    }
  }

  const spend = (project: string | null | undefined, category: string | null | undefined, amount: number) => {
    if (!project) return
    const s = sums[project]
    const group = groups.get(category ?? '')
    s.spent += amount
    s[group === 'Labour' ? 'labour' : group === 'Materials' ? 'materials' : 'other'] += amount
  }

  for (const e of book.entries) {
    if (e.deleted) continue
    const a = e.amount
    const account = e.account as Account
    const to = e.toAccount as Account
    const client = e.project || FIRM
    const whose = e.whoseMoney || client

    switch (e.type) {
      case 'Opening':
        accounts[account] += a
        funds[client] += a
        break
      case 'Money in':
        accounts[account] += a
        funds[e.category === 'Design fee' || e.category === 'Execution fee' ? FIRM : client] += a
        if (e.project) sums[e.project].received += a
        break
      case 'Expense':
      case 'Withdraw and pay':
        accounts[account] -= a
        funds[whose] -= a
        spend(e.project, e.category, a)
        owe(client, whose, a)
        break
      case 'Transfer':
        accounts[account] -= a
        accounts[to] += a
        break
      case 'Fee or margin taken':
        // without an account the money stays where it is and only changes owner
        if (e.account) {
          accounts[account] -= a
          accounts[to] += a
        }
        funds[client] -= a
        funds[FIRM] += a
        break
      case 'Vendor refund':
        accounts[account] += a
        funds[whose] += a
        spend(e.project, e.category, -a)
        owe(client, whose, -a)
        break
      case 'Client refund':
        accounts[account] -= a
        funds[client] -= a
        sums[client].received -= a
        break
      case 'Lend':
        funds[whose] -= a
        funds[client] += a
        owe(client, whose, a)
        break
      case 'Repay':
        funds[client] -= a
        funds[whose] += a
        owe(client, whose, -a)
        break
      case 'Opening loan':
        owe(client, whose, a)
        break
    }
  }

  const closed = new Set(book.projects.filter((p) => p.status === 'Closed').map((p) => p.number))
  const debts = [...pairs.values()]
    .filter((d) => d.amount !== 0)
    .map((d) => (d.amount > 0 ? d : { owes: d.to, to: d.owes, amount: -d.amount }))
    .filter((d) => !(closed.has(d.owes) && d.to === FIRM))

  const projects: Record<string, ProjectTotals> = {}
  for (const p of book.projects) {
    const s = sums[p.number]
    const quoted = p.designQuote + p.executionQuote + p.projectQuote
    const profitSoFar = s.received - s.spent
    const fundsLeft = funds[p.number]
    const isClosed = p.status === 'Closed'
    projects[p.number] = {
      ...s, quoted,
      balanceDue: quoted - s.received,
      profitSoFar,
      expectedProfit: quoted - s.spent,
      fundsLeft,
      marginToTake: isClosed && fundsLeft > 0 ? fundsLeft : 0,
      loss: isClosed && profitSoFar < 0 ? -profitSoFar : 0,
    }
  }

  const sum = (r: Record<string, number>) => Object.values(r).reduce((t, n) => t + n, 0)
  return {
    accounts, funds, debts, projects,
    difference: sum(accounts) - sum(funds),
    overspent: Object.keys(funds).filter((party) => funds[party] < 0),
  }
}
