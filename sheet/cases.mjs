// Makes made-up rows and has the app itself work out the answers: node sheet/cases.mjs cases.json
// build.py puts both into a test copy of the sheet, which then compares them.
import { writeFileSync } from 'node:fs'
import { runnerImport } from 'vite'

const { module } = await runnerImport('./sheet/cases.ts')
writeFileSync(process.argv[2], JSON.stringify(module.cases))
for (const c of module.cases) console.log(`${c.name}: ${c.tabs.Entries.length} rows, ${c.expected.rowsOk.filter(Boolean).length} good`)
