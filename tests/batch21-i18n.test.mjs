import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_CAPABILITY_MATRIX, DEFAULT_LANG_PREFS, loadLanguagePrefs, resetLanguagePrefs, saveLanguagePrefs, setSurfaceLocale } from '../src/i18n/contract.ts'
import { CATALOGS, t, tPlural, validateCatalogs } from '../src/i18n/catalogs.ts'
import { formatIndianNumber, formatRelativeDate, formatTimeLocalized, parseIndianNumber, parseMeasurement } from '../src/i18n/format.ts'
import { parseLanguageSwitchCommand, romanizedHints, shouldExecuteOnKey, truncateGraphemes } from '../src/i18n/ime.ts'

test('201: independent ui/input/output locales persist and reset cleanly', () => {
  const mem = new Map()
  const store = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) }
  let prefs = setSurfaceLocale(DEFAULT_LANG_PREFS, 'ui', 'ta-IN')
  prefs = setSurfaceLocale(prefs, 'input', 'en-IN')
  prefs = setSurfaceLocale(prefs, 'output', 'te-IN')
  assert.equal(saveLanguagePrefs(prefs, store), true)
  const loaded = loadLanguagePrefs(store)
  assert.deepEqual([loaded.uiLocale, loaded.inputLocale, loaded.outputLocale], ['ta-IN', 'en-IN', 'te-IN'])
  assert.equal(resetLanguagePrefs(store).uiLocale, 'en-IN')
  assert.equal(DEFAULT_CAPABILITY_MATRIX['te-IN'].asr.status, 'missing-pack')
  assert.equal(DEFAULT_CAPABILITY_MATRIX['ta-IN'].tts.status, 'missing-pack')
})

test('203: catalog coverage passes; missing Tamil key and swapped Telugu slot fail check', () => {
  const good = validateCatalogs(CATALOGS)
  assert.equal(good.ok, true)
  assert.equal(good.coverage['te-IN'].pct, 100)
  assert.equal(good.coverage['ta-IN'].pct, 100)
  assert.equal(tPlural('en-IN', 'plural.items', 1), '1 item')
  assert.equal(tPlural('en-IN', 'plural.items', 3), '3 items')
  assert.match(t('te-IN', 'approval.summary', { agent: 'JARVIS', target: 'Gmail', action: 'draft', payload: 'Hi' }), /JARVIS/)

  const bad = {
    'en-IN': { ...CATALOGS['en-IN'] },
    'te-IN': { ...CATALOGS['te-IN'], 'approval.summary': '{agent} wants {wrongSlot}' },
    'ta-IN': { ...CATALOGS['ta-IN'], 'app.mode.halo': '' },
  }
  const fail = validateCatalogs(bad)
  assert.equal(fail.ok, false)
  assert.ok(fail.missing.some(m => m.locale === 'ta-IN' && m.key === 'app.mode.halo'))
  assert.ok(fail.slotMismatches.some(m => m.locale === 'te-IN' && m.key === 'approval.summary'))
})

test('204/205/210: grapheme-safe truncation, IME composition guard, and language switches', () => {
  assert.equal(shouldExecuteOnKey({ key: 'Enter', isComposing: true }, false), false)
  assert.equal(shouldExecuteOnKey({ key: 'Enter', keyCode: 229 }, false), false)
  assert.equal(shouldExecuteOnKey({ key: 'Enter', isComposing: false }, true), false)
  assert.equal(shouldExecuteOnKey({ key: 'Enter', isComposing: false }, false), true)

  // Must not split Telugu combining vowel mark inside grapheme cluster.
  const te = 'తెలుగు'
  assert.equal(truncateGraphemes(te, 2), 'తెలు…')
  assert.equal(parseLanguageSwitchCommand('Speak in Telugu')?.locale, 'te-IN')
  assert.equal(parseLanguageSwitchCommand('தமிழில் பேசு')?.locale, 'ta-IN')
  assert.equal(parseLanguageSwitchCommand('ఇంగ్లీష్‌లో మాట్లాడు')?.locale, 'en-IN')
  assert.ok(romanizedHints('telugulo').length >= 1)
})

test('206: Indian digit grouping, lakh/crore, SI units, negative temp & midnight tomorrow', () => {
  assert.equal(formatIndianNumber(125000), '1,25,000')
  assert.equal(parseIndianNumber('1,25,000'), 125000)
  assert.equal(parseIndianNumber('2.5 lakh'), 250000)
  assert.equal(parseIndianNumber('10⁻³'), 0.001)
  assert.equal(parseMeasurement('0.05 mA')?.baseValue, 0.00005)
  assert.equal(parseMeasurement('-5 °C')?.value, -5)
  const d = new Date(2027, 0, 2, 23, 55, 0)
  const tmw = formatRelativeDate(d, 1, 'te-IN', true)
  assert.equal(tmw.iso, '2027-01-03T00:00:00')
  assert.ok(formatTimeLocalized(d, 'ta-IN', false).includes('23:55'))
})
