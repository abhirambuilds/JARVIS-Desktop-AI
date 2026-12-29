#!/usr/bin/env node
/**
 * Zero-dependency stdio MCP Server for JARVIS (Open Skydive parity).
 *
 * Lets external coding assistants (Claude Code, Codex CLI, Cursor) inspect
 * read-only JARVIS capabilities, check the privacy blacklist, list documented
 * commands, and generate *approval-required* action proposals over stdin/stdout.
 *
 * Safety invariants:
 *  - ZERO arbitrary shell or OS execution.
 *  - ZERO credential access or cloud calls.
 *  - Never bypasses JARVIS's spoken/button confirmation card.
 *
 * Usage:
 *   claude mcp add jarvis -- node desktop/mcp.mjs
 */

import readline from 'node:readline'
import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'

const require = createRequire(import.meta.url)
const __dirname = path.dirname(fileURLToPath(import.meta.url))

const ROOT = path.resolve(__dirname, '..')
const SERVER_INFO = {name: 'jarvis-desktop-mcp', version: '0.10.0'}
const PROTOCOL_VERSION = '2024-11-05'

const TOOLS = [
  {
    name: 'jarvis_status',
    description: 'Return read-only status of the local JARVIS workspace, phases implemented, and local safety invariants.',
    inputSchema: {type: 'object', properties: {}, additionalProperties: false},
  },
  {
    name: 'jarvis_list_commands',
    description: 'List documented JARVIS voice and Halo gesture mode commands.',
    inputSchema: {type: 'object', properties: {}, additionalProperties: false},
  },
  {
    name: 'jarvis_privacy_status',
    description: 'Inspect the local app privacy blacklist rules that guard screen captures.',
    inputSchema: {type: 'object', properties: {}, additionalProperties: false},
  },
  {
    name: 'jarvis_propose_action',
    description: 'Propose a safe desktop action for human approval in JARVIS. Never executes directly.',
    inputSchema: {
      type: 'object',
      properties: {
        action: {type: 'string', description: 'Short description of the proposed action'},
        target: {type: 'string', description: 'Target application or document name'},
        rationale: {type: 'string', description: 'Why this action helps the user'},
      },
      required: ['action', 'target'],
      additionalProperties: false,
    },
  },
]

function readDeskCommands() {
  try {
    const src = fs.readFileSync(path.join(ROOT, 'src', 'desk-commands.ts'), 'utf8')
    const keys = [...src.matchAll(/^\s*([a-zA-Z0-9]+):\s*\[/gm)].map(m => m[1])
    return keys
  } catch {
    return []
  }
}

function readPrivacyConfig() {
  try {
    const {DEFAULT_BLOCKED_KEYWORDS, loadBlacklist} = require('./privacy.cjs')
    const appData = process.env.APPDATA || process.env.HOME || ROOT
    const userData = path.join(appData, 'jarvis-bench')
    const state = loadBlacklist(userData)
    return {enabled: state.enabled, defaultKeywords: DEFAULT_BLOCKED_KEYWORDS, customRuleCount: state.customKeywords.length}
  } catch {
    return {enabled: true, defaultKeywords: [], customKeywords: []}
  }
}

function callTool(name, args) {
  switch (name) {
    case 'jarvis_status':
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            name: 'JARVIS Desktop AI',
            phasesReady: '01-10 (Phase 11 intentionally deferred)',
            agents: ['JARVIS', 'FRIDAY'],
            localModels: ['qwen3:4b', 'qwen3-vl:2b', 'Parakeet / Whisper', 'Kokoro TTS'],
            safetyMode: 'approval-gated, local-first, privacy-shielded',
            features: ['Floating Capsule', 'Guide vs Act mode', 'Screen Annotator', 'Privacy Blacklist', 'Halo Gesture Suite (12 tools, 16 signs)', 'Safe-Copy Office Preview'],
          }, null, 2),
        }],
      }
    case 'jarvis_list_commands':
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({deskCommandKeys: readDeskCommands()}, null, 2),
        }],
      }
    case 'jarvis_privacy_status':
      return {
        content: [{
          type: 'text',
          text: JSON.stringify(readPrivacyConfig(), null, 2),
        }],
      }
    case 'jarvis_propose_action': {
      const action = String(args?.action || '').slice(0, 200)
      const target = String(args?.target || '').slice(0, 120)
      const rationale = String(args?.rationale || '').slice(0, 300)
      if (!action || !target) {
        return {isError: true, content: [{type: 'text', text: 'Both action and target are required.'}]}
      }
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            status: 'proposal_only',
            executed: false,
            requiresHumanApproval: true,
            proposal: {action, target, rationale},
            note: 'External MCP callers cannot auto-execute actions. Review and confirm inside JARVIS.',
          }, null, 2),
        }],
      }
    }
    default:
      return {isError: true, content: [{type: 'text', text: `Unknown tool: ${name}`}]}
  }
}

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n')
}

function handleMessage(msg) {
  const {id, method, params} = msg || {}
  if (!method) return
  if (method === 'initialize') {
    send({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {tools: {}},
        serverInfo: SERVER_INFO,
      },
    })
    return
  }
  if (method === 'notifications/initialized') return
  if (method === 'ping') {
    send({jsonrpc: '2.0', id, result: {}})
    return
  }
  if (method === 'tools/list') {
    send({jsonrpc: '2.0', id, result: {tools: TOOLS}})
    return
  }
  if (method === 'tools/call') {
    const res = callTool(params?.name, params?.arguments || {})
    send({jsonrpc: '2.0', id, result: res})
    return
  }
  if (id !== undefined) {
    send({jsonrpc: '2.0', id, error: {code: -32601, message: `Method not found: ${method}`}})
  }
}

const rl = readline.createInterface({input: process.stdin, crlfDelay: Infinity})
rl.on('line', line => {
  const trimmed = line.trim()
  if (!trimmed) return
  try {
    handleMessage(JSON.parse(trimmed))
  } catch {
    send({jsonrpc: '2.0', id: null, error: {code: -32700, message: 'Parse error'}})
  }
})
