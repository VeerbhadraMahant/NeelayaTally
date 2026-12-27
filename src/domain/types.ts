export const FIRM = 'Firm'
export type Party = string // FIRM or a project number

export const ACCOUNTS = ['Current', 'Savings', 'Cash'] as const
export type Account = (typeof ACCOUNTS)[number]

export const ENTRY_TYPES = ['Money in', 'Expense', 'Withdraw and pay', 'Transfer',
  'Fee or margin taken', 'Vendor refund', 'Client refund', 'Lend', 'Repay',
  'Opening', 'Opening loan'] as const
export type EntryType = (typeof ENTRY_TYPES)[number]

export type Entry = {
  id: string; date: string; type: EntryType; amount: number
  account: Account | null; project: string | null; category: string | null
  paidTo: string; note: string; toAccount: Account | null; whoseMoney: Party | null
  deleted: boolean; changedBy: string; changedAt: string
}

export type Project = {
  number: string; client: string; status: 'Active' | 'Closed'
  designQuote: number; executionQuote: number; projectQuote: number
  receivedBefore: number; spentBefore: number
}

export const GROUPS = ['Client receipt', 'Firm income', 'Labour', 'Materials', 'Company', 'Personal'] as const
export type Group = (typeof GROUPS)[number]
export type Category = { name: string; group: Group; archived: boolean }
export type Book = { entries: Entry[]; projects: Project[]; categories: Category[] }

// To be confirmed with the client. The rules depend on the three 'Client receipt' names.
const NAMES: Record<Group, string[]> = {
  'Client receipt': ['Design fee', 'Execution fee', 'Project payment'],
  'Firm income': ['Other income'],
  Labour: ['Carpenter', 'Painter', 'Electrician', 'False ceiling', 'Tiling', 'Civil and demolition',
    'Other labour', 'Transport', 'Hamali'],
  Materials: ['Plywood', 'Laminate', 'Hardware', 'Electrical material', 'Paint', 'Tiles', 'Glass',
    'Other material'],
  Company: ['Fuel', 'Vehicle and Fastag', 'Office', 'Phone and internet', 'Software', 'Maintenance',
    'Registration', 'Site food', 'Miscellaneous'],
  Personal: ['Owner drawings', 'Food and party', 'Personal travel', 'Medical', 'Other personal'],
}

export const DEFAULT_CATEGORIES: Category[] = GROUPS.flatMap((group) =>
  NAMES[group].map((name) => ({ name, group, archived: false })))
