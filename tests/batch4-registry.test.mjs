import test from 'node:test'
import assert from 'node:assert/strict'
import {deskAction, deskCommands} from '../src/desk-commands.ts'

test('Prompt 031: deskCommands has zero conflicting aliases and every alias round-trips', () => {
  const owners = new Map()
  let distinctCount = 0
  let aliasCount = 0
  for (const [key, aliases] of Object.entries(deskCommands)) {
    distinctCount++
    for (const alias of aliases) {
      aliasCount++
      const norm = alias.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()
      assert.equal(owners.has(norm), false, `Alias conflict: "${alias}" in ${owners.get(norm)} and ${key}`)
      owners.set(norm, key)
      assert.equal(deskAction(alias), key, `Alias "${alias}" did not resolve to ${key}`)
    }
  }
  assert.ok(distinctCount >= 70, `Expected >=70 distinct desk behaviors, got ${distinctCount}`)
  assert.ok(aliasCount >= 200, `Expected >=200 aliases, got ${aliasCount}`)
})
