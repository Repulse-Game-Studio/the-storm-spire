import { test } from 'node:test'
import assert from 'node:assert/strict'
import { T } from '../src/spire/tuning.ts'

test('fight clock is 5:00', () => {
  assert.equal(T.FIGHT_SECONDS, 300)
})
