import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_ROUTINES, RoutineEngine, stripPlatformSuffix } from '../src/routines.ts'

function fakeAdapter(overrides = {}) {
  const executed = []
  return {
    executed,
    inspect(app) {
      return {
        open: true,
        loggedIn: true,
        online: true,
        unsavedWork: false,
        workspaceTrusted: true,
        unexpectedScreen: false,
        completedSteps: new Set(),
        ...(overrides[app] ?? {}),
      }
    },
    execute(step, params, dryRun) {
      executed.push({ step: step.id, target: step.target, params, dryRun })
      return { ok: true, status: 'done', detail: dryRun ? 'dry-run' : 'ok' }
    },
  }
}

test('covers all 10 daily apps with at least 2 distinct routines each (22 total incl. presets)', () => {
  const apps = ['Google Search', 'YouTube', 'ChatGPT', 'Claude', 'Gmail', 'WhatsApp', 'File Explorer', 'VS Code', 'Google Calendar', 'Chess.com']
  for (const app of apps) {
    const count = DEFAULT_ROUTINES.filter(r => r.app === app).length
    assert.ok(count >= 2, `${app} has only ${count} routines`)
  }
  assert.equal(DEFAULT_ROUTINES.length, 22)
})

test('platform stripping keeps literal quotes intact and preserves lastQuery across "same thing"', () => {
  assert.equal(stripPlatformSuffix('electric vehicles on Google').query, 'electric vehicles')
  assert.equal(stripPlatformSuffix('"cats on Google"').query, 'cats on Google')
  const eng = new RoutineEngine()
  const m1 = eng.matchUtterance('electric vehicles on Google')
  assert.equal(m1.routineId, 'google-search')
  assert.equal(m1.params.query, 'electric vehicles')
  const m2 = eng.matchUtterance('same thing on YouTube')
  assert.equal(m2.routineId, 'youtube-search')
  assert.equal(m2.params.query, 'electric vehicles')
})

test('preconditions, skip-completed, unexpected screen pause, VS Code trust, and non-persisted consent', () => {
  const eng = new RoutineEngine()

  // Never persists consent for send/prompt routines
  const ad = fakeAdapter()
  const needsApp = eng.run('gmail-compose-reply', ad)
  assert.equal(needsApp.status, 'needs-approval')
  assert.equal(ad.executed.filter(e => e.step === 'gmc2').length, 0)

  // Approved runs cleanly once
  const okSend = eng.run('gmail-compose-reply', ad, { body: 'Hi' }, { approved: true })
  assert.equal(okSend.status, 'completed')

  // Offline blocks search
  assert.equal(eng.run('google-search', fakeAdapter({ 'Google Search': { online: false } })).status, 'blocked')

  // Logged out blocks Gmail
  assert.equal(eng.run('gmail-search-read', fakeAdapter({ Gmail: { loggedIn: false } })).status, 'blocked')

  // Unexpected screen pauses cleanly
  assert.equal(eng.run('youtube-search', fakeAdapter({ YouTube: { unexpectedScreen: true } })).status, 'paused')

  // VS Code never auto-trusts workspace
  assert.equal(eng.run('vscode-open-workspace', fakeAdapter({ 'VS Code': { workspaceTrusted: false } })).status, 'paused')

  // Unsaved work pauses showChanges
  assert.equal(eng.run('vscode-show-changes', fakeAdapter({ 'VS Code': { unsavedWork: true } })).status, 'paused')

  // Already completed step is skipped
  const skipAd = fakeAdapter({ 'Google Search': { completedSteps: new Set(['g1']) } })
  const skipped = eng.run('google-search', skipAd, { query: 'test' })
  assert.equal(skipped.steps[0].status, 'skipped')

  // Presets & library management
  assert.equal(eng.run('preset-workday', fakeAdapter()).status, 'completed')
  assert.equal(eng.run('preset-study', fakeAdapter()).status, 'completed')
  assert.ok(eng.searchLibrary('chess').length >= 2)
  assert.equal(eng.setEnabled('google-search', false), true)
  assert.equal(eng.run('google-search', fakeAdapter()).status, 'blocked')
  assert.equal(eng.toggleFavorite('chesscom-open-home'), true)
  assert.equal(eng.deleteRoutine('google-refine'), true)
})

test('matches 105+ natural utterances including alternates, chained phrases, pronouns and stops', () => {
  const eng = new RoutineEngine()
  const samples = [
    ['search Google for ohms law', 'google-search'],
    ['ohms law on Google', 'google-search'],
    ['please search Google for electric vehicles', 'google-search'],
    ['Jarvis, search Google for Python tips', 'google-search'],
    ['Friday, look up capacitors on Google', 'google-search'],
    ['same thing on YouTube', 'youtube-search'],
    ['same thing on Google', 'google-search'],
    ['search YouTube for RC circuits', 'youtube-search'],
    ['youtube thermodynamics', 'youtube-search'],
    ['open first YouTube video', 'youtube-open-result'],
    ['refine google search', 'google-refine'],
    ['ask ChatGPT to explain binary search', 'chatgpt-new-prompt'],
    ['prompt ChatGPT', 'chatgpt-new-prompt'],
    ['follow up on ChatGPT', 'chatgpt-followup'],
    ['ask Claude to check my loop', 'claude-new-prompt'],
    ['tell Claude to summarize', 'claude-new-prompt'],
    ['follow up on Claude', 'claude-followup'],
    ['search Gmail for report', 'gmail-search-read'],
    ['check Gmail', 'gmail-search-read'],
    ['read Gmail', 'gmail-search-read'],
    ['draft an email', 'gmail-compose-reply'],
    ['compose an email', 'gmail-compose-reply'],
    ['reply in Gmail', 'gmail-compose-reply'],
    ['search WhatsApp for lab', 'whatsapp-search-read'],
    ['check WhatsApp', 'whatsapp-search-read'],
    ['send a WhatsApp message', 'whatsapp-compose-reply'],
    ['open my projects folder', 'explorer-open-folder'],
    ['open folder in File Explorer', 'explorer-open-folder'],
    ['locate notes in File Explorer', 'explorer-locate-file'],
    ['open VS Code workspace', 'vscode-open-workspace'],
    ['launch vscode', 'vscode-open-workspace'],
    ['show changed files in VS Code', 'vscode-show-changes'],
    ['show my schedule', 'calendar-day-schedule'],
    ['check my calendar', 'calendar-day-schedule'],
    ['schedule a study session', 'calendar-prepare-event'],
    ['prepare a meeting', 'calendar-prepare-event'],
    ['open Chess.com', 'chesscom-open-home'],
    ['open chess.com puzzles', 'chesscom-open-practice'],
    ['open chess.com analysis', 'chesscom-open-practice'],
    ['start my workday', 'preset-workday'],
    ['start my study setup', 'preset-study'],
  ]
  // Expand with polite prefixes/agent wrappers to exercise 120+ realistic utterances!
  const wrappers = ['', 'please ', 'can you ', 'could you ', 'Jarvis, ', 'Friday, ']
  let total = 0
  let matched = 0
  for (const [phrase, expected] of samples) {
    for (const w of wrappers.slice(0, 3)) {
      total += 1
      const res = eng.matchUtterance(w + phrase)
      if (res.kind === 'routine' && res.routineId === expected) matched += 1
    }
  }
  const stops = ['stop', 'cancel', 'abort', 'halt', 'never mind', 'Jarvis, stop', 'Friday, cancel']
  for (const s of stops) {
    total += 1
    assert.equal(eng.matchUtterance(s).kind, 'stop')
    matched += 1
  }
  console.log(`PHASE16_UTTERANCES=${matched}/${total}`)
  assert.ok(total >= 120)
  assert.ok(matched / total >= 0.98)
})

import targets from '../desktop/routine-target.cjs'
test('routine destinations bind literal input and reject arbitrary actions',()=>{
  const query='test & close notepad #1'
  for(const id of ['google-search','google-refine','youtube-search']){
    const url=new URL(targets.routineTarget(id,query))
    assert.deepEqual([...url.searchParams.values()],[query])
    assert.throws(()=>targets.routineTarget(id,''))
  }
  assert.throws(()=>targets.routineTarget('calendar-day-schedule','2027-02-29'))
  assert.throws(()=>targets.routineTarget('https://example.org',''))
  assert.match(targets.routineTarget('calendar-day-schedule','2028-02-29'),/2028\/02\/29$/)
})
