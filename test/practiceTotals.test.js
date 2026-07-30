import test from 'node:test'
import assert from 'node:assert/strict'
import { normalisePracticeTotals } from '../src/practiceTotals.js'

test('normalises bigint strings from the RPC response', () => {
  assert.deepEqual(
    normalisePracticeTotals([
      { scripture_total: '12', prostration_total: '34' },
    ]),
    { scripture: 12, prostration: 34 },
  )
})

test('uses zero for an empty RPC response', () => {
  assert.deepEqual(normalisePracticeTotals([]), {
    scripture: 0,
    prostration: 0,
  })
})

test('uses zero for null, negative, or invalid totals', () => {
  assert.deepEqual(
    normalisePracticeTotals([
      { scripture_total: null, prostration_total: 'invalid' },
    ]),
    { scripture: 0, prostration: 0 },
  )
  assert.deepEqual(
    normalisePracticeTotals([
      { scripture_total: -1, prostration_total: -2 },
    ]),
    { scripture: 0, prostration: 0 },
  )
})
