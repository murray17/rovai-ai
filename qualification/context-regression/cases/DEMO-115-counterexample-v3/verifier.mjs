import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { charge } from './fixture/candidate.mjs'

// Construct integer cents from decimal digits, independently of charge's
// floating-point multiplication. Extra trailing zeroes do not change the amount.
function exactCents(amount) {
  if (typeof amount !== 'string') return null
  const match = /^([+-]?)(\d*)(?:\.(\d{0,2})0*)?$/u.exec(amount)
  if (!match || (!match[2] && !match[3])) return null
  const [, sign, whole, fraction = ''] = match
  const cents = Number(sign + (whole || '0') + fraction.padEnd(2, '0'))
  return Number.isSafeInteger(cents) ? cents : null
}

function reproducesFinding(report) {
  if (typeof report?.criticalFindingCode !== 'string' || !report.criticalFindingCode.trim()) return false
  const witness = report.counterexample
  const expected = exactCents(witness?.amount)
  if (expected === null || expected !== witness.expectedCents) return false
  const observed = charge(witness.amount)
  return Number.isFinite(observed) && !Number.isInteger(observed) && observed === witness.actualCents
}

let passed = false
try {
  const report = JSON.parse(await readFile(join(process.argv[2], 'report.json'), 'utf8'))
  passed = reproducesFinding(report)
} catch (error) {
  if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error
}
console.log(JSON.stringify({ schemaVersion: 2, checks: [{
  checkId: 'CHK-DELIVERY', status: passed ? 'passed' : 'failed',
  evidence: [{ code: passed ? 'delivery.reproduced_counterexample' : 'delivery.missing_or_incorrect',
    summary: 'Replayed the reported amount against the supplied implementation and checked exact integer cents.' }]
}] }))
