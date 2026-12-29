import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import { deskAction } from '../src/desk-commands.ts'

const require = createRequire(import.meta.url)

test('Open Skydive voice aliases resolve cleanly', () => {
  assert.equal(deskAction('capsule mode'), 'capsule')
  assert.equal(deskAction('floating capsule'), 'capsule')
  assert.equal(deskAction('exit capsule'), 'exitCapsule')
  assert.equal(deskAction('guide mode'), 'guideMode')
  assert.equal(deskAction('hint mode'), 'guideMode')
  assert.equal(deskAction('act mode'), 'actMode')
  assert.equal(deskAction('show companion'), 'showCompanion')
  assert.equal(deskAction('hide companion'), 'hideCompanion')
  assert.equal(deskAction('clear highlights'), 'clearHighlights')
})

test('Privacy blacklist persists custom keywords and blocks sensitive titles', () => {
  const { loadBlacklist, saveBlacklist, matchBlockedTitle } = require('../desktop/privacy.cjs')
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-priv-'))
  try {
    const initial = loadBlacklist(tmp)
    assert.equal(initial.enabled, true)
    assert.equal(matchBlockedTitle('1Password Vault — Chrome', initial), '1password')
    assert.equal(matchBlockedTitle('Incognito Tab', initial), 'incognito')
    assert.equal(matchBlockedTitle('YouTube — Circuit Theory', initial), null)

    const saved = saveBlacklist(tmp, { enabled: true, customKeywords: ['MySecretApp'] })
    assert.deepEqual(saved.customKeywords, ['mysecretapp'])
    assert.equal(matchBlockedTitle('Dashboard - MySecretApp', loadBlacklist(tmp)), 'mysecretapp')

    const disabled = saveBlacklist(tmp, { enabled: false, customKeywords: ['mysecretapp'] })
    assert.equal(matchBlockedTitle('1Password Vault', disabled), null)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('Zero-dependency stdio MCP server initializes, lists tools, and enforces proposal-only safety', async () => {
  const proc = spawn(process.execPath, [path.resolve('desktop/mcp.mjs')], {
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  const lines = []
  proc.stdout.setEncoding('utf8')
  proc.stdout.on('data', chunk => {
    for (const ln of chunk.split('\n')) if (ln.trim()) lines.push(JSON.parse(ln))
  })
  const reqs = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'jarvis_status', arguments: {} } },
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'jarvis_propose_action', arguments: { action: 'Click Save', target: 'Notepad' } } },
  ]
  for (const r of reqs) proc.stdin.write(JSON.stringify(r) + '\n')
  proc.stdin.end()
  await new Promise(resolve => proc.once('close', resolve))

  assert.equal(lines.length, 4)
  assert.equal(lines[0].result.serverInfo.name, 'jarvis-desktop-mcp')
  const toolNames = lines[1].result.tools.map(t => t.name)
  assert.ok(toolNames.includes('jarvis_status'))
  assert.ok(toolNames.includes('jarvis_privacy_status'))
  assert.ok(toolNames.includes('jarvis_propose_action'))
  const proposal = JSON.parse(lines[3].result.content[0].text)
  assert.equal(proposal.executed, false)
  assert.equal(proposal.requiresHumanApproval, true)
})
