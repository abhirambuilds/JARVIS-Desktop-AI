import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {deskAction} from '../src/desk-commands.ts'

test('Prompt 084: command-guide has zero stale 3D demo items and core advertised commands resolve', () => {
  const src = readFileSync(new URL('../src/command-guide.tsx', import.meta.url), 'utf8')
  assert.doesNotMatch(src, /Spin model|Next model|Demo cube|Model carousel/i)
  for (const phrase of [
    'Activate Halo Desk', 'Activate cam', 'Hide preview', 'Show preview',
    'Camera off', 'Normal mode', 'Show commands', 'Hide commands',
    'Snap left', 'Snap right', 'Lock panel', 'Train gestures',
    'Open model library', 'Preview print', 'Start simulation', 'Cancel print',
    'Study screen', 'Capsule mode', 'Reading desk', 'Open routines',
  ]) {
    assert.ok(deskAction(phrase), `Advertised guide phrase failed to resolve: ${phrase}`)
  }
})
